-- SYSFIT 1.0.29 • apply after phase 74. No account or progression reset.
begin;
set local lock_timeout='5s';
alter table public.hunter_assessments add column test_index smallint check(test_index between 1 and 5);
-- Older rows are complete five-test batteries. A new row has just one raw
-- result and a snapshot of all current ratings for existing game readers.
create unique index one_measurement_day on public.hunter_assessments
  (hunter,test_index,((finished at time zone 'Asia/Manila')::date))
  where test_index is not null and finished is not null;

create function public.measurement_records(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  with events as (
    select k,finished,results[i] raw,(scores->>k)::int rating,
      row_number() over(partition by k order by finished desc) n
    from hunter_assessments
    cross join unnest(array['strength','agility','endurance','speed','stamina']) with ordinality keys(k,i)
    where hunter=player and finished is not null and (test_index is null or i=test_index)
      and scores->>k is not null
  ), records as (
    select k,jsonb_build_object(
      'finished',max(finished),'best',max(raw),'count',count(*),
      'next',(((max(finished) at time zone 'Asia/Manila')::date+1)::timestamp at time zone 'Asia/Manila'),
      'recent',jsonb_agg(jsonb_build_object('at',finished,'raw',raw,'rating',rating) order by n) filter(where n<=12)
    ) record from events group by k
  ) select coalesce(jsonb_object_agg(k,record),'{}') from records
$$;

create function public.measurement_current(player uuid) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select count(*)=5 and min((value->>'finished')::timestamptz)>now()-interval '60 days'
    from jsonb_each(measurement_records(player))
$$;
alter function public.assessment_gate(uuid) rename to assessment_gate_70;
create function public.assessment_gate(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select case when g is null or measurement_current(player) then g else g||'{"qualified":false}'::jsonb end
    from (select assessment_gate_70(player) g) t
$$;

-- Unmeasured new hunters get a 60-day introduction to competition. A single
-- fresh test cannot renew the other ratings. Never interrupt a match in flight.
create function public.measurement_competitive(player uuid) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select measurement_current(player) or (
    exists(select from profiles where id=player and onboarding_completed_at>now()-interval '60 days')
    and not exists(select from hunter_assessments where hunter=player and finished<=now()-interval '60 days'))
$$;
create function public.check_competitive_measurement() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid;
begin
  if tg_table_name='championship_attempts' then
    select hunter into player from championship_entries where id=new.entry;
    -- Detached historical entries have no player and cannot start new RPC attempts.
    if player is null then return new; end if;
  elsif tg_table_name='rival_queue' then
    if new.rematch is not null then return new; end if;
    player:=new.player;
  else
    if not new.ranked then return new; end if;
    if not measurement_competitive(new.host) then raise exception 'Ranked opponent needs reassessment'; end if;
    player:=new.guest;
  end if;
  if measurement_competitive(player) is not true then raise exception 'Refresh your five assessments before competing'; end if;
  return new;
end $$;
create trigger require_championship_measurement before insert on public.championship_attempts
  for each row execute function public.check_competitive_measurement();
create trigger require_duel_measurement before insert on public.arena_duels
  for each row execute function public.check_competitive_measurement();
create trigger require_queue_measurement before insert or update on public.rival_queue
  for each row execute function public.check_competitive_measurement();

-- Keep legacy read/reward logic private. Only an already-open legacy battery
-- can finish through that path, within its original 45-minute window.
alter function public.hunter_assessment(jsonb) rename to hunter_assessment_70;
revoke execute on function public.hunter_assessment_70(jsonb),public.assessment_gate_70(uuid),
  public.measurement_records(uuid),public.measurement_current(uuid),public.measurement_competitive(uuid),
  public.check_competitive_measurement(),public.assessment_gate(uuid) from public,anon,authenticated;

create function public.hunter_assessment(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  names text[]:='{strength,agility,endurance,speed,stamina}'; moves text[]:='{push,squat,plank,squat,squat}';
  durations int[]:='{45,24,60,30,60}'; limits int[]:='{30,100,55,18,32}';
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
    else
      if a.id is null or a.nonce is null or payload->>'nonce' is distinct from a.nonce::text
        then raise exception 'Test expired or changed. Reload and try again.'; end if;
      idx:=a.test_index;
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
        insert into hunter_assessments(hunter,test_index,results,started,nonce,cues)
          values(me,idx,array_fill(null::int,array[5]),t,gen_random_uuid(),case when idx=2 then
            array[1800+floor(random()*1800)::int,9300+floor(random()*1800)::int,16800+floor(random()*1800)::int] end)
          returning * into a;
      else
        frames:=payload->'frames';
        if jsonb_typeof(frames) is distinct from 'array' or (frames#>>'{0,0}')::int is distinct from 0
          then raise exception 'Missing camera evidence'; end if;
        if cmd='checkpoint' then
          if a.checkpoint is not null or t-a.started not between make_interval(secs=>duration*.5) and make_interval(secs=>duration*.5+8)
            or jsonb_array_length(frames) not between duration*2 and duration*7
            or (frames#>>'{-1,0}')::int not between duration*500 and duration*500+900
            then raise exception 'Missed live camera check. Retry on a stable connection.'; end if;
          perform arena_score(moves[idx],frames);
          update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
          return '{"ok":true}'::jsonb;
        end if;
        if t-a.started not between make_interval(secs=>duration) and make_interval(secs=>duration+20)
          or jsonb_array_length(frames) not between duration*4 and duration*13
          or (frames#>>'{-1,0}')::int not between duration*1000-550 and duration*1000
          then raise exception 'Incomplete test window. Retry with continuous tracking.'; end if;
        if a.checkpoint is null or a.checkpoint is distinct from (
          select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as f(e,n) where n<=a.samples
        ) then raise exception 'Live camera samples changed. Retry this test.'; end if;
        signature:=md5(frames::text);
        if exists(select from hunter_assessments where signature=any(signatures))
          then raise exception 'Duplicate motion recording'; end if;
        raw:=arena_score(moves[idx],frames);
        perform check_relative_trace(frames);
        if idx=2 then raw:=cue_score(frames,a.cues); end if;
        select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
        prior_raw:=(prev.measured->>k)::int;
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
  return result||jsonb_build_object('records',records,'competitive',measurement_competitive(me),'next',null,
    'stage',case when a.id is not null then jsonb_build_object('index',a.test_index,'ready',a.ready,
      'nonce',a.nonce,'started',a.started,'cues',a.cues,'results','[]'::jsonb,
      'expires',a.started+make_interval(secs=>durations[a.test_index]+20)) end);
end $$;
revoke execute on function public.hunter_assessment(jsonb) from public,anon;
grant execute on function public.hunter_assessment(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
