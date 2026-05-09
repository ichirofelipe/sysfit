-- Sysfit Phase 17 - Authoritative gameplay state
-- Adds cloud-backed calibration gating and RPCs for rank promotion,
-- stat calibration, session finalization, and mission reward claiming.

begin;

alter table public.progression_state
  add column if not exists pending_calibration boolean not null default false;

create or replace function public.sysfit_rank_index(rank_key text)
returns integer
language sql
immutable
as $$
  select case rank_key
    when 'E' then 0
    when 'D' then 1
    when 'C' then 2
    when 'B' then 3
    when 'A' then 4
    when 'S' then 5
    when 'SS' then 6
    when 'SSS' then 7
    when 'Monarch' then 8
    else -1
  end;
$$;

create or replace function public.sysfit_xp_for_level(level_value integer)
returns integer
language sql
immutable
as $$
  select greatest(1, floor(100 * power(1.15, greatest(1, level_value) - 1))::integer);
$$;

create or replace function public.promote_rank(target_rank text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_current_rank text;
  v_current_index integer;
  v_target_index integer;
  v_reward_id text;
  v_reward_granted boolean := false;
  v_coins integer;
  v_claimed jsonb;
  v_pending_calibration boolean;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_target_index := public.sysfit_rank_index(target_rank);
  if v_target_index < 1 or v_target_index > 8 then
    raise exception 'Invalid rank target: %', target_rank;
  end if;

  select rank, coins, claimed_reward_ids
  into v_current_rank, v_coins, v_claimed
  from public.progression_state
  where user_id = v_user_id
  for update;

  if v_current_rank is null then
    raise exception 'Progression state not found for user %', v_user_id;
  end if;

  v_current_index := public.sysfit_rank_index(v_current_rank);

  if v_current_index = v_target_index then
    update public.progression_state
    set pending_calibration = true
    where user_id = v_user_id;

    return jsonb_build_object(
      'rank', target_rank,
      'pendingCalibration', true,
      'rewardGranted', false
    );
  end if;

  if v_current_index > v_target_index then
    select pending_calibration
    into v_pending_calibration
    from public.progression_state
    where user_id = v_user_id;

    return jsonb_build_object(
      'rank', v_current_rank,
      'pendingCalibration', coalesce(v_pending_calibration, false),
      'rewardGranted', false
    );
  end if;

  if v_target_index <> v_current_index + 1 then
    raise exception 'Cannot promote from rank % to %', v_current_rank, target_rank;
  end if;

  v_reward_id := 'rank-exam-' || target_rank;
  v_claimed := coalesce(v_claimed, '[]'::jsonb);

  if not (v_claimed ? v_reward_id) then
    v_reward_granted := true;
    v_coins := greatest(0, v_coins + 75);
    v_claimed := v_claimed || jsonb_build_array(v_reward_id);
  end if;

  update public.progression_state
  set
    rank = target_rank,
    coins = v_coins,
    claimed_reward_ids = v_claimed,
    pending_calibration = true
  where user_id = v_user_id;

  return jsonb_build_object(
    'rank', target_rank,
    'pendingCalibration', true,
    'rewardGranted', v_reward_granted,
    'coins', v_coins
  );
end;
$$;

create or replace function public.complete_stat_calibration(stat_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_strength integer := greatest(0, coalesce((stat_payload ->> 'strength')::integer, 0));
  v_speed integer := greatest(0, coalesce((stat_payload ->> 'speed')::integer, 0));
  v_stamina integer := greatest(0, coalesce((stat_payload ->> 'stamina')::integer, 0));
  v_discipline integer := greatest(0, coalesce((stat_payload ->> 'discipline')::integer, 0));
  v_result record;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  update public.progression_state
  set
    strength = greatest(strength, v_strength),
    speed = greatest(speed, v_speed),
    stamina = greatest(stamina, v_stamina),
    discipline = greatest(discipline, v_discipline),
    last_calibration_date = timezone('utc', now()),
    pending_calibration = false
  where user_id = v_user_id
  returning strength, speed, stamina, discipline, last_calibration_date, pending_calibration
  into v_result;

  if v_result is null then
    raise exception 'Progression state not found for user %', v_user_id;
  end if;

  return jsonb_build_object(
    'strength', v_result.strength,
    'speed', v_result.speed,
    'stamina', v_result.stamina,
    'discipline', v_result.discipline,
    'lastCalibrationDate', v_result.last_calibration_date,
    'pendingCalibration', v_result.pending_calibration
  );
end;
$$;

create or replace function public.update_mission_progress(requested_mission_id text, requested_progress numeric)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mission_type text;
  v_coin_reward integer;
  v_daily_key text := to_char((timezone('Asia/Manila', now()))::date, 'YYYY-MM-DD');
  v_weekly_key text := to_char(date_trunc('week', timezone('Asia/Manila', now()))::date, 'YYYY-MM-DD');
  v_current_progress numeric := 0;
  v_next_progress numeric := greatest(0, least(1, requested_progress));
  v_reward_id text;
  v_claimed jsonb;
  v_coins integer;
  v_reward_granted boolean := false;
  v_claimed_at timestamptz := null;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  case requested_mission_id
    when 'daily-prescribed-session' then
      v_mission_type := 'daily';
      v_coin_reward := 25;
    when 'weekly-strength-sessions' then
      v_mission_type := 'weekly';
      v_coin_reward := 60;
    when 'weekly-cardio-sessions' then
      v_mission_type := 'weekly';
      v_coin_reward := 60;
    else
      raise exception 'Mission not found: %', requested_mission_id;
  end case;

  select progress
  into v_current_progress
  from public.mission_progress
  where user_id = v_user_id
    and mission_id = requested_mission_id
    and (
      (v_mission_type = 'daily' and daily_key = v_daily_key)
      or (v_mission_type = 'weekly' and weekly_key = v_weekly_key)
    )
  for update;

  v_current_progress := coalesce(v_current_progress, 0);
  v_next_progress := greatest(v_current_progress, v_next_progress);

  if v_current_progress < 1 and v_next_progress >= 1 then
    v_reward_id := 'mission-complete-' || requested_mission_id || '-' || case
      when v_mission_type = 'daily' then v_daily_key
      else v_weekly_key
    end;

    select coins, claimed_reward_ids
    into v_coins, v_claimed
    from public.progression_state
    where user_id = v_user_id
    for update;

    v_claimed := coalesce(v_claimed, '[]'::jsonb);
    if not (v_claimed ? v_reward_id) then
      v_reward_granted := true;
      v_claimed_at := timezone('utc', now());
      update public.progression_state
      set
        coins = greatest(0, v_coins + v_coin_reward),
        claimed_reward_ids = v_claimed || jsonb_build_array(v_reward_id)
      where user_id = v_user_id;
    else
      v_claimed_at := timezone('utc', now());
    end if;
  end if;

  insert into public.mission_progress (
    user_id,
    mission_id,
    progress,
    daily_key,
    weekly_key,
    completed_at,
    claimed_at
  )
  values (
    v_user_id,
    requested_mission_id,
    v_next_progress,
    case when v_mission_type = 'daily' then v_daily_key else null end,
    case when v_mission_type = 'weekly' then v_weekly_key else null end,
    case when v_next_progress >= 1 then timezone('utc', now()) else null end,
    case when v_next_progress >= 1 then v_claimed_at else null end
  )
  on conflict (user_id, mission_id) do update
  set
    progress = excluded.progress,
    daily_key = excluded.daily_key,
    weekly_key = excluded.weekly_key,
    completed_at = excluded.completed_at,
    claimed_at = coalesce(excluded.claimed_at, public.mission_progress.claimed_at);

  return jsonb_build_object(
    'missionId', requested_mission_id,
    'progress', v_next_progress,
    'dailyKey', v_daily_key,
    'weeklyKey', v_weekly_key,
    'rewardGranted', v_reward_granted,
    'claimedAt', v_claimed_at
  );
end;
$$;

create or replace function public.finalize_session_run(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session jsonb := coalesce(payload -> 'session', '{}'::jsonb);
  v_blocks jsonb := coalesce(payload -> 'blocks', '[]'::jsonb);
  v_feedback jsonb := coalesce(payload -> 'feedback', '[]'::jsonb);
  v_session_run_id uuid;
  v_prev_level integer;
  v_new_level integer;
  v_prev_xp integer;
  v_new_xp integer;
  v_base_xp integer := greatest(0, least(1000, coalesce((v_session ->> 'baseXp')::integer, 0)));
  v_total_blocks integer := greatest(1, coalesce((v_session ->> 'totalBlocks')::integer, 1));
  v_blocks_done integer := greatest(0, coalesce((v_session ->> 'blocksDone')::integer, 0));
  v_completion_ratio numeric;
  v_awarded_xp integer;
  v_workout_type text := coalesce(v_session ->> 'workoutType', 'full-body');
  v_sqs integer := greatest(0, least(100, coalesce((v_session ->> 'sqs')::integer, 0)));
  v_stat_gain integer;
  v_today date := (timezone('Asia/Manila', now()))::date;
  v_last_session_date date;
  v_streak_days integer;
  v_fatigue_value integer;
  v_next_fatigue integer;
  v_too_easy integer := 0;
  v_too_hard integer := 0;
  v_just_right integer := 0;
  v_feedback_value text;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_blocks_done := least(v_blocks_done, v_total_blocks);
  v_completion_ratio := greatest(0, least(1, v_blocks_done::numeric / v_total_blocks::numeric));
  v_awarded_xp := round(v_base_xp * v_completion_ratio)::integer;

  select level, xp, streak_days, (last_session_date at time zone 'Asia/Manila')::date
  into v_prev_level, v_prev_xp, v_streak_days, v_last_session_date
  from public.progression_state
  where user_id = v_user_id
  for update;

  if v_prev_level is null then
    raise exception 'Progression state not found for user %', v_user_id;
  end if;

  v_new_level := v_prev_level;
  v_new_xp := greatest(0, v_prev_xp + v_awarded_xp);

  while v_new_xp >= public.sysfit_xp_for_level(v_new_level) loop
    v_new_xp := v_new_xp - public.sysfit_xp_for_level(v_new_level);
    v_new_level := v_new_level + 1;
  end loop;

  if v_blocks_done > 0 then
    if v_last_session_date = v_today then
      v_streak_days := v_streak_days;
    elsif v_last_session_date = v_today - 1 then
      v_streak_days := v_streak_days + 1;
    else
      v_streak_days := 1;
    end if;
  end if;

  v_stat_gain := greatest(1, round(v_blocks_done * 0.8 + v_completion_ratio * 2)::integer);

  update public.progression_state
  set
    level = v_new_level,
    xp = v_new_xp,
    strength = case
      when v_workout_type in ('upper-body', 'lower-body', 'full-body') then least(100, strength + v_stat_gain)
      else strength
    end,
    speed = case
      when v_workout_type in ('lower-body', 'cardio-endurance') then least(100, speed + greatest(1, ceil(v_stat_gain / 2.0)::integer))
      else speed
    end,
    stamina = case
      when v_workout_type in ('cardio-endurance', 'full-body') then least(100, stamina + v_stat_gain)
      else stamina
    end,
    discipline = least(100, discipline + case
      when v_workout_type in ('mobility-recovery', 'core-stability') then v_stat_gain
      when v_blocks_done > 0 then 1
      else 0
    end),
    streak_days = v_streak_days,
    last_session_date = case when v_blocks_done > 0 then timezone('utc', now()) else last_session_date end,
    total_sessions_completed = total_sessions_completed + case when v_blocks_done > 0 then 1 else 0 end,
    high_sqs_session_count = high_sqs_session_count + case when v_blocks_done > 0 and v_sqs >= 85 then 1 else 0 end,
    just_right_streak = case
      when v_blocks_done > 0
        and jsonb_array_length(v_feedback) > 0
        and (
          select count(*)
          from jsonb_array_elements_text(v_feedback) feedback_value
          where feedback_value = 'just-right'
        )::numeric / greatest(1, jsonb_array_length(v_feedback)) >= 0.6
      then just_right_streak + 1
      when v_blocks_done > 0 and jsonb_array_length(v_feedback) > 0 then 0
      else just_right_streak
    end,
    recent_session_sqs = case when v_blocks_done > 0 then recent_session_sqs || jsonb_build_array(v_sqs) else recent_session_sqs end,
    sessions_by_type = case
      when v_blocks_done > 0 then jsonb_set(
        sessions_by_type,
        array[v_workout_type],
        to_jsonb(coalesce((sessions_by_type ->> v_workout_type)::integer, 0) + 1),
        true
      )
      else sessions_by_type
    end,
    stat_history = case
      when v_blocks_done > 0 then stat_history || jsonb_build_array(jsonb_build_object(
        'strength', strength,
        'speed', speed,
        'stamina', stamina,
        'discipline', discipline,
        'recordedAt', timezone('utc', now())
      ))
      else stat_history
    end,
    sqs_history = case
      when v_blocks_done > 0 then sqs_history || jsonb_build_array(jsonb_build_object(
        'sqs', v_sqs,
        'recordedAt', timezone('utc', now())
      ))
      else sqs_history
    end,
    night_session_count = night_session_count + case
      when v_blocks_done > 0
        and extract(hour from timezone('Asia/Manila', now())) in (22, 23, 0, 1, 2, 3, 4)
      then 1
      else 0
    end
  where user_id = v_user_id;

  select fatigue_value
  into v_fatigue_value
  from public.fatigue_state
  where user_id = v_user_id
  for update;

  v_next_fatigue := least(100, coalesce(v_fatigue_value, 10) + greatest(0, v_blocks_done * 6));

  update public.fatigue_state
  set
    fatigue_value = v_next_fatigue,
    fatigue_state = case
      when v_next_fatigue <= 25 then 'fresh'
      when v_next_fatigue <= 50 then 'active'
      when v_next_fatigue <= 75 then 'strained'
      else 'overloaded'
    end,
    recovery_speed = case
      when v_next_fatigue <= 25 then 'fast'
      when v_next_fatigue <= 50 then 'normal'
      else 'slow'
    end,
    last_session_at = case when v_blocks_done > 0 then timezone('utc', now()) else last_session_at end
  where user_id = v_user_id;

  for v_feedback_value in select value from jsonb_array_elements_text(v_feedback) loop
    if v_feedback_value = 'too-easy' then
      v_too_easy := v_too_easy + 1;
    elsif v_feedback_value = 'too-hard' then
      v_too_hard := v_too_hard + 1;
    elsif v_feedback_value = 'just-right' then
      v_just_right := v_just_right + 1;
    end if;
  end loop;

  update public.adaptation_profile
  set
    recent_too_easy_count = recent_too_easy_count + v_too_easy,
    recent_too_hard_count = recent_too_hard_count + v_too_hard,
    recent_just_right_count = recent_just_right_count + v_just_right,
    recent_completion_ratios = recent_completion_ratios || jsonb_build_array(v_completion_ratio),
    last_prescribed_workout_types = last_prescribed_workout_types || jsonb_build_array(v_workout_type)
  where user_id = v_user_id;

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

  return jsonb_build_object(
    'sessionRunId', v_session_run_id,
    'prevLevel', v_prev_level,
    'newLevel', v_new_level,
    'leveledUp', v_new_level > v_prev_level,
    'awardedXp', v_awarded_xp,
    'completionRatio', v_completion_ratio
  );
end;
$$;

grant execute on function public.promote_rank(text) to authenticated;
grant execute on function public.complete_stat_calibration(jsonb) to authenticated;
grant execute on function public.update_mission_progress(text, numeric) to authenticated;
grant execute on function public.finalize_session_run(jsonb) to authenticated;

commit;
