-- SYSFIT 1.0.16 / Phases 69, 70 and 71. Run once on phase 68, instead of applying these three files individually.
begin;
set local lock_timeout='5s';
do $preflight$ begin
  if to_regprocedure('public.gate_timing(jsonb)') is null or to_regprocedure('public.settle_before_gear(jsonb)') is null
    then raise exception 'Apply SYSFIT through phase 68 before this file'; end if;
  if to_regclass('public.training_days_69') is not null then raise exception 'Phase 69 already present. Check rollout before proceeding.'; end if;
end $preflight$;

-- 20270122_phase69_training.sql
-- Phase 69. Training earns rewards, never permanent attributes.
do $$ begin
  if to_regprocedure('public.gate_timing(jsonb)') is null then raise exception 'Apply phase 68 first'; end if;
end $$;
alter function public.complete_hunter_onboarding(jsonb) rename to onboarding_before_69;
revoke execute on function public.onboarding_before_69(jsonb), public.complete_stat_calibration(jsonb) from public,anon,authenticated;
create function public.complete_hunter_onboarding(payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in again'; end if;
  if exists(select from profiles where id=auth.uid() and onboarding_completed_at is not null for update) then return; end if;
  perform onboarding_before_69(payload||'{"stats":{"strength":0,"speed":0,"stamina":0},"badge":{},"bodyProfile":"light"}'::jsonb);
  update progression_state set last_calibration_date=null,pending_calibration=false where user_id=auth.uid();
end $$;
revoke execute on function public.complete_hunter_onboarding(jsonb) from public,anon;
grant execute on function public.complete_hunter_onboarding(jsonb) to authenticated;
update progression_state set pending_calibration=false where pending_calibration;

create table public.training_days_69(
  hunter uuid references auth.users on delete cascade, day date, kind text not null,
  run_key text not null, run_id uuid, choice text check(choice in ('gold','buff')), expires timestamptz,
  remaining int not null default 0 check(remaining between 0 and 3), primary key(hunter,day)
);
alter table public.training_days_69 enable row level security;
revoke all on public.training_days_69 from public,anon,authenticated;

-- Preserve an already earned workout key and prevent a second payout on rollout day.
insert into training_days_69(hunter,day,kind,run_key,run_id)
  select distinct on(user_id) user_id,timezone('Asia/Manila',now())::date,workout_type,
    coalesce(client_run_id,id::text),id from session_runs
  where created_at>=timezone('Asia/Manila',now())::date::timestamp at time zone 'Asia/Manila'
    and blocks_done=total_blocks and total_blocks>0 and mission_id<>'exam' and workout_type is not null
  order by user_id,created_at,id;

create or replace function public.finalize_training_v23(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_session jsonb := payload->'session';
  v_blocks jsonb := payload->'blocks';
  v_feedback jsonb := coalesce(payload->'feedback', '[]');
  v_key text := nullif(v_session->>'clientRunId','');
  v_mission text := v_session->>'missionId';
  v_workout_type text := v_session->>'workoutType';
  v_sqs integer := greatest(0, least(100, (v_session->>'sqs')::integer));
  v_today date := timezone('Asia/Manila', now())::date;
  v_period text;
  v_prev progression_state%rowtype;
  v_new progression_state%rowtype;
  v_session_run_id uuid;
  v_result jsonb;
  v_total_blocks integer := jsonb_array_length(v_blocks);
  v_blocks_done integer;
  v_sets integer;
  v_main_sets int;
  paid boolean:=false;
  v_load int:=0;
  v_credited date;
  v_completion_ratio numeric;
  v_base_xp integer;
  v_awarded_xp integer;
  v_skill_xp integer;
  v_fatigue integer;
  v_adjusted integer;
  v_new_level integer;
  v_new_xp integer;
  v_primary text := v_session->>'primaryStat';
  v_completed boolean;
  v_coins integer := 0;
  v_bonus integer := 0;
  v_reward text;
  v_units numeric;
  v_goal integer;
  v_progress numeric;
  v_daily boolean := v_mission = 'daily-prescribed-session';
begin
  select * into v_prev from progression_state where user_id = v_user_id for update;
  if not found or v_key is null or length(v_key) > 128 then raise exception 'Missing hunter or session ID'; end if;
  select receipt into v_result from session_runs where user_id = v_user_id and client_run_id = v_key;
  if found then return v_result; end if;
  if v_total_blocks is null or v_total_blocks not between 1 and 32 or v_session->>'sqs' is null
    or exists (select from jsonb_array_elements(v_blocks) b
      where coalesce((b->>'targetSets')::int,0) not between 1 and 20
        or coalesce((b->>'completedSets')::int,-1) not between 0 and (b->>'targetSets')::int
        or (b->>'done')::boolean is distinct from ((b->>'completedSets')::int = (b->>'targetSets')::int))
  then raise exception 'Invalid session blocks'; end if;
  select count(*) filter (where (b->>'done')::boolean), sum((b->>'completedSets')::int)
    into v_blocks_done, v_sets from jsonb_array_elements(v_blocks) b;
  select coalesce(sum((b->>'completedSets')::int) filter(where (b->>'done')::boolean),0) into v_main_sets from jsonb_array_elements(v_blocks) b where b->>'phase'='main';
  select sum((b->>'loadPoints')::int) into v_load from jsonb_array_elements(v_blocks) b;
  v_completion_ratio := v_blocks_done::numeric / v_total_blocks;
  v_base_xp := greatest(0, least(v_sets * 28, (v_session->>'baseXp')::int));
  v_new_level := v_prev.level;

  v_completed := v_blocks_done = v_total_blocks;
  -- A four-set minimum keeps one-exercise drills out of the daily economy.
  -- All writes below share the progression lock and roll back with a failed save.
  if v_completed and v_main_sets>0 and (v_mission not in ('general-training','focus-session') or v_main_sets>=4) then
    insert into training_days_69(hunter,day,kind,run_key)
      values(v_user_id,v_today,v_workout_type,v_key) on conflict do nothing;
    paid:=found;
  end if;
  if not paid then v_base_xp:=0; end if;
  if v_mission = 'exam' or v_session->>'examTarget' is not null then
    raise exception 'Use a camera exam in the Arena';
  elsif v_mission = 'first-prescribed-session' and paid then
    v_reward := 'first-prescribed-session';
    v_coins := 40;
  elsif paid and v_mission in ('general-training','focus-session') then
    v_coins:=case when v_workout_type='mobility-recovery' then 20 else 40 end;
  elsif (paid or not v_completed) and v_blocks_done > 0 and v_mission in ('daily-prescribed-session','weekly-strength-sessions','weekly-cardio-sessions') then
    v_goal := case v_mission when 'weekly-strength-sessions' then 3 when 'weekly-cardio-sessions' then 2 else 1 end;
    v_period := to_char(case when v_daily then v_today else date_trunc('week',v_today::timestamp)::date end, 'YYYY-MM-DD');
    select coalesce(session_units, progress * v_goal),last_credit_day into v_units,v_credited from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    -- Repeating the same easy blocks must never stand in for a complete workout.
    v_units := case
      when v_daily then greatest(coalesce(v_units,0),v_completion_ratio)
      when paid and v_credited is distinct from v_today then least(v_goal,coalesce(v_units,0)+1)
      else coalesce(v_units,0)
    end;
    v_progress := case when v_units >= v_goal - 0.0000001 then 1 else least(0.9999, round(v_units/v_goal,4)) end;
    if v_progress = 1 and paid then
      v_reward := 'mission-complete-' || v_mission || '-' || v_period;
      v_coins := case when v_daily then 40 else 120 end;
      v_bonus := case v_goal when 1 then 80 when 2 then 200 else 320 end;
    end if;
    insert into mission_progress(user_id,mission_id,progress,session_units,daily_key,weekly_key,last_credit_day,completed_at,claimed_at)
      values(v_user_id,v_mission,v_progress,v_units,case when v_daily then v_period end,
        case when not v_daily then v_period end,case when v_completed then v_today else v_credited end,case when v_progress=1 then now() end,case when v_progress=1 then now() end)
      on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
        daily_key=excluded.daily_key, weekly_key=excluded.weekly_key,last_credit_day=excluded.last_credit_day,
        completed_at=excluded.completed_at,claimed_at=excluded.claimed_at
      where mission_progress.progress < 1 or coalesce(mission_progress.daily_key,mission_progress.weekly_key) is distinct from v_period;
  end if;
  if v_completed and not paid and v_mission in ('weekly-strength-sessions','weekly-cardio-sessions') then
    select progress,last_credit_day into v_progress,v_credited from mission_progress
      where user_id=v_user_id and mission_id=v_mission and weekly_key=date_trunc('week',v_today::timestamp)::date::text;
    v_progress:=coalesce(v_progress,0);
  end if;
  if v_prev.claimed_reward_ids ? v_reward then
    v_reward := null;
    v_coins := 0;
    v_bonus := 0;
  end if;

  v_fatigue := case when v_load>0 then fatigue_before_effort() else (recover_fatigue_state()->>'fatigueValue')::int end;
  v_adjusted := round(round(v_base_xp * v_completion_ratio) *
    case when v_fatigue > 75 then 0.5 when v_fatigue > 50 then 0.75 else 1 end);
  select round(v_adjusted * coalesce(sum(case
    when skill_id='unbroken-will' and v_prev.streak_days >= 30 then 0.15
    when skill_id='system-devotion' and v_prev.streak_days >= 60 then 0.20
    when v_primary='strength' then case skill_id when 'iron-body' then 0.12 when 'steel-body' then 0.18 when 'titan-body' then 0.25 end
    when v_primary='stamina' then case skill_id when 'endurance-core' then 0.12 when 'second-wind' then 0.18 when 'iron-lungs' then 0.25 end
    when v_primary='speed' then case skill_id when 'quick-step' then 0.12 when 'velocity-boost' then 0.18 when 'ghost-step' then 0.25 end
  end),0)) into v_skill_xp from skill_equips where user_id = v_user_id;
  v_awarded_xp := v_adjusted + v_skill_xp + v_bonus;
  v_new_xp := v_prev.xp + v_awarded_xp;
  while v_new_xp >= sysfit_xp_for_level(v_new_level) loop
    v_new_xp := v_new_xp - sysfit_xp_for_level(v_new_level);
    v_new_level := v_new_level + 1;
  end loop;

  if v_main_sets>0 or (v_sets>0 and v_blocks_done>0) then
    update progression_state set
      level=v_new_level, xp=v_new_xp, coins=coins+v_coins,
      claimed_reward_ids=case when v_reward is null then claimed_reward_ids else claimed_reward_ids || jsonb_build_array(v_reward) end,
      streak_days=case (last_session_date at time zone 'Asia/Manila')::date
        when v_today then streak_days when v_today-1 then streak_days+1
        when v_today-2 then case when exists(select from skill_equips where user_id=v_user_id and skill_id='streak-guard')
          then streak_days+1 else 1 end else 1 end,
      last_session_date=now(), total_sessions_completed=total_sessions_completed+v_completed::int,
      high_sqs_session_count=high_sqs_session_count+(v_completed and v_sqs>=85)::int,
      just_right_streak=case when jsonb_array_length(v_feedback)=0 then just_right_streak
        when (select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right') >= jsonb_array_length(v_feedback)*0.6
        then just_right_streak+1 else 0 end,
      recent_session_sqs=case when jsonb_array_length(recent_session_sqs)>=10 then recent_session_sqs-0
        else recent_session_sqs end || jsonb_build_array(v_sqs),
      sessions_by_type=jsonb_set(sessions_by_type,array[v_workout_type],
        to_jsonb(coalesce((sessions_by_type->>v_workout_type)::int,0)+v_completed::int)),
      sqs_history=sqs_history || jsonb_build_array(jsonb_build_object('sqs',v_sqs,'recordedAt',now())),
      night_session_count=night_session_count + (v_completed and extract(hour from timezone('Asia/Manila',now())) in (22,23,0,1,2,3,4))::int
    where user_id=v_user_id returning * into v_new;
    update adaptation_profile set
      recent_too_easy_count=recent_too_easy_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-easy'),
      recent_too_hard_count=recent_too_hard_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-hard'),
      recent_just_right_count=recent_just_right_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right'),
      recent_completion_ratios=recent_completion_ratios || jsonb_build_array(v_completion_ratio),
      last_prescribed_workout_types=last_prescribed_workout_types || jsonb_build_array(v_workout_type),
      next_session_tuning=case when v_main_sets>0 then '{}'::jsonb else next_session_tuning end
      where user_id=v_user_id;
  end if;

  if v_load>0 then
    v_fatigue:=least(100,v_fatigue+v_load);
    update fatigue_state set fatigue_value=v_fatigue,fatigue_state=sysfit_fatigue_state_for_value(v_fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(v_fatigue),last_session_at=now() where user_id=v_user_id;
  end if;

  insert into public.session_runs (
    user_id,
    mission_id,
    mission_title,
    workout_type,
    tier,
    focus_archetype,
    focus_label,
    elapsed_seconds,
    pause_seconds,
    pause_count,
    sqs,
    sqs_components,
    base_xp,
    awarded_xp,
    completion_ratio,
    blocks_done,
    total_blocks
  )
  values (
    v_user_id,
    coalesce(v_session ->> 'missionId', 'unknown-session'),
    coalesce(v_session ->> 'missionTitle', 'Session'),
    v_workout_type,
    coalesce(v_session ->> 'tier', 'foundation'),
    nullif(v_session ->> 'focusArchetype', ''),
    nullif(v_session ->> 'focusLabel', ''),
    coalesce((v_session ->> 'elapsedSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseCount')::integer, 0),
    v_sqs,
    coalesce(v_session -> 'sqsComponents', '{}'::jsonb),
    v_base_xp,
    v_awarded_xp,
    v_completion_ratio,
    v_blocks_done,
    v_total_blocks
  )
  returning id into v_session_run_id;
  if paid then
    update training_days_69 set run_id=v_session_run_id where hunter=v_user_id and day=v_today;
  end if;

  insert into public.session_blocks (
    session_run_id,
    block_index,
    exercise_name,
    phase,
    target_sets,
    target_reps,
    completed_sets,
    completed_reps,
    rest_seconds,
    done
  )
  select
    v_session_run_id,
    coalesce((block.value ->> 'blockIndex')::integer, block.ordinality - 1),
    coalesce(block.value ->> 'exerciseName', 'Unknown exercise'),
    nullif(block.value ->> 'phase', ''),
    coalesce((block.value ->> 'targetSets')::integer, 0),
    coalesce(block.value ->> 'targetReps', '0'),
    coalesce((block.value ->> 'completedSets')::integer, 0),
    coalesce((block.value ->> 'completedReps')::integer, 0),
    coalesce((block.value ->> 'restSeconds')::integer, 0),
    coalesce((block.value ->> 'done')::boolean, false)
  from jsonb_array_elements(v_blocks) with ordinality as block(value, ordinality);

  insert into public.session_feedback (session_run_id, feedback_type)
  select
    v_session_run_id,
    feedback.value #>> '{}'
  from jsonb_array_elements(v_feedback) as feedback(value);

  v_result := jsonb_build_object(
    'sessionRunId',v_session_run_id,'prevLevel',v_prev.level,'newLevel',v_new_level,
    'leveledUp',v_new_level>v_prev.level,'awardedXp',v_awarded_xp,'completionRatio',v_completion_ratio,
    'awardedCoins',v_coins,'missionXp',v_bonus,'skillXp',v_skill_xp,'statDeltas','{"strength":0,"speed":0,"stamina":0,"discipline":0}'::jsonb,'trainingPaid',paid,
    'mainSets',v_main_sets,'baseXp',v_base_xp,'missionProgress',v_progress,'loadPoints',v_load,
    'weeklyRepeat',coalesce(not v_daily and v_completed and v_credited=v_today,false),'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
create or replace function public.settle_before_gear(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  result jsonb;
  workout text:=payload#>>'{session,workoutType}';
  mission text;
  week_key text:=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD');
  units numeric;
  today date:=timezone('Asia/Manila',now())::date;
  credited date;
  goal int;
  reward text;
  bonus int;
  lvl int;
  points int;
begin
  if payload#>>'{session,missionId}'='exam' or payload#>>'{session,examTarget}' is not null then
    raise exception 'Use a camera exam in the Arena';
  end if;
  -- One transaction and one idempotent receipt for both daily and weekly credit.
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  result:=finalize_training_v23(payload);
  if not (result->>'trainingPaid')::boolean or payload#>>'{session,missionId}' not in
    ('daily-prescribed-session','general-training','focus-session') then return result; end if;
  if workout='cardio-endurance' then
    mission:='weekly-cardio-sessions'; goal:=2; bonus:=200;
  elsif workout in ('upper-body','lower-body','full-body') then
    mission:='weekly-strength-sessions'; goal:=3; bonus:=320;
  else return result; end if;
  reward:='mission-complete-'||mission||'-'||week_key;
  select coalesce(session_units,progress*goal),last_credit_day into units,credited from mission_progress
    where user_id=hunter and mission_id=mission and weekly_key=week_key;
  if units>=goal or credited=today then return result; end if;
  units:=least(goal,coalesce(units,0)+1);
  insert into mission_progress(user_id,mission_id,progress,session_units,weekly_key,last_credit_day,completed_at,claimed_at)
    values(hunter,mission,round(units/goal,4),units,week_key,today,case when units>=goal then now() end,case when units>=goal then now() end)
    on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
      weekly_key=excluded.weekly_key,last_credit_day=excluded.last_credit_day,completed_at=excluded.completed_at,claimed_at=excluded.claimed_at;
  result:=result||jsonb_build_object('weeklyMission',mission,'weeklyUnits',units);
  if units>=goal then
    select level,xp+bonus into lvl,points from progression_state where user_id=hunter;
    while points>=sysfit_xp_for_level(lvl) loop
      points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
    end loop;
    update progression_state set xp=points,level=lvl,coins=coins+120,
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',(result->>'missionXp')::int+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,
      'awardedCoins',(result->>'awardedCoins')::int+120);
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;

create or replace function public.advance_companion() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare boost int;
begin
  select count(*)::int into boost from forge_inventory where hunter=new.user_id and item='solar' and worn;
  if tg_table_name='session_runs' then
    if new.blocks_done=new.total_blocks and new.total_blocks>0 and new.mission_id<>'exam'
       and exists(select from training_days_69 where hunter=new.user_id and day=timezone('Asia/Manila',now())::date and run_id is null) then
      update forge_inventory set sessions=sessions+1,juvenile=case when sessions=9 then now() else juvenile end,
        wing_charge=wing_charge+boost
        where hunter=new.user_id and worn and slot='Companion' and sessions<10;
    end if;
  elsif new.passed and old.passed is not true and new.finished_at is not null then
    update forge_inventory i set
      clears=least(15,clears+1+(wing_charge+boost)/10),
      wing_charge=case when clears+1+(wing_charge+boost)/10>=15 then 0 else (wing_charge+boost)%10 end,
      awakened=coalesce(awakened,case when clears+1+(wing_charge+boost)/10>=15 then now() end),
      ascended=case when awakened is not null and c.mastery=new.mode then now() end
      from forge_catalog c where i.item=c.item and i.hunter=new.user_id and i.worn and i.slot='Companion'
      and juvenile is not null and ascended is null;
  end if;
  return new;
end $$;
-- The first cosmetic track uses the existing, server-authorized title inventory.
create function public.training_mastery_unlock() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare days int; milestone int; prefix text;
begin
  select count(*) into days from training_days_69 where hunter=new.hunter and kind=new.kind;
  milestone:=array_position(array[5,15,30,60,100,180,365],days);
  if milestone is not null then
    prefix:=(case new.kind when 'upper-body' then 'Iron' when 'lower-body' then 'Titan'
      when 'full-body' then 'Vanguard' when 'core-stability' then 'Unbroken'
      when 'cardio-endurance' then 'Storm' else 'Flow' end)||' '||to_char(milestone,'FMRN');
    update progression_state set unlocked_title_modifiers=unlocked_title_modifiers||jsonb_build_array(prefix)
      where user_id=new.hunter and not unlocked_title_modifiers ? prefix;
  end if;
  return new;
end $$;
revoke execute on function public.training_mastery_unlock() from public,anon,authenticated;
create trigger mastery_for_training after insert on public.training_days_69 for each row execute function public.training_mastery_unlock();

-- 20270123_phase70_assessment.sql
-- Hunter Assessment. Only submit angle samples. Raw frames and video are never stored.
create table public.hunter_assessments(
  hunter uuid references auth.users on delete cascade, id uuid primary key default gen_random_uuid(),
  opened timestamptz not null default now(), finished timestamptz,
  ready timestamptz not null default now(), started timestamptz, nonce uuid, cues int[], checkpoint text, samples integer,
  results int[] not null default '{}', signatures text[] not null default '{}',
  measured jsonb, scores jsonb
);
create index on public.hunter_assessments(hunter,finished desc);
create unique index on public.hunter_assessments(hunter) where finished is null;
alter table public.hunter_assessments enable row level security;
revoke all on public.hunter_assessments from public,anon,authenticated;

-- Consistency only counts distinct camera clear days. Manual training never buys a point.
create function public.hunter_discipline(player uuid) returns int language sql stable set search_path=public,pg_temp as $$
  select least(100,5*count(distinct timezone('Asia/Manila',finished_at)::date))::int
  from arena_runs where user_id=player and passed and not interrupted and finished_at is not null
    and timezone('Asia/Manila',finished_at)::date between timezone('Asia/Manila',now())::date-29 and timezone('Asia/Manila',now())::date
$$;
create function public.assessment_gate(player uuid) returns jsonb language sql stable set search_path=public,pg_temp as $$
  with target as (
    select (array['D','C','B','A','S','SS','SSS','Monarch'])[1+sysfit_rank_index(rank)] tier
    from progression_state where user_id=player
  ), goal as (
    select tier,jsonb_build_object('strength',a,'speed',b,'stamina',a,'agility',b,'endurance',a) requirements
    from target join (values ('D',10,10),('C',20,20),('B',35,30),('A',50,45),('S',65,60),
      ('SS',75,70),('SSS',85,80),('Monarch',95,90)) t(tier,a,b) using(tier)
  ), latest as (select * from hunter_assessments where hunter=player and finished is not null order by finished desc limit 1)
  select jsonb_build_object('target',tier,'requirements',requirements,'qualified',
    coalesce(finished>now()-interval '60 days' and not exists(
      select from jsonb_each_text(requirements) r where coalesce((scores->>r.key)::int,-1)<r.value::int),false))
    from goal left join latest on true
$$;
create function public.require_assessment() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare g jsonb;
begin
  if new.mode='rank' and new.finished_at is null then
    g:=assessment_gate(new.user_id);
    if new.target is distinct from g->>'target' or (g->>'qualified')::boolean is not true then
      raise exception 'Complete the Hunter Assessment and meet your next exam requirements first';
    end if;
  end if;
  return new;
end $$;
create trigger check_assessment before insert on public.arena_runs for each row execute function public.require_assessment();
revoke execute on function public.require_assessment(),public.assessment_gate(uuid),public.hunter_discipline(uuid) from public,anon,authenticated;

-- Response drill. Score one controlled full squat per randomized cue, starting upright.
create function public.cue_score(frames jsonb,cues int[]) returns int language plpgsql immutable set search_path=public,pg_temp as $$
declare cue int; evidence jsonb; finish_ms int; score int:=0;
begin
  foreach cue in array cues loop
    if not exists(select from jsonb_array_elements(frames) e where (e->>0)::int between cue-400 and cue
      and (e->>1)::int>=155 and (e->>3)::int>=150 and (e->>4)::int>=60) then continue; end if;
    select jsonb_agg(e order by (e->>0)::int) into evidence from jsonb_array_elements(frames) e
      where (e->>0)::int between cue and cue+4500;
    if evidence is null or arena_score('squat',evidence)<1 then continue; end if;
    select min((e->>0)::int) into finish_ms from jsonb_array_elements(evidence) e
      where (e->>1)::int<=110 and (e->>3)::int<=130 and (e->>4)::int>=35;
    score:=score+least(100,greatest(20,100-greatest(0,finish_ms-cue-1600)/30));
  end loop;
  return round(score/3.0);
end $$;
revoke execute on function public.cue_score(jsonb,int[]) from public,anon,authenticated;

create function public.hunter_assessment(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  moves text[]:='{push,squat,plank,squat,squat}'; durations int[]:='{45,24,60,30,60}';
  idx int; duration int; frames jsonb; value_v int; signature text; current_time_v timestamptz;
  score jsonb; history jsonb; consistency int; day_v date:=timezone('Asia/Manila',now())::date;
  reward training_days_69%rowtype; decision text:=payload->>'choice'; mastery jsonb; boon jsonb;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  perform 1 from progression_state where user_id=me for update;
  if not found or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  current_time_v:=clock_timestamp();
  select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
  select * into a from hunter_assessments where hunter=me and finished is null;
  consistency:=hunter_discipline(me);
  if cmd in ('begin','submit','retry','checkpoint') then
    if exists(select from movement_restrictions where user_id=me and cleared_at is null and reported_at>now()-interval '14 days'
      and area in ('upper-body','lower-body','core-back')) then raise exception 'Review active movement restrictions'; end if;
    if prev.finished>now()-interval '14 days' then raise exception 'Assessment on cooldown'; end if;
    if a.opened<now()-interval '45 minutes' then
      if cmd<>'begin' then raise exception 'Assessment expired. Start again.'; end if;
      delete from hunter_assessments where id=a.id;
      a.id:=null;
    end if;
    if a.id is null then
      if cmd<>'begin' then raise exception 'No open assessment'; end if;
      insert into hunter_assessments(hunter) values(me) returning * into a;
    end if;
    idx:=cardinality(a.results)+1; duration:=durations[idx];
    if cmd='begin' then
      if a.ready>current_time_v or (payload->>'stage')::int is distinct from idx then raise exception 'Reload the assessment or finish recovery'; end if;
      if a.started+make_interval(secs=>duration+20)>current_time_v then raise exception 'Stage already running. Retry after tracking interruption.'; end if;
      update hunter_assessments set started=current_time_v,nonce=gen_random_uuid(),checkpoint=null,samples=null,
        cues=case when idx=2 then array[1800+floor(random()*1800)::int,9300+floor(random()*1800)::int,16800+floor(random()*1800)::int] end
        where id=a.id returning * into a;
    else
      if a.nonce is null or payload->>'nonce' is distinct from a.nonce::text then raise exception 'This test changed. Reload.'; end if;
      -- Commit a live prefix before the end. The full recording has to contain
      -- this exact prefix. Only the fingerprint is retained during the test.
      if cmd='checkpoint' then
        frames:=payload->'frames';
        if a.checkpoint is not null or current_time_v-a.started not between make_interval(secs=>duration*.5) and make_interval(secs=>duration*.5+8)
          or jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between duration*2 and duration*7
          or (frames#>>'{0,0}')::int is distinct from 0
          or (frames#>>'{-1,0}')::int not between duration*500 and duration*500+900
          then raise exception 'Missed live camera check. Retry on a stable connection.'; end if;
        perform arena_score(moves[idx],frames);
        update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
        return '{"ok":true}'::jsonb;
      elsif cmd='retry' then
        update hunter_assessments set started=null,nonce=null,ready=current_time_v+interval '10 seconds' where id=a.id returning * into a;
      else
        frames:=payload->'frames';
        if current_time_v-a.started not between make_interval(secs=>duration) and make_interval(secs=>duration+20)
          or jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between duration*4 and duration*13
          or (frames#>>'{0,0}')::int is distinct from 0
          or (frames#>>'{-1,0}')::int not between duration*1000-550 and duration*1000
          then raise exception 'Incomplete test window. Retry with continuous tracking.'; end if;
        if a.checkpoint is null or a.checkpoint is distinct from (
          select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as t(e,n) where n<=a.samples
        ) then raise exception 'Live camera samples changed. Retry this test.'; end if;
        signature:=md5(frames::text);
        if exists(select from hunter_assessments where hunter=me and signature=any(signatures)) then raise exception 'Duplicate motion recording'; end if;
        value_v:=arena_score(moves[idx],frames);
        if idx=2 then value_v:=cue_score(frames,a.cues); end if;
        update hunter_assessments set results=array_append(results,value_v),signatures=array_append(signatures,signature),
          started=null,nonce=null,checkpoint=null,samples=null,ready=current_time_v+interval '45 seconds' where id=a.id returning * into a;
        if idx=5 then
          -- Game scores only. Preserve raw results and smooth using the last two measurements.
          score:=jsonb_build_object('strength',least(100,round(a.results[1]*100/30.0)),
            'agility',a.results[2],'endurance',least(100,round(a.results[3]*100/55.0)),
            'speed',least(100,round(a.results[4]*100/18.0)),'stamina',least(100,round(a.results[5]*100/32.0)));
          a.measured:=score;
          if prev.id is not null then
            select jsonb_object_agg(k,round((v::int+(prev.measured->>k)::int)/2.0)) into score from jsonb_each_text(a.measured) t(k,v);
          end if;
          score:=score||jsonb_build_object('discipline',consistency);
          update hunter_assessments set finished=current_time_v,measured=a.measured,scores=score where id=a.id returning * into prev;
          update progression_state set strength=(score->>'strength')::int,speed=(score->>'speed')::int,
            stamina=(score->>'stamina')::int,discipline=consistency,last_calibration_date=current_time_v,pending_calibration=false,
            stat_history=stat_history||jsonb_build_array(score||jsonb_build_object('recordedAt',current_time_v)) where user_id=me;
          a.id:=null;
        end if;
      end if;
    end if;
  elsif cmd='claim' then
    if decision is null or decision not in ('gold','buff') then raise exception 'Choose one reward'; end if;
    update training_days_69 set choice=decision,expires=now()+interval '24 hours',remaining=case when decision='buff' then 3 else 0 end
      where hunter=me and day=day_v and run_id::text=payload->>'run' and choice is null;
    if not found then raise exception 'Reward unavailable or already claimed'; end if;
    if decision='gold' then
      perform set_config('sysfit.reason','Training choice',true);
      update progression_state set coins=coins+10 where user_id=me;
    else
      update training_days_69 set remaining=0 where hunter=me and day<day_v and remaining>0;
    end if;
  elsif cmd is distinct from 'view' then raise exception 'Unknown assessment action'; end if;
  select * into reward from training_days_69 where hunter=me and day=day_v;
  select jsonb_build_object('kind',kind,'remaining',remaining,'expires',expires) into boon from training_days_69
    where hunter=me and remaining>0 and expires>now() order by day desc limit 1;
  select jsonb_object_agg(kind,n) into mastery from (select kind,count(*) n from training_days_69 where hunter=me group by kind) t;
  select jsonb_agg(r order by finished desc) into history from (select finished,results,measured,scores from hunter_assessments
    where hunter=me and finished is not null order by finished desc limit 12) r;
  return jsonb_build_object('history',coalesce(history,'[]'),'discipline',consistency,'gate',assessment_gate(me),
    'next',prev.finished+interval '14 days','serverTime',clock_timestamp(),'mastery',coalesce(mastery,'{}'),'buff',boon,
    'reward',case when reward.run_id is not null then jsonb_build_object('run',reward.run_id,'kind',reward.kind,'choice',reward.choice) end,
    'stage',case when a.id is not null and a.opened>now()-interval '45 minutes' then
      jsonb_build_object('index',1+cardinality(a.results),'ready',a.ready,'nonce',a.nonce,'cues',a.cues,'results',a.results,
        'expires',a.opened+interval '45 minutes','started',a.started) end);
end $$;
revoke execute on function public.hunter_assessment(jsonb) from public,anon;
grant execute on function public.hunter_assessment(jsonb) to authenticated;

-- 20270124_phase71_boons.sql
-- Phase 71. Consume one optional boon charge at entry. Existing fights finish with their snapshots.
create or replace function public.gate_timing(f jsonb) returns jsonb
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  tier int:=(f->>'tier')::int; wave int:=coalesce((f->>'wave')::int,2);
  spd numeric:=(f->>'speed')::int; foe numeric:=(f->>'enemySpeed')::int;
  agi numeric:=(f->>'agility')::int;
  enemy_agi int:=10+16*tier+case wave when 0 then 6 when 1 then 0 else 12 end;
  tempo numeric:=1+.36*(spd-foe)/(20+spd+foe);
  width_scale numeric:=1+.36*(agi-enemy_agi)/(20+agi+enemy_agi);
  span int; outer_zone numeric; center_zone numeric;
begin
  span:=greatest(1000,least(1850,round((1460-38*tier)*tempo)::int))
    +case when (f->>'chill')::int>0 then 500 else 0 end;
  outer_zone:=round(greatest(12,least(21,17*width_scale*case when f->>'boost'='mobility-recovery' then 1.08 else 1 end)),2);
  center_zone:=round(greatest(4.5,least(7.5,6*width_scale*case when f->>'boost'='core-stability' then 1.08 else 1 end)),2);
  return jsonb_build_object('enemyAgility',enemy_agi,'outerZone',outer_zone,'goldZone',center_zone,
    'span',span,'attackLimit',4*span,'pace',round(tempo,4));
end $$;
revoke execute on function public.gate_timing(jsonb) from public,anon,authenticated;


create or replace function public.dungeon_gate(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; energy int; turn_no int;
  familiar int; elapsed bigint; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  defense jsonb; impact int; radius int; block text; expired boolean;
  wave int; higher boolean; target int; style int; path jsonb; first_point jsonb; point jsonb;
  travel numeric; followup int; mid_combo boolean:=false; speed int;
  events text:=''; poison int; ready boolean; empowered boolean:=false; crit boolean:=false;
  assessed jsonb; boost training_days_69%rowtype; resistance numeric;
  overdue boolean:=false; upgrade boolean:=false; agility int;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if payload->>'combat' is distinct from '4' then raise exception 'Update SYSFIT to 1.0.15 or later for precision combat.'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from training_days_69 where hunter=me and day=today);
  quota:=1+trained::int;
  f:=state.fight;
  select scores into assessed from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
  -- Provisional hunters all use the same starter kit. Old personal records stay intact.
  p.speed:=coalesce((assessed->>'speed')::int,10);
  p.stamina:=coalesce((assessed->>'stamina')::int,10);
  p.strength:=coalesce((assessed->>'strength')::int,10);
  p.discipline:=hunter_discipline(me);
  agility:=coalesce((assessed->>'agility')::int,10);
  select * into boost from training_days_69 where hunter=me and remaining>0 and expires>now() order by day desc limit 1;
  wave:=coalesce((f->>'wave')::int,2);
  higher:=coalesce((f->>'higher')::boolean,false);
  -- Give pre-update hunters a full first attack timer. Keep live defense clocks.
  if f->>'status'='active' and not f ? 'attackLimit' then
    upgrade:=true;
    f:=(f-'crit'-'skillCd')||jsonb_build_object('agility',agility,
      'speed',coalesce((f->>'speed')::int,p.speed),'enemySpeed',coalesce((f->>'enemySpeed')::int,10+10*(f->>'tier')::int),
      'counter',false,'dodges',0);
    f:=f||gate_timing(f);
    if not f ? 'defense' then state.started:=clock_timestamp(); end if;
  end if;
  defense:=f->'defense';
  elapsed:=floor(extract(epoch from clock_timestamp()-state.started)*1000);
  if defense is not null then
    impact:=(defense->>'impact')::int; radius:=(defense->>'radius')::int;
    expired:=elapsed>impact+radius;
    if cmd='view' and expired then cmd:='timeout';
    elsif cmd in ('move','leave') and payload->>'nonce'=f->>'nonce' then
      raise exception 'Defend before your next move. Update SYSFIT to 1.0.15 or later.';
    end if;
  end if;
  if defense is null and f->>'status'='active' and (f->>'boss')::int>0
    and elapsed>=(f->>'attackLimit')::int and cmd in ('view','move') then
    overdue:=true;
    if cmd='view' then
      cmd:='move';
      payload:=payload||jsonb_build_object('nonce',f->>'nonce');
    end if;
    move:='attack';
  end if;
  if cmd='timeout' and (defense is null or expired is not true) then raise exception 'No expired hit'; end if;
  if cmd='start' then
    if f->>'status'='active' then raise exception 'Resume your active gate'; end if;
    tier:=(payload->>'tier')::int;
    if tier is null or tier not between 0 and least(8,sysfit_rank_index(p.rank)+1) then raise exception 'Rank required'; end if;
    select coalesce(array_agg(item),'{}') into kit from forge_inventory where hunter=me and worn;
    select item,case when ascended is not null then 4 when awakened is not null then 3 when juvenile is not null then 2 else 1 end
      into buddy,power from forge_inventory where hunter=me and worn and slot='Companion';
    if boost.hunter is not null then
      update training_days_69 set remaining=remaining-1 where hunter=me and day=boost.day returning * into boost;
    end if;
    hp:=100+least(50,p.stamina/2);
    attack:=15+least(10,p.strength/10);
    hp:=round(hp*case boost.kind when 'cardio-endurance' then 1.10 when 'full-body' then 1.04 else 1 end);
    attack:=round(attack*case boost.kind when 'upper-body' then 1.08 when 'full-body' then 1.04 else 1 end);
    resistance:=coalesce((assessed->>'endurance')::int,10)*.0015+case when boost.kind='lower-body' then .08 else 0 end;
    higher:=tier>sysfit_rank_index(p.rank);
    speed:=p.speed;
    wave:=0;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'speed',speed,'higher',higher,
      'boost',boost.kind,'resistance',resistance,'attack',attack,'agility',agility,'dodges',0,'recovery',least(10,p.discipline/10),
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'energy',0,'petCd',0,
      'poison',0,'counter',false,'revive',buddy is not distinct from 'phoenix',
      'warden',kit @> array['helm','plate','blade'],'rewarded',state.spent<quota,
      'timedOut',false)||gate_enemy(tier,wave,higher,speed);
  elsif cmd in ('advance','leave','move','defend','timeout') then
    if f is null or (cmd<>'timeout' and payload->>'nonce' is distinct from f->>'nonce') or f->>'status'<>'active'
      then raise exception 'Turn changed. Reload the fight.'; end if;
    if cmd='leave' then f:=null;
    elsif cmd='advance' then
      if wave>=2 or (f->>'boss')::int<>0 or defense is not null then raise exception 'Finish this wave first'; end if;
      wave:=wave+1; tier:=(f->>'tier')::int;
      hp:=least((f->>'maxHp')::int,(f->>'hp')::int+ceil((f->>'maxHp')::int*.15)::int);
      f:=(f-array['block','effects','grade','damage','attackType','firstHit','events','timedOut','empowered'])||
        jsonb_build_object('hp',hp,'poison',0,'shade',0,'taken',0)||gate_enemy(tier,wave,higher,(f->>'speed')::int);
    elsif cmd='move' then
      if (f->>'boss')::int=0 then raise exception 'Continue to the next wave'; end if;
      if move is null or move not in ('attack','pet','ult') then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int; energy:=(f->>'energy')::int;
      turn_no:=(f->>'turn')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      pair:=(f->>'warden')::boolean;
      if (move='pet' and (buddy is null or familiar>0))
        or (move='ult' and energy<100) then raise exception 'Ability unavailable'; end if;
      if elapsed<100 then raise exception 'Wait for the timing bar'; end if;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::int,200));
      if f ? 'path' then
        travel:=cursor_pos;
        first_point:=f#>'{path,0}';
        for point in select value from jsonb_array_elements(f->'path') loop
          if (point->>0)::numeric>(first_point->>0)::numeric and travel<=(point->>0)::numeric then
            cursor_pos:=(first_point->>1)::numeric+(travel-(first_point->>0)::numeric)*
              ((point->>1)::numeric-(first_point->>1)::numeric)/((point->>0)::numeric-(first_point->>0)::numeric);
            exit;
          end if;
          first_point:=point;
        end loop;
      end if;
      diff:=abs(cursor_pos-(f->>'target')::int);
      grade:=case when overdue then 0 when diff<=(f->>'goldZone')::numeric then 2
        when diff<=(f->>'outerZone')::numeric then 1 else 0 end;
      familiar:=greatest(0,familiar-1);
      empowered:=move='attack' and (f->>'counter')::boolean and grade=2;
      damage:=attack+case when f->'kit' ? 'blade' then 6 when f->'kit' ? 'arc' then 3 else 0 end;
      if grade=0 then
        damage:=0;
        events:=case when overdue then 'Turn expired. ' else 'Miss. ' end;
        if move='ult' then energy:=0; end if;
        if move='pet' then familiar:=3; end if;
      elsif move='ult' then
        damage:=attack*3+case when pair then 36 else 0 end;
        if pair then guard:=incoming; events:='Warden burst. '; end if;
        energy:=0;
      elsif move='pet' then
        familiar:=3;
        damage:=attack+4+power*2;
        case buddy
          when 'ember' then damage:=damage+6+3*power;
          when 'frost' then chill:=2; guard:=incoming*(55+power*10)/100;
          when 'storm' then crit:=true;
          when 'abyss' then poison:=3;
          when 'shadow' then damage:=damage+8+power*3; guard:=6;
          when 'phoenix' then hp:=least((f->>'maxHp')::int,hp+10+power*3);
          when 'leviathan' then guard:=incoming;
          when 'eternal' then energy:=energy+40+power*5;
          when 'sentinel' then guard:=12+2*power; energy:=energy+12;
          else raise exception 'Unknown companion';
        end case;
      end if;
      if empowered then events:='Power attack! '; end if;
      if crit then events:=events||'Critical! '; end if;
      if poison>0 then
        if grade>0 then damage:=damage+5+power; events:=events||'Venom. '; end if;
        poison:=poison-1;
      end if;
      damage:=round(damage*(case when empowered then 2 when grade=2 then 1 when grade=1 then .5 else 0 end)
        *(case when crit then 1.5 else 1 end));
      if shade>0 and grade>0 then
        if move='pet' and buddy='shadow' then
          shade:=0; events:=events||'Shade burned. ';
        else
          shade:=shade-damage;
          damage:=greatest(0,-shade); shade:=greatest(0,shade);
          events:=events||'Shade hit. ';
        end if;
      end if;
      boss:=greatest(0,boss-damage);
      if wave=2 and tier>=2 and boss>0 and previous_hp*2>(f->>'maxBoss')::int and boss*2<=(f->>'maxBoss')::int then
        shade:=12;
      end if;
      if grade>0 and move<>'ult' then energy:=least(100,energy+18+grade*6+(f->>'recovery')::int); end if;
      f:=(f-array['block','effects','firstHit'])||jsonb_build_object('hp',hp,'boss',boss,'chill',chill,
        'shade',shade,'timedOut',overdue,'empowered',empowered,
        'counter',false,'energy',energy,'petCd',familiar,'poison',poison,
        'grade',grade,'events',events,'damage',damage,'taken',0,'attackType',move);
      -- Frost slows the incoming blade as well as the next attack.
      incoming:=greatest(0,round(incoming*(1-coalesce((f->>'resistance')::numeric,0)))-guard);
      if boss=0 and wave<2 then
        f:=f||jsonb_build_object('turn',turn_no+1,'loot',0);
      elsif boss=0 then
        if (f->>'rewarded')::boolean and state.spent<quota then
          loot:=30; state.spent:=state.spent+1;
          perform set_config('sysfit.reason','Dungeon Gates',true);
          update progression_state set coins=coins+loot where user_id=me;
        end if;
        if f ? 'wave' then
          state.wave_bests:=state.wave_bests||jsonb_build_object(tier::text,least(turn_no-1,(state.wave_bests->>tier::text)::int));
        else
          state.records:=state.records||jsonb_build_object(tier::text,least(turn_no-1,(state.records->>tier::text)::int));
        end if;
        f:=f||jsonb_build_object('status','won','turn',turn_no+1,'loot',loot);
      elsif incoming=0 then
        -- Full shields skip the reaction prompt.
        block:='shield';
      else
        followup:=case when (f->>'double')::boolean then incoming/2 else 0 end;
        f:=f||jsonb_build_object('defense',gate_window(f,incoming-followup,false)||jsonb_build_object('followup',followup));
      end if;
    else
      if defense is null then raise exception 'No attack to defend'; end if;
      incoming:=(defense->>'hit')::int;
      diff:=abs(elapsed-impact);
      if diff<=(defense->>'perfect')::int then
        incoming:=0; block:='perfect';
      elsif diff<=radius then
        incoming:=0; block:='dodge';
      else
        block:=case when elapsed<impact then 'early' else 'miss' end;
      end if;
    end if;

    -- A reaction or a full shield consumes exactly one enemy turn.
    if block is not null then
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      turn_no:=(f->>'turn')::int+1; ready:=(f->>'revive')::boolean;
      energy:=(f->>'energy')::int;
      events:='';
      if wave=2 and incoming>0 and block in ('early','miss') and f->>'intent'='Crush' and coalesce(f#>>'{firstHit,block}','') not in ('early','miss') then
        if tier in (1,8) then
          boss:=least((f->>'maxBoss')::int,boss+10); events:='Drained. ';
        end if;
        if tier in (2,8) then energy:=greatest(0,energy-20); events:=events||'−20 energy. '; end if;
        if tier=4 then energy:=greatest(0,energy-30); events:='−30 energy. '; end if;
      end if;
      if wave=2 and tier=3 and incoming>0 and f->>'intent'='Feint'
         and coalesce(f#>>'{firstHit,block}','') not in ('early','miss') then
        energy:=greatest(0,energy-15); events:='−15 energy. ';
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+(f->>'power')::int*5; ready:=false; events:=events||'Reborn! '; end if;
      followup:=coalesce((defense->>'followup')::int,0);
      mid_combo:=followup>0 and hp>0;
      rage:=wave=2 and boss*2<=(f->>'maxBoss')::int;
      intent:=case when f->>'intent'<>'Crush' and random()<.4 then 'Crush'
        when random()<.56 then 'Feint' else 'Strike' end;
      next_hit:=(case intent when 'Crush' then 40 when 'Strike' then 21 else 15 end)+2*tier+case when rage then 6 else 0 end;
      if wave=2 and tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
      if wave=2 and tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
      if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
      next_hit:=gate_hit(next_hit,wave,higher);
      if mid_combo then
        -- The first block can prime a counter, but cannot free the hunter to attack.
        f:=f||jsonb_build_object('firstHit',jsonb_build_object('block',block,'taken',incoming),
          'defense',gate_window(f,followup,true));
        turn_no:=turn_no-1;intent:=f->>'intent';next_hit:=(f->>'hit')::int;
      else
        f:=f-'defense';
      end if;
      f:=f||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'counter',block='perfect' or (f->>'counter')::boolean,'energy',energy,'revive',ready,
        'parries',coalesce((f->>'parries')::int,0)+(block='perfect')::int,
        'dodges',coalesce((f->>'dodges')::int,0)+(block='dodge')::int,
        'block',block,'taken',incoming+case when mid_combo then 0 else coalesce((f#>>'{firstHit,taken}')::int,0) end,'loot',0,'effects',case when not mid_combo and f ? 'firstHit' then coalesce(f->>'effects','') else '' end||events,'status',case when hp=0 then 'lost' else 'active' end);
    end if;
  elsif cmd='view' then
    null;
  else raise exception 'Unknown gate command'; end if;
  if cmd in ('start','advance','move','defend','timeout') then
    f:=f||jsonb_build_object('nonce',gen_random_uuid());
    if not f ? 'defense' and (f->>'boss')::int>0 and f->>'status'='active' then
      f:=f||gate_timing(f);
      style:=case when wave=2 and random()<.5 then 2 else 1+floor(random()*3)::int end;
      target:=42+floor(random()*31)::int;
      path:=gate_path(style,target);
      f:=f||jsonb_build_object('target',target,'path',path);
    end if;
    state.started:=clock_timestamp();
  end if;
  if cmd<>'view' or reset_due or upgrade then
    update dungeon_state set stamp=state.stamp,spent=state.spent,records=state.records,wave_bests=state.wave_bests,fight=f,started=state.started where hunter=me;
  end if;
  return jsonb_build_object('provisional',assessed is null,'boost',boost.kind,'remaining',coalesce(boost.remaining,0),'speed',p.speed,'agility',agility,
    'scouting',case when f->>'status' is distinct from 'active' then (
      select jsonb_agg(jsonb_build_array(e->'maxBoss',e->'enemySpeed',e->'double',10+16*t+case w when 0 then 6 when 1 then 0 else 12 end) order by t,w)
      from generate_series(0,8) t cross join generate_series(0,2) w
      cross join lateral (select gate_enemy(t,w,t>sysfit_rank_index(p.rank),p.speed) e) info
    ) end,'combat',4,'expired',cmd='timeout' or overdue,'rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.wave_bests,'soloRecords',state.records,'fight',f,
    'elapsed',coalesce(floor(extract(epoch from clock_timestamp()-state.started)*1000),0));
end $$;
revoke execute on function public.dungeon_gate(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb) to authenticated;

do $verify$ begin
  if has_function_privilege('authenticated','public.complete_stat_calibration(jsonb)','execute')
    or not has_function_privilege('authenticated','public.hunter_assessment(jsonb)','execute')
    or not exists(select from pg_trigger where tgrelid='public.arena_runs'::regclass and tgname='check_assessment')
    or position('hunter_assessments' in pg_get_functiondef('public.dungeon_gate(jsonb)'::regprocedure))=0
  then raise exception 'Incomplete Hunter Assessment installation. Rolling back.'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.16 phases 69-71 installed' as result;
