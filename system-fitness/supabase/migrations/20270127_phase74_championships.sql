-- SYSFIT 1.0.22. Run once after phase 73. The Season Pass keeps its existing tables.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.gate_hits(integer,integer)') is null then raise exception 'Apply phase 73 first'; end if;
end $check$;

-- One anonymous entry per hunter per season. Deletion detaches identity without
-- changing any denominator, place or title in the competition.
create table public.championship_entries(
  id uuid primary key default gen_random_uuid(),
  hunter uuid references public.profiles(id) on delete set null,
  season text not null, division text not null,
  unique(hunter,season)
);
create table public.championship_attempts(
  id uuid primary key default gen_random_uuid(),
  entry uuid not null references public.championship_entries(id),
  event text not null check(event in ('strength','speed','endurance','survival')),
  attempt int not null check(attempt between 1 and 3),
  unique(entry,event,attempt),
  score int not null default 0, stage int not null default 0,
  nonce uuid not null default gen_random_uuid(), started timestamptz,
  ready timestamptz, expires timestamptz not null, closed boolean not null default false,
  checkpoint text, samples int, boundary text, held_ms int not null default 0
);
create unique index championship_live on public.championship_attempts(entry) where not closed;
alter table public.championship_entries enable row level security;
alter table public.championship_attempts enable row level security;
revoke all on public.championship_entries,public.championship_attempts from public,anon,authenticated;

-- Rank first, apply visibility later. A tie shares the place. Each event is
-- worth 1000 relative to its division best, with all four required for Overall.
create view public.championship_places with (security_barrier=true) as
with best as (
  select e.id,e.season,e.division,e.hunter,a.event,max(a.score) score
  from public.championship_entries e join public.championship_attempts a on a.entry=e.id
  where a.score>0 group by e.id,a.event
), normalized as (
  select *,round(score*1000.0/max(score) over(partition by season,division,event)) points from best
), scores as (
  select id,season,division,hunter,event,score from best
  union all
  select id,season,division,hunter,'overall',sum(points)::int from normalized
  group by id,season,division,hunter having count(*)=4
)
select *,rank() over(partition by season,division,event order by score desc) place from scores;
revoke all on public.championship_places from public,anon,authenticated;

alter function public.hunter_collection() rename to hunter_collection_v73;
revoke execute on function public.hunter_collection_v73() from public,anon,authenticated;
create function public.hunter_collection() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with prior as (select hunter_collection_v73() data)
  select jsonb_set(data,'{earned}',(data->'earned')||coalesce((
    select jsonb_agg(distinct 'champ-'||event) from championship_places
    where hunter=auth.uid() and place=1 and season<to_char(timezone('Asia/Manila',now()),'YYYY-MM')
  ),'[]')) from prior
$$;
revoke execute on function public.hunter_collection() from public,anon,authenticated;

create function public.champ_stage(kind text, step int) returns jsonb language sql immutable
set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'move',case kind when 'strength' then 'push' when 'speed' then 'squat' when 'endurance' then 'plank'
      else (array['squat','push','plank'])[step%3+1] end,
    'seconds',case kind when 'survival' then 45 when 'endurance' then 0 else 60 end,
    'goal',case when kind='survival' then (array[least(24,5+2*(step/3)),least(20,3+2*(step/3)),least(35,10+5*(step/3))])[step%3+1] end,
    'round',1+step/3,'leg',1+step%3)
$$;
revoke execute on function public.champ_stage(text,int) from public,anon,authenticated;

-- Return only the current division's standings. Previous months are browsable
-- by season, with no public IDs, raw samples or private names in the response.
create function public.champ_board(month_key text, div_key text, me uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  with ranked as materialized (
    select * from championship_places where season=month_key and division=div_key
  )
  select coalesce(jsonb_agg(jsonb_build_object('event',r.event,'score',r.score,'place',r.place,
    'me',coalesce(r.hunter=me,false),'name',case when r.hunter=me then 'You'
      when r.hunter is not null and arena_visible(r.hunter) and not social_blocked(r.hunter) then p.name
      else 'Anonymous hunter' end) order by r.event,r.place,r.id),'[]')
  from ranked r left join profiles p on p.id=r.hunter where r.place<=10 or r.hunter=me
$$;
revoke execute on function public.champ_board(text,text,uuid) from public,anon,authenticated;

-- Private activity and fatigue credit, separate from mission and trial rewards.
create table public.championship_activity(
  id uuid primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  played timestamptz not null, event text not null, seconds int not null, score int not null, stages int not null
);
create index championship_activity_recent on public.championship_activity(user_id,played);
alter table public.championship_activity enable row level security;
revoke all on public.championship_activity from public,anon,authenticated;
grant select on public.championship_activity to authenticated;
create policy championship_history on public.championship_activity for select to authenticated using(user_id=auth.uid());

create or replace view public.player_activity with (security_invoker=true) as
  select r.user_id,r.id,r.created_at,r.mission_title,r.awarded_xp,r.elapsed_seconds,
    r.blocks_done,r.total_blocks,r.blocks_done=r.total_blocks and r.total_blocks>0 as completed,
    null::text as arena_mode
  from public.session_runs r where r.user_id=auth.uid()
    and (r.blocks_done>0 or exists(select from public.session_blocks b where b.session_run_id=r.id and 0<any(b.set_amounts)))
  union all
  select a.user_id,a.id,a.finished_at,
    case a.mode when 'rank' then 'Rank '||a.target||' exam' when 'daily' then 'Daily trial'
      when 'weekly' then 'Weekly trial' when 'raid' then 'Boss raid' else 'Survival' end,
    0,round(a.active_ms/1000.0)::int,
    (select count(*)::int from generate_subscripts(a.results,1) i where a.results[i]>=a.goals[i]),
    case when a.mode='survival' and a.passed then cardinality(a.results) else cardinality(a.goals) end,
    a.passed is true,a.mode
  from public.arena_runs a where a.user_id=auth.uid() and a.finished_at is not null and 0<any(a.results)
  union all
  select user_id,id,finished_at,'Movement benchmark',0,round(active_ms/1000.0)::int,1,1,true,'benchmark'
  from public.movement_checks where user_id=auth.uid() and finished_at is not null
  union all
  select user_id,id,played,initcap(event)||' championship',0,seconds,
    greatest(stages,1),greatest(stages,1),score>0,'championship'
  from public.championship_activity where user_id=auth.uid();

create or replace function public.training_day(payload jsonb) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with page as (
    select r.id,r.created_at,r.mission_title,r.awarded_xp,r.elapsed_seconds,r.blocks_done,r.total_blocks,
      r.completed,r.arena_mode
    from player_activity r
    where r.created_at >= (payload->>'day')::date::timestamp at time zone 'Asia/Manila'
      and r.created_at < ((payload->>'day')::date+1)::timestamp at time zone 'Asia/Manila'
      and (payload->>'id' is null or (r.created_at,r.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
    order by r.created_at desc,r.id desc limit 11
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('blocks',case when p.arena_mode is null then (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name',b.exercise_name,'target',b.target_reps,'sets',b.target_sets,'amounts',b.set_amounts,'weights',b.set_weights,'done',b.done
    ) order by b.block_index),'[]') from session_blocks b where b.session_run_id=p.id
  ) when p.arena_mode='championship' then (
    select jsonb_build_array(jsonb_build_object('name',initcap(event)||' championship',
      'target',score||case event when 'endurance' then 's' when 'survival' then ' rounds' else ' reps' end,
      'sets',1,'amounts',jsonb_build_array(score),'done',score>0)) from championship_activity where id=p.id
  ) when p.arena_mode='benchmark' then (
    select jsonb_build_array(jsonb_build_object(
      'name',case movement when 'push' then 'Push-ups' when 'squat' then 'Squats' else 'Forearm plank' end,
      'target',score::text||case when movement='plank' then 's' else '' end,
      'sets',1,'amounts',jsonb_build_array(score),'done',true))
    from movement_checks where id=p.id
  ) else (
    select jsonb_agg(jsonb_build_object(
      'name',case a.movements[i] when 'push' then 'Push-ups' when 'squat' then 'Squats' else 'Forearm plank' end,
      'target',a.goals[i]::text||case when a.movements[i]='plank' then 's' else '' end,
      'sets',1,'amounts',case when a.results[i] is null then '[]'::jsonb else jsonb_build_array(a.results[i]) end,
      'done',coalesce(a.results[i]>=a.goals[i],false)
    ) order by i) from arena_runs a,generate_subscripts(a.goals,1) i where a.id=p.id and i<=p.total_blocks
  ) end) order by p.created_at desc,p.id desc),'[]') from page p
$$;

create function public.championship(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; kind text:=payload->>'event';
  t timestamptz; month_key text; div_key text; board_month text; board_div text;
  e championship_entries%rowtype; a championship_attempts%rowtype;
  plan jsonb; move_key text; frames jsonb:=payload->'frames'; sample_count int;
  wall_ms int; last_ms int; first_ms int; check_ms int; n int; result int; fatigue int;
  score_delta int; stage_passed boolean; outcome jsonb; next_chunk boolean;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if cmd is null or cmd not in ('view','begin','continue','checkpoint','submit','stop') then raise exception 'Unknown championship action'; end if;
  select arena_division(rank) into strict div_key from progression_state where user_id=me for update;
  t:=clock_timestamp();
  month_key:=to_char(timezone('Asia/Manila',t),'YYYY-MM');
  select * into e from championship_entries where hunter=me and season=month_key;
  if e.id is not null then
    div_key:=e.division;
    update championship_attempts set closed=true where entry=e.id and not closed and expires<t;
    select * into a from championship_attempts where entry=e.id and not closed;
  end if;
  if cmd='begin' then
    if kind is null or kind not in ('strength','speed','endurance','survival') then raise exception 'Choose an event'; end if;
    if payload->>'season' is distinct from month_key then raise exception 'Month changed. Refresh Championships.'; end if;
    if a.id is not null then raise exception 'Finish or stop your active attempt first'; end if;
    if e.id is null then
      insert into championship_entries(hunter,season,division) values(me,month_key,div_key) returning * into e;
    end if;
    if kind='survival' then
      perform check_benchmark_move('push'); perform check_benchmark_move('squat'); perform check_benchmark_move('plank');
    end if;
    perform check_benchmark_move(champ_stage(kind,0)->>'move');
    select count(*)+1 into n from championship_attempts where entry=e.id and event=kind;
    if n>3 then raise exception 'All three attempts used this month'; end if;
    insert into championship_attempts(entry,event,attempt,started,expires)
      values(e.id,kind,n,t,t+interval '70 seconds') returning * into a;
  elsif cmd<>'view' then
    if a.id is null or payload->>'nonce' is distinct from a.nonce::text then
      raise exception 'Attempt expired or changed. Refresh your scores.';
    end if;
    kind:=a.event;
    plan:=champ_stage(kind,a.stage); move_key:=plan->>'move';
    if cmd='stop' then
      update championship_attempts set closed=true where id=a.id returning * into a;
    elsif cmd='continue' then
      if a.started is not null or a.ready is null or t<a.ready then raise exception 'Wait for the next stage'; end if;
      perform check_benchmark_move(move_key);
      update championship_attempts set started=t,expires=t+interval '55 seconds',ready=null,nonce=gen_random_uuid(),
        checkpoint=null,samples=null where id=a.id returning * into a;
    else
      if a.started is null then raise exception 'Start the camera first'; end if;
      perform check_benchmark_move(move_key);
      if jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between 2 and 780
        then raise exception 'Incomplete camera recording'; end if;
      sample_count:=jsonb_array_length(frames);
      wall_ms:=floor(extract(epoch from t-a.started)*1000);
      first_ms:=(frames#>>'{0,0}')::int; last_ms:=(frames#>>'{-1,0}')::int;
      if first_ms is distinct from 0 or last_ms is null or last_ms>60000 or sample_count*250<last_ms
        or wall_ms-(a.held_ms+last_ms) not between 0 and 8000 then raise exception 'Check timing and keep your body in view'; end if;
      result:=arena_score(move_key,frames);
      if a.boundary is not null and a.boundary is distinct from md5(((frames->0)-0)::text) then
        raise exception 'Hold segment changed'; end if;
      check_ms:=case when kind in ('strength','speed') then 30000 else 1000 end;
      if cmd='checkpoint' then
        if a.checkpoint is not null or a.held_ms>0 or last_ms not between check_ms and check_ms+900 then
          raise exception 'Missed live camera check'; end if;
        update championship_attempts set checkpoint=md5(frames::text),samples=sample_count where id=a.id;
        return '{"ok":true}'::jsonb;
      end if;
      if a.held_ms=0 and (a.checkpoint is null or a.checkpoint is distinct from (
        select md5(jsonb_agg(f order by i)::text) from jsonb_array_elements(frames) with ordinality as x(f,i) where i<=a.samples
      )) then raise exception 'Missing or changed live samples'; end if;
      if kind in ('strength','speed') and (last_ms<59450 or wall_ms<60000) then raise exception 'Complete the full 60 seconds'; end if;
      if kind='survival' and last_ms>45000 then raise exception 'Stage exceeded 45 seconds'; end if;
      if exists(select from hunter_assessments where md5(frames::text)=any(signatures)) then raise exception 'Duplicate motion recording'; end if;
      perform check_relative_trace(frames);
      next_chunk:=false;
      stage_passed:=false;
      if kind='endurance' then
        -- Overlapping boundary frame. Absolute time is measured from the original start,
        -- including network time. A broken hold cannot be stitched back together.
        if last_ms>30900 or exists(select from jsonb_array_elements(frames) f where
          (f->>1)::int<150 or (f->>2)::int not between 60 and 120 or (f->>3)::int<150 or (f->>4)::int>30)
          then raise exception 'Hold interrupted'; end if;
        next_chunk:=payload->>'more' is not distinct from 'true';
        if next_chunk and last_ms<30000 then raise exception 'Incomplete hold segment'; end if;
        a.held_ms:=a.held_ms+last_ms;
        a.score:=a.held_ms/1000;
      elsif kind='survival' then
        stage_passed:=result>=(plan->>'goal')::int;
        if stage_passed then a.stage:=a.stage+1; end if;
        a.score:=a.stage/3;
      else a.score:=result;
      end if;
      update championship_attempts set score=a.score,stage=a.stage,held_ms=a.held_ms,nonce=gen_random_uuid(),
        closed=not (stage_passed or next_chunk),
        boundary=case when next_chunk then md5(((frames->-1)-0)::text) end,
        ready=case when stage_passed then t+interval '15 seconds' end,
        started=case when next_chunk then a.started end,
        expires=case when next_chunk then a.started+make_interval(secs=>a.held_ms/1000.0+40)
          when stage_passed then t+interval '75 seconds' else t end
        where id=a.id returning * into a;
      if result>0 then
        insert into championship_activity values(a.id,me,t,kind,round(last_ms/1000.0)::int,a.score,a.stage)
          on conflict(id) do update set seconds=championship_activity.seconds+excluded.seconds,
            score=excluded.score,stages=excluded.stages,played=t;
        score_delta:=case when kind='endurance' then least(6,ceil(last_ms/5000.0)::int) else 6 end;
        fatigue:=least(100,fatigue_before_effort()+score_delta);
        update fatigue_state set fatigue_value=fatigue,fatigue_state=sysfit_fatigue_state_for_value(fatigue),
          recovery_speed=sysfit_fatigue_recovery_for_value(fatigue),last_session_at=t where user_id=me;
      end if;
      if next_chunk then return jsonb_build_object('nonce',a.nonce,'score',a.score); end if;
      outcome:=jsonb_build_object('event',kind,'score',a.score,'passed',stage_passed,'result',result);
    end if;
  end if;
  if cmd in ('begin','continue') then return jsonb_build_object('nonce',a.nonce); end if;
  board_div:=coalesce(payload->>'division',div_key);
  board_month:=coalesce(payload->>'month',month_key);
  if board_div not in ('Open','Elite','Apex') or board_month>month_key or board_month!~'^[0-9]{4}-(0[1-9]|1[0-2])$'
    then raise exception 'Invalid standings'; end if;
  return jsonb_build_object('season',month_key,'division',div_key,'now',t,'shared',arena_visible(me),
    'boardMonth',board_month,'boardDivision',board_div,'rows',champ_board(board_month,board_div,me),
    'months',coalesce((select jsonb_agg(distinct season order by season desc) from championship_entries where season<month_key),'[]'),
    'attempts',coalesce((select jsonb_object_agg(event,used) from (
      select event,count(*) used from championship_attempts where entry=e.id group by event
    ) q),'{}'),
    'best',coalesce((select jsonb_object_agg(event,score) from championship_places where id=e.id),'{}'),
    'active',case when a.id is not null and not a.closed then champ_stage(a.event,a.stage)||
      jsonb_build_object('event',a.event,'nonce',a.nonce,'ready',a.ready,'expires',a.expires,'score',a.score) end,
    'outcome',outcome);
end $$;
revoke execute on function public.championship(jsonb) from public,anon;
grant execute on function public.championship(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT phase 74 installed' as result;
