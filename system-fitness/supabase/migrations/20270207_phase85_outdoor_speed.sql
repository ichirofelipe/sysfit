-- Outdoor Speed uses the existing assessment lock, day, history and rank checks.
begin;
set local lock_timeout='5s';

-- Only new Speed assessments use 3 (limited camera squats) or 4 (outdoor metres).
-- In-flight tests and completed results retain their original scoring rules.
alter table public.hunter_assessments
  drop constraint hunter_assessments_rating_version_check,
  add constraint hunter_assessments_rating_version_check check (
    rating_version in (1,2) or (test_index is not distinct from 4 and rating_version in (3,4))
  );

-- Validate time, accuracy and cumulative distance. No coordinates or bearings.
-- A phone can report inaccurate motion. This is a plausibility check only.
create function public.speed_run_metres(frames jsonb,halfway boolean) returns integer
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  frame jsonb; ms int; cm int; accuracy_dm int;
  last_ms int; last_cm int; limit_ms int:=case when halfway then 30000 else 60000 end;
begin
  if jsonb_typeof(frames) is distinct from 'array'
    or jsonb_array_length(frames) not between limit_ms/5000 and limit_ms/250+1
    then raise exception 'Incomplete GPS samples'; end if;
  for frame in select value from jsonb_array_elements(frames) loop
    if jsonb_typeof(frame) is distinct from 'array' or jsonb_array_length(frame)<>3
      or exists(select from jsonb_array_elements(frame) v where jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]{1,6}$')
      then raise exception 'Invalid GPS sample'; end if;
    ms:=(frame->>0)::int; cm:=(frame->>1)::int; accuracy_dm:=(frame->>2)::int;
    if ms>limit_ms or accuracy_dm not between 1 and 100 or cm>ms+1000
      or (last_ms is null and (ms<>0 or cm<>0))
      or (last_ms is not null and (ms-last_ms not between 250 and 6000
        or cm<last_cm or cm-last_cm>ms-last_ms+1000))
      then raise exception 'Unreliable GPS movement. Try again in an open area.'; end if;
    last_ms:=ms; last_cm:=cm;
  end loop;
  if last_ms<limit_ms-3000 then raise exception 'No recent GPS signal. Try again.'; end if;
  return round(last_cm/100.0)::int;
end $$;
revoke execute on function public.speed_run_metres(jsonb,boolean) from public,anon,authenticated;

create or replace function public.measurement_records(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  with history as (
    select k,finished,results[i] raw,(scores->>k)::int rating,
      (i=2 and boxing is null) legacy,
      case when i in (2,4) then rating_version end rules
    from hunter_assessments
    cross join unnest(array['strength','agility','endurance','speed','stamina']) with ordinality keys(k,i)
    where hunter=player and finished is not null and (test_index is null or i=test_index)
      and scores->>k is not null
  ), events as (
    select *,row_number() over(partition by k order by finished desc) n
    from history h where not legacy or not exists(
      select from history r where r.k=h.k and not r.legacy
    )
  ), records as (
    select k,jsonb_build_object(
      'legacy',bool_or(legacy),'finished',max(finished),'count',count(*),
      -- The latest method determines the displayed best. Never compare metres with reps.
      'best',case when k<>'speed' then max(raw)
        when max(rules) filter(where n=1)=4 then max(raw) filter(where rules=4)
        when max(rules) filter(where n=1) in (2,3) then max(raw) filter(where rules in (2,3))
        else max(raw) filter(where rules=1) end,
      'previousBest',case when k='speed' and max(rules)>1 then max(raw) filter(where rules=1) end,
      'squatBest',case when k='speed' then max(raw) filter(where rules in (2,3)) end,
      'runBest',case when k='speed' then max(raw) filter(where rules=4) end,
      'next',(((max(finished) at time zone 'Asia/Manila')::date+1)::timestamp at time zone 'Asia/Manila'),
      'recent',jsonb_agg(jsonb_build_object('at',finished,'raw',raw,'rating',rating,'rules',rules) order by n) filter(where n<=12)
    ) record from events group by k
  ) select coalesce(jsonb_object_agg(k,record),'{}') from records
$$;

create or replace function public.hunter_assessment_78(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  replay jsonb; elapsed int; segment_ms int; sample_count int;
  names text[]:='{strength,agility,endurance,speed,stamina}'; moves text[]:='{push,squat,plank,squat,squat}';
  durations int[]:='{45,24,60,45,60}'; limits int[]:='{30,44,55,35,32}';
  t timestamptz; idx int; duration int; k text; frames jsonb; signature text; raw int; rating int; raw_score int;
  outdoor boolean:=false;
  current_scores jsonb; prior_raw int; result jsonb; consistency int; records jsonb;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  perform 1 from progression_state where user_id=me for update;
  if not found or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  t:=clock_timestamp();
  select * into a from hunter_assessments where hunter=me and finished is null;
  if a.id is not null and a.test_index is null and a.opened>t-interval '45 minutes' then
    -- A pending legacy battery cannot start a new reaction stage.
    if cardinality(a.results)=1 and cmd in ('begin','submit','checkpoint') then
      raise exception 'Previous assessment format expired. Start individual tests after the session expires.';
    end if;
    return hunter_assessment_70(payload);
  end if;
  if a.id is not null and (a.test_index is null or t>a.started+make_interval(secs=>case
    when a.rating_version=4 then 80
    when a.test_index=4 and a.rating_version=1 then 50
    when a.boxing is null then durations[a.test_index]+20
    else coalesce((a.boxing->>'last')::int,0)/1000.0+35 end)) then
    delete from hunter_assessments where id=a.id;
    a.id:=null;
  end if;
  if a.id is not null and a.rating_version=1 then
    durations[4]:=30; limits[4]:=18; limits[2]:=40;
  end if;
  outdoor:=a.id is not null and a.rating_version=4;
  if cmd in ('begin','submit','checkpoint','retry') then
    if cmd='begin' then
      idx:=(payload->>'stage')::int;
      if payload->>'protocol' is distinct from 'individual' or idx is null or idx not between 1 and 5
        then raise exception 'Update SYSFIT to choose an individual assessment'; end if;
      if a.id is not null then raise exception 'Another check is active. Reload to reset it.'; end if;
      if idx=4 then
        outdoor:=coalesce(payload->>'speedMethod'='run',false);
        if coalesce(payload->>'speedMethod','') not in ('run','squat')
          or payload->>'speedSeconds' is distinct from (case when outdoor then '60' else '45' end)
          then raise exception 'Update SYSFIT and choose the outdoor run or 45-second squat test'; end if;
      end if;
      if idx=2 and payload->>'agilityMode' is distinct from 'boxing' then
        raise exception 'Update SYSFIT to measure Agility with shadow boxing';
      end if;
    else
      if a.id is null or a.nonce is null or payload->>'nonce' is distinct from a.nonce::text
        then raise exception 'Test expired or changed. Reload and try again.'; end if;
      idx:=a.test_index;
      if idx=2 and a.boxing is null and cmd<>'retry' then
        raise exception 'Reset the interrupted Agility check and start again';
      end if;
    end if;
    duration:=case when outdoor then 60 else durations[idx] end; k:=names[idx];
    if cmd='retry' then
      delete from hunter_assessments where id=a.id;
      a.id:=null;
    else
      if exists(select from movement_restrictions where user_id=me and cleared_at is null
        and reported_at>t-interval '14 days' and (
          (area='upper-body' and idx in (1,2,3)) or (area='lower-body' and idx in (2,4,5))
          or (area='general-fatigue' and outdoor)
          or (area='core-back' and idx in (2,3)))) then raise exception 'Review active movement restrictions'; end if;
      if exists(select from hunter_assessments where hunter=me and (test_index is null or test_index=idx)
        and (finished at time zone 'Asia/Manila')::date=(t at time zone 'Asia/Manila')::date)
        then raise exception 'Already assessed today. Try private practice.'; end if;
      if cmd='begin' then
        insert into hunter_assessments(hunter,test_index,results,started,nonce,rating_version,boxing)
          values(me,idx,array_fill(null::int,array[5]),t,gen_random_uuid(),
            case when outdoor then 4 when idx=4 then 3 else 2 end,
            case when idx=2 then jsonb_build_object('seed',1+floor(random()*2147483646)::bigint) end)
          returning * into a;
      else
        frames:=payload->'frames';
        if outdoor then
          raw:=speed_run_metres(frames,cmd='checkpoint');
          if cmd='checkpoint' then
            if a.checkpoint is not null or t-a.started not between interval '30 seconds' and interval '42 seconds'
              then raise exception 'Missed live GPS check. Retry with a stable connection.'; end if;
            update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if t-a.started not between interval '60 seconds' and interval '80 seconds'
            then raise exception 'Incomplete outdoor run'; end if;
          if a.checkpoint is null or a.checkpoint is distinct from (
            select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as f(e,n) where n<=a.samples
          ) then raise exception 'Live GPS samples missing or changed'; end if;
          signature:=md5(frames::text);
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate GPS recording'; end if;
        elsif idx=2 then
          replay:=boxing_segment(a.boxing,frames);
          elapsed:=(replay->>'last')::int;
          segment_ms:=elapsed-coalesce((a.boxing->>'last')::int,0);
          sample_count:=coalesce(a.samples,0)+jsonb_array_length(frames);
          if segment_ms>8600 or t-a.started not between make_interval(secs=>elapsed/1000.0)
            and make_interval(secs=>elapsed/1000.0+12)
            then raise exception 'Missed live boxing check. Retry on a stable connection.'; end if;
          signature:=md5(coalesce(a.checkpoint,'')||frames::text);
          if cmd='checkpoint' then
            if segment_ms<8000 or replay->>'ended' is not null or jsonb_array_length(frames)*250<segment_ms
              then raise exception 'Incomplete live boxing check'; end if;
            update hunter_assessments set boxing=replay,checkpoint=signature,samples=sample_count where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if replay->>'ended' is null or (replay->>'misses')::int<>3 or sample_count*250<elapsed then
            raise exception 'Boxing requires continuous tracking until three misses'; end if;
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate motion recording'; end if;
          raw:=(replay->>'ended')::int/1000;
        else
          if jsonb_typeof(frames) is distinct from 'array' or (frames#>>'{0,0}')::int is distinct from 0
            then raise exception 'Missing camera evidence'; end if;
          if cmd='checkpoint' then
            if a.checkpoint is not null or t-a.started not between make_interval(secs=>duration*.5) and make_interval(secs=>duration*.5+8)
              or jsonb_array_length(frames) not between duration*2 and duration*7
              or (frames#>>'{-1,0}')::int not between duration*500 and duration*500+(case when idx=1 then 3000 else 900 end)
              then raise exception 'Missed live camera check. Retry on a stable connection.'; end if;
            if idx=1 then perform assessment_push_score(frames,false);
            else perform arena_score(moves[idx],frames); end if;
            update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if t-a.started not between make_interval(secs=>duration) and make_interval(secs=>duration+20)
            or jsonb_array_length(frames) not between duration*4 and duration*13
            or (frames#>>'{-1,0}')::int not between duration*1000-(case when idx=1 then 3000 else 550 end) and duration*1000
            then raise exception 'Incomplete test window. Retry with continuous tracking.'; end if;
          if a.checkpoint is null or a.checkpoint is distinct from (
            select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as f(e,n) where n<=a.samples
          ) then raise exception 'Live camera samples changed. Retry this test.'; end if;
          signature:=md5(frames::text);
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate motion recording'; end if;
          raw:=case when idx=1 then assessment_push_score(frames,true) else arena_score(moves[idx],frames) end;
          perform check_relative_trace(frames);
        end if;
        select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
        -- Start a new rating history independent of previous formats.
        if idx in (2,4) then
          select (measured->>k)::int into prior_raw from hunter_assessments
            where hunter=me and test_index=idx and rating_version=a.rating_version
              and (idx<>2 or boxing is not null) and finished is not null
            order by finished desc limit 1;
        else
          prior_raw:=(prev.measured->>k)::int;
        end if;
        -- The personal best is survival time. Only successful moves award
        -- rating credit, so deliberately timing out never earns points.
        raw_score:=case when outdoor then least(100,raw*100/300)
          when a.rating_version=3 then least(20,raw)
          when idx=2 then least(100,round((replay->>'hits')::int*100.0/limits[2]))
          else least(100,round(raw*100.0/limits[idx])) end;
        rating:=coalesce(round((raw_score+prior_raw)/2.0)::int,raw_score);
        consistency:=hunter_discipline(me);
        current_scores:=coalesce(prev.scores,'{}')||jsonb_build_object(k,rating,'discipline',consistency);
        update hunter_assessments set finished=t,boxing=replay,results[idx]=raw,signatures=array[signature],
          measured=coalesce(prev.measured,'{}')||jsonb_build_object(k,raw_score),scores=current_scores,
          started=null,nonce=null,checkpoint=null,samples=null where id=a.id;
        update progression_state set strength=coalesce((current_scores->>'strength')::int,strength),
          speed=coalesce((current_scores->>'speed')::int,speed),stamina=coalesce((current_scores->>'stamina')::int,stamina),
          discipline=consistency,last_calibration_date=t,pending_calibration=false,
          stat_history=coalesce(stat_history,'[]')||jsonb_build_array(current_scores||jsonb_build_object('recordedAt',t))
          where user_id=me;
        a.id:=null;
      end if;
    end if;
  elsif cmd is null or cmd not in ('view','claim') then raise exception 'Unknown assessment action'; end if;
  result:=hunter_assessment_70(case when cmd='claim' then payload else jsonb_build_object('owner',me,'action','view') end);
  records:=measurement_records(me);
  return result||jsonb_build_object('agilityMode','boxing','speedSeconds',45,'speedTarget',20,'agilityTarget',44,
    'speedRun',jsonb_build_object('seconds',60,'meters',300,'squatCap',20),
    'pushRecoveryMs',3000,'records',records,'competitive',measurement_competitive(me),'next',null,
    'stage',case when a.id is not null then jsonb_build_object('index',a.test_index,'ready',a.ready,
      'nonce',a.nonce,'started',a.started,'results','[]'::jsonb,
      'seed',(a.boxing->>'seed')::bigint,
      'expires',a.started+make_interval(secs=>case when outdoor then 80 when a.boxing is null then durations[a.test_index]+20
        else coalesce((a.boxing->>'last')::int,0)/1000.0+35 end)) end);
end $$;
-- Keep the public wrapper, starter ratings and permissions from phase 81.
revoke execute on function public.hunter_assessment_78(jsonb),public.measurement_records(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
