begin;

-- Keep the signed delta used by the prescription engine and the registered plan validator.
create or replace function public.record_session_effort(run_id uuid, effort integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  update session_runs set perceived_effort = effort where id = run_id and user_id = hunter;
  if not found or effort is null then raise exception 'Invalid session rating'; end if;
  -- Editing an older rating should not change a newer prescription.
  if run_id = (select id from session_runs where user_id = hunter order by created_at desc limit 1) then
    update adaptation_profile set next_session_tuning = jsonb_build_object(
      'repMultiplier', case effort when 1 then 1.1 when 2 then 1.05 when 4 then 0.95 when 5 then 0.9 else 1 end,
      'setReduction', case when effort = 5 then -1 else 0 end,
      'preferSaferAlternatives', effort = 5,
      'intensityNote', case when effort < 3 then 'Slightly higher volume after your last rating.'
        when effort > 3 then 'Lower volume after your last rating.' else 'Maintain your current intensity.' end)
      where user_id = hunter;
  end if;
end;
$$;

update public.adaptation_profile
set next_session_tuning=jsonb_set(next_session_tuning,'{setReduction}','-1')
where next_session_tuning->>'setReduction'='1';

-- Reconcile before reading the profile or awarding XP. Match honor_rest_days and Streak Guard.
create function public.refresh_training_streak() returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid();
  today date:=timezone('Asia/Manila',now())::date;
  previous_day date;
  days int;
  schedule int[];
begin
  select streak_days,timezone('Asia/Manila',last_session_date)::date into days,previous_day
    from progression_state where user_id=player for update;
  if not found or days=0 or previous_day in (today,today-1) then return days; end if;
  if previous_day=today-2 and exists(select from skill_equips where user_id=player and skill_id='streak-guard')
    then return days; end if;
  if today-previous_day between 2 and 7 then
    select weekdays into schedule from training_preferences where user_id=player;
    if not exists(select from generate_series(1,today-previous_day-1) i
      where extract(isodow from previous_day+i)::int=any(coalesce(schedule,array[1,2,4,5,6])))
      then return days; end if;
  end if;
  update progression_state set streak_days=0 where user_id=player;
  return 0;
end $$;

alter function public.finalize_session_run(jsonb) rename to finalize_session_v33;
revoke execute on function public.finalize_session_v33(jsonb) from public,anon,authenticated;
create function public.finalize_session_run(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform refresh_training_streak();
  return finalize_session_v33(payload);
end $$;
revoke execute on function public.refresh_training_streak(),public.finalize_session_run(jsonb) from public,anon;
grant execute on function public.refresh_training_streak(),public.finalize_session_run(jsonb) to authenticated;

-- Simultaneous clears of one phase earn personal credit but open only the next phase.
-- Derive the shared meter, next assignment and victory from the same committed hits.
create function public.raid_steps(phases int[]) returns int language sql immutable
set search_path=public,pg_temp as $$
  select case when phases @> array[0,1,2] then 3 when phases @> array[0,1] then 2
              when phases @> array[0] then 1 else 0 end
$$;

create or replace function public.issue_arena_format() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare needed_daily int; needed_weekly int; phase int;
begin
  if new.mode='rank' then
    select d,w into needed_daily,needed_weekly from (values
      ('D',0,0),('C',1,0),('B',2,0),('A',3,0),('S',4,1),('SS',0,2),('SSS',0,3),('Monarch',0,3)
    ) rules(tier,d,w) where tier=new.target;
    if not found then raise exception 'Unknown exam'; end if;
    if needed_daily>(select count(distinct period) from arena_runs where user_id=new.user_id and mode='daily' and passed)
      then raise exception 'Qualify with % daily clears on different days',needed_daily; end if;
    if needed_weekly>(select count(distinct period) from arena_runs where user_id=new.user_id and mode='weekly' and passed)
      then raise exception 'Qualify with % weekly trials in different weeks',needed_weekly; end if;
    if new.target='B' then new.movements:='{squat,push,plank,squat,push,plank}'; new.goals:='{7,5,15,8,5,15}'; end if;
    if new.target='A' then new.movements:='{plank,squat,push,plank}'; new.goals:='{20,20,15,20}'; end if;
    if new.target='S' then new.movements:='{push,plank,squat,push}'; new.goals:='{10,50,25,10}'; end if;
  elsif new.mode='daily' then
    new.theme:=daily_card(new.period);
    case new.theme
      when 0 then new.movements:='{squat,push}'; new.goals:='{6,3}';
      when 1 then new.movements:='{plank,squat}'; new.goals:='{12,6}';
      when 2 then new.movements:='{push,plank}'; new.goals:='{4,10}';
      when 3 then new.movements:='{squat,plank}'; new.goals:='{8,12}';
      when 4 then new.movements:='{plank,push}'; new.goals:='{15,3}';
      when 5 then new.movements:='{push,squat}'; new.goals:='{4,5}';
      when 6 then new.movements:='{squat,push,plank}'; new.goals:='{4,2,8}';
      when 7 then new.movements:='{plank,squat,push}'; new.goals:='{10,5,2}';
      when 8 then new.movements:='{push,plank,squat}'; new.goals:='{3,8,4}';
    end case;
  elsif new.mode='weekly' then
    new.theme:=((new.period-date '2020-01-06')/7)%3;
    case new.theme
      when 0 then new.movements:='{squat,push,plank}'; new.goals:='{16,6,20}';
      when 1 then new.movements:='{push,plank,squat}'; new.goals:='{10,20,10}';
      when 2 then new.movements:='{plank,squat,push}'; new.goals:='{35,10,6}';
    end case;
  elsif new.mode='raid' then
    select least(2,raid_steps(array_agg(boss_phase))) into phase from arena_runs where raid_clan=new.raid_clan and mode='raid' and passed
      and period between date_trunc('week',new.period::timestamp)::date and new.period;
    new.boss_phase:=phase;
    if phase>0 then
      new.goals[phase+1]:=new.goals[phase+1]+phase*case when new.movements[phase+1]='plank' then 5 else 1 end;
      new.movements:=new.movements[phase+1:3]||new.movements[1:phase];
      new.goals:=new.goals[phase+1:3]||new.goals[1:phase];
    end if;
  end if;
  return new;
end $$;

create or replace function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  hits as (
    select user_id,period,boss_phase from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),'damage',raid_steps(array_agg(boss_phase))*2,'hunters',count(distinct user_id),
    'mine',count(*) filter(where user_id=auth.uid())*2,
    'log',coalesce(jsonb_agg(jsonb_build_object('date',period,'phase',boss_phase) order by period desc)
       filter(where user_id=auth.uid()),'[]')) from hits
$$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,theme,boss_phase,raid_clan
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), latest as (
    select distinct on (mode) * from history where not interrupted order by mode,finished_at desc,id desc
  ), stages as (
    select movements[i] movement,max(results[i]) best from history,generate_subscripts(results,1) i group by 1
  ), training as (
    select case b.exercise_name when 'Push-ups' then 'push' when 'Bodyweight squats' then 'squat' when 'Plank' then 'plank' end movement,
      max(s.created_at) last_at
    from session_runs s join session_blocks b on b.session_run_id=s.id
    where s.user_id=auth.uid() and b.phase='main' and b.done and s.blocks_done=s.total_blocks and s.blocks_done>0
      and b.exercise_name in ('Push-ups','Bodyweight squats','Plank')
      and (b.completed_reps>0 and b.exercise_name<>'Plank' or b.completed_seconds>0 and b.exercise_name='Plank')
    group by 1
  ), seasons as (
    select to_char(timezone('Asia/Manila',finished_at),'YYYY-MM') season,count(*) clears from history where passed group by 1
  ), raids as (
    select distinct raid_clan,date_trunc('week',period::timestamp)::date monday from history where mode='raid' and passed
  ), victories as (
    select r.monday from raids r join arena_runs a on a.raid_clan=r.raid_clan and a.period between r.monday and r.monday+6
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(distinct a.user_id)>=2
        and (raid_steps(array_agg(a.boss_phase))=3
          -- Keep pre-phase legacy victories with no recorded phases in completed weeks.
          or (r.monday<date_trunc('week',timezone('Asia/Manila',now()))::date
            and count(a.boss_phase)=0 and count(*)>=3))
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
    'seasonRecord',podium_record(),
    'seasonPoints',coalesce((select clears from season_scores where hunter=auth.uid()
      and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),0),
    'daily',(select count(distinct period) from history where mode='daily' and passed),
    'dailyBest',coalesce((select max(i) from history,generate_subscripts(results,1) i
      where mode='daily' and theme=daily_card(timezone('Asia/Manila',now())::date) and results[i]>=goals[i]),0),
    'collectibles',coalesce((select jsonb_object_agg(theme,n) from (
      select theme,count(*) n from history where mode='weekly' and passed and theme is not null group by theme
    ) rewards),'{}'),
    'raidDamage',(select count(*)*2 from history where mode='raid' and passed),
    'latest',coalesce((select jsonb_agg(to_jsonb(l)-'raid_clan' order by finished_at desc,id desc) from latest l),'[]'),
    'promotions',coalesce((select jsonb_agg(target order by finished_at,id) from history where mode='rank' and passed),'[]'),
    'clears',(select count(*) from history where passed),
    'weekly',(select count(distinct period) from history where mode='weekly' and passed),
    'best',coalesce((select jsonb_object_agg(movement,best) from stages),'{}'),
    'practiced',coalesce((select jsonb_object_agg(movement,last_at) from training),'{}'),
    'season',to_char(timezone('Asia/Manila',now()),'YYYY-MM'),
    'seasonClears',coalesce((select clears from seasons where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),0),
    'medals',coalesce((select jsonb_agg(season order by season desc) from seasons where clears>=8),'[]'),
    'raidWins',(select count(*) from victories),
    'raid',raid_progress(),
    'survivalBest',coalesce((select max(i) from history,generate_subscripts(results,1) i where mode='survival' and results[i]>=goals[i]),0)
  )
$$;

-- One shared opportunity per daily/weekly opening. The existing unique award index
-- enforces one passed run per hunter, mode and period. Never reopen a closed month.
create function public.championship_trial(kind text, opens date, finished timestamptz)
returns boolean language sql immutable strict set search_path=public,pg_temp as $$
  select date_trunc('month',opens::timestamp)=date_trunc('month',d::timestamp)
    and case kind when 'daily' then d=opens when 'weekly' then d between opens and opens+6 else false end
  from (select timezone('Asia/Manila',finished)::date d) t
$$;

create or replace function public.count_season_clear() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='UPDATE' and old.passed is true then return new; end if;
  if not coalesce(championship_trial(new.mode,new.period,new.finished_at),false) then return new; end if;
  insert into season_scores
    select to_char(timezone('Asia/Manila',new.finished_at),'YYYY-MM'),new.user_id,arena_division(rank),1,arena_visible(new.user_id)
    from progression_state where user_id=new.user_id
    on conflict(season,hunter) do update set clears=season_scores.clears+1;
  return new;
end $$;

-- Recalculate the open competition only. Keep existing qualified divisions, preferences,
-- historical podiums and all personal eight-clear crests.
lock table public.arena_runs in share row exclusive mode;
with totals as (
  select user_id,count(*) as n from public.arena_runs
  where passed and finished_at>=date_trunc('month',timezone('Asia/Manila',now())) at time zone 'Asia/Manila'
    and finished_at<=clock_timestamp() and public.championship_trial(mode,period,finished_at)
  group by user_id
)
update public.season_scores s set clears=coalesce((select n from totals t where t.user_id=s.hunter),0)
where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM');
delete from public.season_scores where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM') and clears=0;

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,s.division,s.place,s.clears,p.id=auth.uid() as me,
      (select target from arena_runs where user_id=p.id and mode='rank' and passed order by finished_at desc limit 1) as rank,
      (select count(*) from arena_runs where user_id=p.id and passed and championship_trial(mode,period,finished_at) and
        finished_at>=date_trunc('week',timezone('Asia/Manila',now())) at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold') limit 1) as sigil
    from season_places s join profiles p on p.id=s.hunter
    where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM') and s.place<=100
      and arena_visible(p.id) and not social_blocked(p.id)
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

-- Save only the elapsed camera time for measured work, excluding setup and rest.
-- Historical runs have no frame times. They contribute activity but no invented minutes.
alter table public.arena_runs add column active_ms bigint not null default 0;
create or replace function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
  amount int; target int; fatigue int; duration_ms int;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if idx<=cardinality(r.results) then return submit_stage_v27(payload); end if;
  if coalesce((payload#>>'{frames,0,0}')::int,901)>900 then raise exception 'Camera tracking started too late'; end if;
  result:=submit_stage_v27(payload);
  if (result->'results'->>(idx-1))::int>=(result->'goals'->>(idx-1))::int then
    insert into stage_traces(fingerprint,run_id) values(md5((payload->'frames')::text),r.id)
      on conflict do nothing;
    if not found then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  end if;
  -- Only a newly accepted stage reaches here. Duplicate retries exit above, and
  -- failed transaction checks roll back the movement, fatigue and timer together.
  amount:=(result->'results'->>(idx-1))::int;
  target:=(result->'goals'->>(idx-1))::int;
  if amount>0 then
    duration_ms:=greatest(0,(payload#>>'{frames,-1,0}')::int-(payload#>>'{frames,0,0}')::int);
    update arena_runs set active_ms=active_ms+duration_ms where id=r.id;
    fatigue:=least(100,(recover_fatigue_state()->>'fatigueValue')::int+ceil(6.0*amount/target)::int);
    update fatigue_state set fatigue_value=fatigue, fatigue_state=sysfit_fatigue_state_for_value(fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(fatigue),last_session_at=now() where user_id=r.user_id;
    result:=result||jsonb_build_object('active_ms',r.active_ms+duration_ms);
  end if;
  return result;
end $$;

-- One row per workout/attempt, with no synthetic training receipts or mission credit.
create view public.player_activity with (security_invoker=true) as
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
  from public.arena_runs a where a.user_id=auth.uid() and a.finished_at is not null and 0<any(a.results);
revoke all on public.player_activity from public,anon,authenticated;
grant select on public.player_activity to authenticated;

create or replace function public.training_month(period date) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with bounds as (select date_trunc('month',period::timestamp) as first_day), totals as (
    select timezone('Asia/Manila',r.created_at)::date as day,count(*) as sessions,
      sum(r.awarded_xp) as xp,sum(r.elapsed_seconds) as seconds,count(*) filter(where completed) as completed
    from player_activity r cross join bounds
    where r.created_at >= (first_day - interval '6 days') at time zone 'Asia/Manila'
      and r.created_at < (first_day + interval '1 month') at time zone 'Asia/Manila'
    group by 1
  )
  select jsonb_build_object(
    'first',(select timezone('Asia/Manila',min(created_at))::date from player_activity),
    'days',coalesce((select jsonb_object_agg(day,to_jsonb(t)-'day') from totals t),'{}')
  )
$$;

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
