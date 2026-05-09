-- Sysfit Step 6 - Session Runtime Tables + Finalization RPC
-- Run this after the Step 3 base schema migration.

begin;

create table if not exists public.session_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mission_id text not null,
  mission_title text not null,
  workout_type text not null check (workout_type in ('upper-body', 'lower-body', 'full-body', 'core-stability', 'cardio-endurance', 'mobility-recovery')),
  tier text not null check (tier in ('foundation', 'starter', 'builder', 'challenger', 'performance')),
  focus_archetype text,
  focus_label text,
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  pause_seconds integer not null default 0 check (pause_seconds >= 0),
  pause_count integer not null default 0 check (pause_count >= 0),
  sqs integer not null default 0 check (sqs >= 0 and sqs <= 100),
  sqs_components jsonb not null default '{}'::jsonb,
  base_xp integer not null default 0 check (base_xp >= 0),
  awarded_xp integer not null default 0 check (awarded_xp >= 0),
  completion_ratio numeric(5,4) not null default 0 check (completion_ratio >= 0 and completion_ratio <= 1),
  blocks_done integer not null default 0 check (blocks_done >= 0),
  total_blocks integer not null default 0 check (total_blocks >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.session_blocks (
  id uuid primary key default gen_random_uuid(),
  session_run_id uuid not null references public.session_runs (id) on delete cascade,
  block_index integer not null check (block_index >= 0),
  exercise_name text not null,
  phase text check (phase in ('warm-up', 'main', 'cool-down')),
  target_sets integer not null default 0 check (target_sets >= 0),
  target_reps text not null,
  completed_sets integer not null default 0 check (completed_sets >= 0),
  completed_reps integer not null default 0 check (completed_reps >= 0),
  rest_seconds integer not null default 0 check (rest_seconds >= 0),
  done boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (session_run_id, block_index)
);

create table if not exists public.session_feedback (
  id uuid primary key default gen_random_uuid(),
  session_run_id uuid not null references public.session_runs (id) on delete cascade,
  feedback_type text not null check (feedback_type in ('too-easy', 'just-right', 'too-hard')),
  created_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists set_session_runs_updated_at on public.session_runs;
create trigger set_session_runs_updated_at
  before update on public.session_runs
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_session_blocks_updated_at on public.session_blocks;
create trigger set_session_blocks_updated_at
  before update on public.session_blocks
  for each row execute procedure public.set_updated_at();

create index if not exists idx_session_runs_user_id on public.session_runs (user_id);
create index if not exists idx_session_runs_created_at on public.session_runs (created_at desc);
create index if not exists idx_session_blocks_session_run_id on public.session_blocks (session_run_id);
create index if not exists idx_session_feedback_session_run_id on public.session_feedback (session_run_id);

alter table public.session_runs enable row level security;
alter table public.session_blocks enable row level security;
alter table public.session_feedback enable row level security;

drop policy if exists "session_runs_all_own" on public.session_runs;
create policy "session_runs_all_own" on public.session_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "session_blocks_all_own" on public.session_blocks;
create policy "session_blocks_all_own" on public.session_blocks
  for all using (
    exists (
      select 1
      from public.session_runs run
      where run.id = session_blocks.session_run_id
        and run.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.session_runs run
      where run.id = session_blocks.session_run_id
        and run.user_id = auth.uid()
    )
  );

drop policy if exists "session_feedback_all_own" on public.session_feedback;
create policy "session_feedback_all_own" on public.session_feedback
  for all using (
    exists (
      select 1
      from public.session_runs run
      where run.id = session_feedback.session_run_id
        and run.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.session_runs run
      where run.id = session_feedback.session_run_id
        and run.user_id = auth.uid()
    )
  );

create or replace function public.finalize_session_run(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_prev_level integer;
  v_new_level integer;
  v_session_run_id uuid;
  v_session jsonb := coalesce(payload -> 'session', '{}'::jsonb);
  v_progression jsonb := coalesce(payload -> 'progression', '{}'::jsonb);
  v_fatigue jsonb := coalesce(payload -> 'fatigue', '{}'::jsonb);
  v_adaptation jsonb := coalesce(payload -> 'adaptation', '{}'::jsonb);
  v_blocks jsonb := coalesce(payload -> 'blocks', '[]'::jsonb);
  v_feedback jsonb := coalesce(payload -> 'feedback', '[]'::jsonb);
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select level
  into v_prev_level
  from public.progression_state
  where user_id = v_user_id
  for update;

  if v_prev_level is null then
    raise exception 'Progression state not found for user %', v_user_id;
  end if;

  update public.progression_state
  set
    rank = coalesce(v_progression ->> 'rank', rank),
    level = coalesce((v_progression ->> 'level')::integer, level),
    xp = coalesce((v_progression ->> 'xp')::integer, xp),
    strength = coalesce((v_progression #>> '{stats,strength}')::integer, strength),
    speed = coalesce((v_progression #>> '{stats,speed}')::integer, speed),
    stamina = coalesce((v_progression #>> '{stats,stamina}')::integer, stamina),
    discipline = coalesce((v_progression #>> '{stats,discipline}')::integer, discipline),
    streak_days = coalesce((v_progression ->> 'streakDays')::integer, streak_days),
    last_session_date = coalesce(nullif(v_progression ->> 'lastSessionDate', '')::timestamptz, last_session_date),
    total_sessions_completed = coalesce((v_progression ->> 'totalSessionsCompleted')::integer, total_sessions_completed),
    sessions_by_type = coalesce(v_progression -> 'sessionsByType', sessions_by_type),
    high_sqs_session_count = coalesce((v_progression ->> 'highSqsSessionCount')::integer, high_sqs_session_count),
    just_right_streak = coalesce((v_progression ->> 'justRightStreak')::integer, just_right_streak),
    night_session_count = coalesce((v_progression ->> 'nightSessionCount')::integer, night_session_count),
    recent_session_sqs = coalesce(v_progression -> 'recentSessionSqs', recent_session_sqs),
    last_calibration_date = coalesce(nullif(v_progression ->> 'lastCalibrationDate', '')::timestamptz, last_calibration_date),
    unlocked_title_modifiers = coalesce(v_progression -> 'unlockedTitleModifiers', unlocked_title_modifiers),
    equipped_title_modifier = coalesce(v_progression ->> 'equippedTitleModifier', equipped_title_modifier),
    recent_heart_rate = coalesce(v_progression -> 'recentHeartRate', recent_heart_rate),
    session_locations = coalesce(v_progression -> 'sessionLocations', session_locations),
    stat_history = coalesce(v_progression -> 'statHistory', stat_history),
    sqs_history = coalesce(v_progression -> 'sqsHistory', sqs_history),
    coins = coalesce((v_progression ->> 'coins')::integer, coins),
    claimed_reward_ids = coalesce(v_progression -> 'claimedRewardIds', claimed_reward_ids)
  where user_id = v_user_id;

  v_new_level := coalesce((v_progression ->> 'level')::integer, v_prev_level);

  update public.fatigue_state
  set
    fatigue_value = coalesce((v_fatigue ->> 'value')::integer, fatigue_value),
    fatigue_state = case
      when coalesce((v_fatigue ->> 'value')::integer, fatigue_value) <= 25 then 'fresh'
      when coalesce((v_fatigue ->> 'value')::integer, fatigue_value) <= 50 then 'active'
      when coalesce((v_fatigue ->> 'value')::integer, fatigue_value) <= 75 then 'strained'
      else 'overloaded'
    end,
    recovery_speed = case
      when coalesce((v_fatigue ->> 'value')::integer, fatigue_value) <= 25 then 'fast'
      when coalesce((v_fatigue ->> 'value')::integer, fatigue_value) <= 50 then 'normal'
      else 'slow'
    end,
    last_session_at = coalesce(nullif(v_fatigue ->> 'lastSessionAt', '')::timestamptz, last_session_at)
  where user_id = v_user_id;

  update public.adaptation_profile
  set
    recent_too_easy_count = coalesce((v_adaptation ->> 'recentTooEasyCount')::integer, recent_too_easy_count),
    recent_too_hard_count = coalesce((v_adaptation ->> 'recentTooHardCount')::integer, recent_too_hard_count),
    recent_just_right_count = coalesce((v_adaptation ->> 'recentJustRightCount')::integer, recent_just_right_count),
    recent_completion_ratios = coalesce(v_adaptation -> 'recentCompletionRatios', recent_completion_ratios),
    last_prescribed_workout_types = coalesce(v_adaptation -> 'lastPrescribedWorkoutTypes', last_prescribed_workout_types),
    next_session_tuning = coalesce(v_adaptation -> 'nextSessionTuning', next_session_tuning)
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
    coalesce(v_session ->> 'workoutType', 'full-body'),
    coalesce(v_session ->> 'tier', 'foundation'),
    nullif(v_session ->> 'focusArchetype', ''),
    nullif(v_session ->> 'focusLabel', ''),
    coalesce((v_session ->> 'elapsedSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseCount')::integer, 0),
    coalesce((v_session ->> 'sqs')::integer, 0),
    coalesce(v_session -> 'sqsComponents', '{}'::jsonb),
    coalesce((v_session ->> 'baseXp')::integer, 0),
    coalesce((v_session ->> 'awardedXp')::integer, 0),
    coalesce((v_session ->> 'completionRatio')::numeric, 0),
    coalesce((v_session ->> 'blocksDone')::integer, 0),
    coalesce((v_session ->> 'totalBlocks')::integer, 0)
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
    'awardedXp', coalesce((v_session ->> 'awardedXp')::integer, 0),
    'completionRatio', coalesce((v_session ->> 'completionRatio')::numeric, 0)
  );
end;
$$;

grant execute on function public.finalize_session_run(jsonb) to authenticated;

commit;
