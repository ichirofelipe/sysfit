begin;

-- Private, open-ended records. No arena_runs row, competitive points or training receipt.
create table public.movement_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  movement text not null check(movement in ('push','squat','plank')),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  score int, active_ms int, fingerprint text unique
);
create index movement_record_history on public.movement_checks(user_id,finished_at desc);
alter table public.movement_checks enable row level security;
revoke all on public.movement_checks from public,anon,authenticated;
grant select on public.movement_checks to authenticated;
create policy private_checks on public.movement_checks for select using(user_id=auth.uid());

-- Keep a personal benchmark trace from being credited again in a scored trial.
create function public.reject_saved_benchmark() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if exists(select from movement_checks where fingerprint=new.fingerprint)
    then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  return new;
end $$;
create trigger exclude_benchmark before insert on public.stage_traces for each row
  execute function public.reject_saved_benchmark();

create function public.check_benchmark_move(move text) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if move is null or move not in ('push','squat','plank') then raise exception 'Unknown benchmark'; end if;
  if exists(select from movement_restrictions where user_id=auth.uid() and cleared_at is null
    and reported_at>now()-interval '14 days' and (
      (area='upper-body' and move in ('push','plank')) or (area='lower-body' and move='squat')
      or (area='core-back' and move='plank')))
    then raise exception 'Movement restricted. Review your training settings.'; end if;
end $$;
revoke execute on function public.check_benchmark_move(text) from public,anon,authenticated;

create function public.start_benchmark(move text) returns uuid language plpgsql security definer
set search_path=public,pg_temp as $$
declare started uuid;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  if not found then raise exception 'Sign in first'; end if;
  perform check_benchmark_move(move);
  delete from movement_checks where user_id=auth.uid() and finished_at is null;
  insert into movement_checks(user_id,movement) values(auth.uid(),move) returning id into started;
  return started;
end $$;

create function public.submit_benchmark(payload jsonb) returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  r movement_checks%rowtype; frames jsonb:=payload->'frames';
  elapsed bigint; result int; fatigue int; last_ms int; trace text;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from movement_checks where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found then raise exception 'Restart the benchmark.'; end if;
  if r.finished_at is not null then return r.score; end if;
  perform check_benchmark_move(r.movement);
  elapsed:=floor(extract(epoch from clock_timestamp()-r.started_at)*1000)::bigint-5000;
  last_ms:=(frames->-1->>0)::int;
  if last_ms is null or last_ms not between elapsed-25000 and elapsed+250 or
    (frames->0->>0)::int not between 0 and 900 then raise exception 'Benchmark timing expired. Please retry.'; end if;
  result:=arena_score(r.movement,frames);
  if result<1 then raise exception 'No full movement detected. Try a practice drill.'; end if;
  trace:=md5(frames::text);
  if exists(select from stage_traces where fingerprint=trace) or exists(select from movement_checks where fingerprint=trace)
    then raise exception 'Duplicate movement recording. Start a fresh benchmark.'; end if;
  update movement_checks set finished_at=clock_timestamp(),score=result,fingerprint=trace,
    active_ms=last_ms-(frames->0->>0)::int where id=r.id;
  fatigue:=least(100,fatigue_before_effort()+6);
  update fatigue_state set fatigue_value=fatigue, fatigue_state=sysfit_fatigue_state_for_value(fatigue),
    recovery_speed=sysfit_fatigue_recovery_for_value(fatigue),last_session_at=now() where user_id=r.user_id;
  return result;
end $$;
revoke execute on function public.start_benchmark(text),public.submit_benchmark(jsonb) from public,anon;
grant execute on function public.start_benchmark(text),public.submit_benchmark(jsonb) to authenticated;

-- A missed rank stage remains a focus until a subsequent measured result reaches it.
-- Training is tracked separately. Targets for repeated rounds stay per-stage.
alter function public.arena_journal() rename to arena_journal_v35;
revoke execute on function public.arena_journal_v35() from public,anon,authenticated;
create function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with latest_rank as (
    select finished_at from arena_runs where user_id=auth.uid() and mode='rank' and finished_at is not null
      and not interrupted order by finished_at desc,id desc limit 1
  ), measured as (
    select movement,score,finished_at,true as benchmark from movement_checks where user_id=auth.uid() and finished_at is not null
    union all
    select a.movements[i],a.results[i],a.finished_at,false from arena_runs a,generate_subscripts(a.results,1) i
      where a.user_id=auth.uid() and a.finished_at is not null
  ), records as (
    select movement,max(score) best,max(score) filter(where benchmark) as benchmark,
      max(score) filter(where finished_at>(select finished_at from latest_rank)) as since_exam,
      (array_agg(score order by finished_at desc) filter(where benchmark))[1] as latest,
      count(*) filter(where benchmark) as checks
    from measured group by movement
  )
  select arena_journal_v35()||jsonb_build_object('records',
    coalesce((select jsonb_object_agg(movement,to_jsonb(r)-'movement') from records r),'{}'))
$$;
revoke execute on function public.arena_journal() from public,anon;
grant execute on function public.arena_journal() to authenticated;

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
  from public.movement_checks where user_id=auth.uid() and finished_at is not null;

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
      'name',b.exercise_name,'target',b.target_reps,'sets',b.target_sets,'amounts',b.set_amounts,'done',b.done
    ) order by b.block_index),'[]') from session_blocks b where b.session_run_id=p.id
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

commit;
