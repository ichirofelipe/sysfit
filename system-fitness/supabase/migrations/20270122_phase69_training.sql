-- Phase 69. Training earns rewards, never permanent attributes.
begin;
set local lock_timeout='5s';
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
notify pgrst,'reload schema';
commit;
