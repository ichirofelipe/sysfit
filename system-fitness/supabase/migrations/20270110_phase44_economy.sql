-- Gold retains the existing coins balance. All new currencies are server-owned.
begin;
alter table public.progression_state
  add column hunter_tokens integer not null default 0 check(hunter_tokens>=0),
  add column iron_fragments integer not null default 0 check(iron_fragments>=0);

create table public.wallet_events (
  id bigint generated always as identity primary key,
  hunter uuid not null references public.profiles(id) on delete cascade,
  recorded_at timestamptz not null default clock_timestamp(),
  reason text not null, gold integer not null, tokens integer not null, iron integer not null,
  balance integer not null, token_balance integer not null, iron_balance integer not null
);
create index wallet_history on public.wallet_events(hunter,id desc);
alter table public.wallet_events enable row level security;
revoke all on public.wallet_events from public,anon,authenticated;

-- Opening balances carry over. No retroactive rewards for pre-upgrade clears.
insert into public.wallet_events(hunter,reason,gold,tokens,iron,balance,token_balance,iron_balance)
  select user_id,'Opening balance',coins,0,0,coins,0,0 from public.progression_state where coins<>0;

create function public.log_wallet_change() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare note text:=nullif(current_setting('sysfit.reason',true),''); amount int:=new.coins-old.coins;
begin
  perform set_config('sysfit.reason','',true);
  if amount=0 and new.hunter_tokens=old.hunter_tokens and new.iron_fragments=old.iron_fragments then return new; end if;
  if note is null then
    note:=case when amount<0 then 'Store purchase'
      when amount=120 then 'Weekly mission'
      when amount=40 and new.claimed_reward_ids ? 'first-prescribed-session' and
        not old.claimed_reward_ids ? 'first-prescribed-session' then 'First mission'
      when amount=40 then 'Daily mission' else 'Gold balance update' end;
  end if;
  insert into wallet_events(hunter,reason,gold,tokens,iron,balance,token_balance,iron_balance)
    values(new.user_id,note,amount,new.hunter_tokens-old.hunter_tokens,new.iron_fragments-old.iron_fragments,
      new.coins,new.hunter_tokens,new.iron_fragments);
  return new;
end $$;
revoke execute on function public.log_wallet_change() from public,anon,authenticated;
create trigger record_wallet_change after update of coins,hunter_tokens,iron_fragments on public.progression_state
  for each row execute function public.log_wallet_change();

-- Replace the award constants at the original write sites, preserving receipt replay,
-- daily/weekly overlap rules, fatigue calculations and all live camera checks.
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
  v_main_ratio numeric;
  v_fraction jsonb;
  v_credit numeric;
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
  v_secondary text := v_session->>'secondaryStat';
  v_gain jsonb;
  v_stat text;
  v_amount integer;
  v_completed boolean;
  v_coins integer := 0;
  v_bonus integer := 0;
  v_reward text;
  v_units numeric;
  v_goal integer;
  v_progress numeric;
  v_reward_stat text;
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
  select coalesce(sum((b->>'completedSets')::int) filter(where (b->>'done')::boolean),0),
    count(*) filter(where (b->>'done')::boolean)::numeric/greatest(1,count(*))
    into v_main_sets,v_main_ratio from jsonb_array_elements(v_blocks) b where b->>'phase'='main';
  select sum((b->>'loadPoints')::int) into v_load from jsonb_array_elements(v_blocks) b;
  v_completion_ratio := v_blocks_done::numeric / v_total_blocks;
  v_base_xp := greatest(0, least(v_sets * 28, (v_session->>'baseXp')::int));
  v_new_level := v_prev.level;

  v_completed := v_blocks_done = v_total_blocks;
  if v_mission = 'exam' or v_session->>'examTarget' is not null then
    raise exception 'Use a camera exam in the Arena';
  elsif v_mission = 'first-prescribed-session' and v_blocks_done = v_total_blocks then
    v_reward := 'first-prescribed-session';
    v_coins := 40;
  elsif v_blocks_done > 0 and v_mission in ('daily-prescribed-session','weekly-strength-sessions','weekly-cardio-sessions') then
    v_goal := case v_mission when 'weekly-strength-sessions' then 3 when 'weekly-cardio-sessions' then 2 else 1 end;
    v_period := to_char(case when v_daily then v_today else date_trunc('week',v_today::timestamp)::date end, 'YYYY-MM-DD');
    select coalesce(session_units, progress * v_goal),last_credit_day into v_units,v_credited from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    -- Repeating the same easy blocks must never stand in for a complete workout.
    v_units := case
      when v_daily then greatest(coalesce(v_units,0),v_completion_ratio)
      when v_completed and v_credited is distinct from v_today then least(v_goal,coalesce(v_units,0)+1)
      else coalesce(v_units,0)
    end;
    v_progress := case when v_units >= v_goal - 0.0000001 then 1 else least(0.9999, round(v_units/v_goal,4)) end;
    if v_progress = 1 then
      v_reward := 'mission-complete-' || v_mission || '-' || v_period;
      v_coins := case when v_daily then 40 else 120 end;
      v_bonus := case v_goal when 1 then 80 when 2 then 200 else 320 end;
      v_reward_stat := case when v_workout_type = 'cardio-endurance' then 'stamina'
        when v_workout_type in ('core-stability','mobility-recovery') then 'discipline' else 'strength' end;
    end if;
    insert into mission_progress(user_id,mission_id,progress,session_units,daily_key,weekly_key,last_credit_day,completed_at,claimed_at)
      values(v_user_id,v_mission,v_progress,v_units,case when v_daily then v_period end,
        case when not v_daily then v_period end,case when v_completed then v_today else v_credited end,case when v_progress=1 then now() end,case when v_progress=1 then now() end)
      on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
        daily_key=excluded.daily_key, weekly_key=excluded.weekly_key,last_credit_day=excluded.last_credit_day,
        completed_at=excluded.completed_at,claimed_at=excluded.claimed_at
      where mission_progress.progress < 1 or coalesce(mission_progress.daily_key,mission_progress.weekly_key) is distinct from v_period;
  end if;
  if v_prev.claimed_reward_ids ? v_reward then
    v_reward := null;
    v_coins := 0;
    v_bonus := 0;
    v_reward_stat := null;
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

  -- Only completed main blocks build stats. Weight those blocks by work sets.
  -- Accumulate fractional stat credit across runs under the player's existing lock.
  select coalesce((select fractions from training_credit where hunter=v_user_id),'{}') into v_fraction;
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_credit := case when v_stat = v_primary then v_main_sets * 0.25
      when v_stat = v_secondary and v_main_ratio >= 0.6 then v_main_sets * 0.1 else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_credit := greatest(v_credit, v_main_sets * 0.075);
    end if;
    v_credit:=v_credit+coalesce((v_fraction->>v_stat)::numeric,0);
    v_amount:=floor(v_credit);
    v_fraction:=jsonb_set(v_fraction,array[v_stat],to_jsonb(v_credit-v_amount));
    if v_stat = v_reward_stat then
      v_amount := v_amount + case v_goal when 1 then 2 when 2 then 4 else 5 end;
    end if;
    if sysfit_rank_index(v_prev.rank) < 6 then
      v_amount := least(v_amount, greatest(0, 100 - (to_jsonb(v_prev)->>v_stat)::int));
    end if;
    v_gain := v_gain || jsonb_build_object(v_stat, v_amount);
  end loop;

  if v_main_sets>0 then
    insert into training_credit values(v_user_id,v_fraction)
      on conflict(hunter) do update set fractions=excluded.fractions;
  end if;
  if v_main_sets>0 or (v_base_xp>0 and v_blocks_done>0) then
    update progression_state set
      level=v_new_level, xp=v_new_xp, coins=coins+v_coins,
      claimed_reward_ids=case when v_reward is null then claimed_reward_ids else claimed_reward_ids || jsonb_build_array(v_reward) end,
      strength=strength+(v_gain->>'strength')::int, speed=speed+(v_gain->>'speed')::int,
      stamina=stamina+(v_gain->>'stamina')::int, discipline=discipline+(v_gain->>'discipline')::int,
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
    update progression_state set stat_history=stat_history || jsonb_build_array(jsonb_build_object(
      'strength',v_new.strength,'speed',v_new.speed,'stamina',v_new.stamina,'discipline',v_new.discipline,'recordedAt',now()))
      where user_id=v_user_id;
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
    'awardedCoins',v_coins,'missionXp',v_bonus,'skillXp',v_skill_xp,'statDeltas',v_gain,
    'mainSets',v_main_sets,'baseXp',v_base_xp,'statProgress',v_fraction,'missionProgress',v_progress,'loadPoints',v_load,
    'weeklyRepeat',coalesce(not v_daily and v_completed and v_credited=v_today,false),'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
create or replace function public.finalize_session_v27(payload jsonb) returns jsonb language plpgsql security definer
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
  strength_bonus int;
  stamina_bonus int;
begin
  if payload#>>'{session,missionId}'='exam' or payload#>>'{session,examTarget}' is not null then
    raise exception 'Use a camera exam in the Arena';
  end if;
  -- One transaction and one idempotent receipt for both daily and weekly credit.
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  result:=finalize_training_v23(payload);
  if payload#>>'{session,missionId}' is distinct from 'daily-prescribed-session'
    or (result->>'awardedCoins')::int<>40 then return result; end if;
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
    select level,xp+bonus,
      case when goal<>3 then 0 when sysfit_rank_index(rank)<6 then least(5,greatest(0,100-strength)) else 5 end,
      case when goal<>2 then 0 when sysfit_rank_index(rank)<6 then least(4,greatest(0,100-stamina)) else 4 end
      into lvl,points,strength_bonus,stamina_bonus from progression_state where user_id=hunter;
    while points>=sysfit_xp_for_level(lvl) loop
      points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
    end loop;
    update progression_state set xp=points,level=lvl,coins=coins+120,
      strength=strength+strength_bonus,stamina=stamina+stamina_bonus,
      stat_history=jsonb_set(stat_history,'{-1}',(stat_history->-1)||jsonb_build_object(
        'strength',strength+strength_bonus,'stamina',stamina+stamina_bonus)),
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',80+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,'awardedCoins',160,
      'statDeltas',(result->'statDeltas')||jsonb_build_object(
        'strength',(result#>>'{statDeltas,strength}')::int+strength_bonus,
        'stamina',(result#>>'{statDeltas,stamina}')::int+stamina_bonus));
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;
create or replace function public.submit_stage_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text; bonus int;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null and not run.overtime then raise exception 'Attempt ended'; end if;
  if run.overtime and idx>cardinality(run.goals) then
    bonus:=(idx-10)/3+1;
    run.movements:=run.movements||array['squat','push','plank'];
    run.goals:=run.goals||array[least(35,12+2*bonus),least(30,6+bonus),least(75,25+5*bonus)];
  end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if run.overtime then
    run.overtime:=cleared;
  elsif not cleared or idx=cardinality(run.goals) then
    run.overtime:=run.mode='survival' and cleared;
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      perform set_config('sysfit.reason','Promotion to '||run.target,true);
      update progression_state set rank=run.target,hunter_tokens=hunter_tokens+5,coins=coins+(array[250,350,500,650,800,1000,1200,1500])[sysfit_rank_index(run.target)] where user_id=hunter;
    elsif cleared then
      perform set_config('sysfit.reason',initcap(run.mode)||' clear',true);
      update progression_state set hunter_tokens=hunter_tokens+case when run.mode='weekly' then 3 else 1 end,
        iron_fragments=iron_fragments+case when run.mode='raid' then 2 else 0 end,
        coins=coins+case run.mode when 'daily' then 25 when 'raid' then 40 when 'survival' then 50 else 150 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set goals=run.goals,movements=run.movements,overtime=run.overtime,
    results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;
revoke execute on function public.finalize_training_v23(jsonb),public.finalize_session_v27(jsonb),
  public.submit_stage_v27(jsonb) from public,anon,authenticated;
commit;
