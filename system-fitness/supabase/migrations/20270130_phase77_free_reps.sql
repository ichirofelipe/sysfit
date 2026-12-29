-- SYSFIT 1.0.35. Apply after phase 76. No saved results or ranks are rewritten.
-- The 24-second squat test uses a 14-rep rating target, proportional to
-- Speed's 18 reps in 30 seconds. Raw records include all accepted reps.
begin;
set local lock_timeout='5s';
do $$ begin
  if to_regprocedure('public.assessment_push_score(jsonb,boolean)') is null then
    raise exception 'Apply SYSFIT phase 76 before phase 77';
  end if;
end $$;

-- Before this release every individual agility test stored the three cue
-- timestamps. Keep its rating and freshness until a rep result replaces it.
-- Five-stage legacy batteries also reported points rather than squat counts.
create or replace function public.measurement_records(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  with history as (
    select k,finished,results[i] raw,(scores->>k)::int rating,
      (i=2 and (test_index is null or cues is not null)) legacy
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
      'legacy',bool_or(legacy),'finished',max(finished),'best',max(raw),'count',count(*),
      'next',(((max(finished) at time zone 'Asia/Manila')::date+1)::timestamp at time zone 'Asia/Manila'),
      'recent',jsonb_agg(jsonb_build_object('at',finished,'raw',raw,'rating',rating) order by n) filter(where n<=12)
    ) record from events group by k
  ) select coalesce(jsonb_object_agg(k,record),'{}') from records
$$;

create or replace function public.hunter_assessment(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  names text[]:='{strength,agility,endurance,speed,stamina}'; moves text[]:='{push,squat,plank,squat,squat}';
  durations int[]:='{45,24,60,30,60}'; limits int[]:='{30,14,55,18,32}';
  t timestamptz; idx int; duration int; k text; frames jsonb; signature text; raw int; rating int; raw_score int;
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
  if a.id is not null and (a.test_index is null or t>a.started+make_interval(secs=>durations[a.test_index]+20)) then
    delete from hunter_assessments where id=a.id;
    a.id:=null;
  end if;
  if cmd in ('begin','submit','checkpoint','retry') then
    if cmd='begin' then
      idx:=(payload->>'stage')::int;
      if payload->>'protocol' is distinct from 'individual' or idx is null or idx not between 1 and 5
        then raise exception 'Update SYSFIT to choose an individual assessment'; end if;
      if a.id is not null then raise exception 'Another check is active. Reload to reset it.'; end if;
      if idx=2 and payload->>'agilityMode' is distinct from 'reps' then
        raise exception 'Update SYSFIT to measure Agility by reps';
      end if;
    else
      if a.id is null or a.nonce is null or payload->>'nonce' is distinct from a.nonce::text
        then raise exception 'Test expired or changed. Reload and try again.'; end if;
      idx:=a.test_index;
      if idx=2 and a.cues is not null and cmd<>'retry' then
        raise exception 'Reset the interrupted Agility check and start again';
      end if;
    end if;
    duration:=durations[idx]; k:=names[idx];
    if cmd='retry' then
      delete from hunter_assessments where id=a.id;
      a.id:=null;
    else
      if exists(select from movement_restrictions where user_id=me and cleared_at is null
        and reported_at>t-interval '14 days' and (
          (area='upper-body' and idx in (1,3)) or (area='lower-body' and idx in (2,4,5))
          or (area='core-back' and idx=3))) then raise exception 'Review active movement restrictions'; end if;
      if exists(select from hunter_assessments where hunter=me and (test_index is null or test_index=idx)
        and (finished at time zone 'Asia/Manila')::date=(t at time zone 'Asia/Manila')::date)
        then raise exception 'Already assessed today. Try private practice.'; end if;
      if cmd='begin' then
        insert into hunter_assessments(hunter,test_index,results,started,nonce)
          values(me,idx,array_fill(null::int,array[5]),t,gen_random_uuid())
          returning * into a;
      else
        frames:=payload->'frames';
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
        select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
        -- Previously issued reaction scores are not rep measurements.
        if idx=2 then
          select (measured->>'agility')::int into prior_raw from hunter_assessments
            where hunter=me and test_index=2 and cues is null and finished is not null
            order by finished desc limit 1;
        else
          prior_raw:=(prev.measured->>k)::int;
        end if;
        raw_score:=least(100,round(raw*100.0/limits[idx]));
        rating:=coalesce(round((raw_score+prior_raw)/2.0)::int,raw_score);
        consistency:=hunter_discipline(me);
        current_scores:=coalesce(prev.scores,'{}')||jsonb_build_object(k,rating,'discipline',consistency);
        update hunter_assessments set finished=t,results[idx]=raw,signatures=array[signature],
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
  return result||jsonb_build_object('agilityMode','reps','pushRecoveryMs',3000,'records',records,'competitive',measurement_competitive(me),'next',null,
    'stage',case when a.id is not null then jsonb_build_object('index',a.test_index,'ready',a.ready,
      'nonce',a.nonce,'started',a.started,'results','[]'::jsonb,
      'expires',a.started+make_interval(secs=>durations[a.test_index]+20)) end);
end $$;
revoke execute on function public.hunter_assessment(jsonb) from public,anon;
grant execute on function public.hunter_assessment(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
