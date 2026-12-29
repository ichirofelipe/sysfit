-- Phase 22. Single-transaction onboarding, loadouts, session rewards and exam results.
begin;

-- Only gameplay RPCs can change currency, ownership, rank and session receipts.
revoke update on public.progression_state from authenticated, anon, public;
grant update (strength, speed, stamina, discipline, pending_calibration, last_calibration_date,
  has_seen_focus_unlock_notification, unlocked_title_modifiers,
  equipped_title_modifier) on public.progression_state to authenticated;
revoke insert, update, delete on public.equipment_ownership, public.equipment_loadouts,
  public.mission_progress, public.session_runs, public.session_blocks, public.session_feedback,
  public.skill_equips from authenticated, anon, public;

create function public.complete_hunter_onboarding(payload jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
  stats jsonb := payload->'stats';
  badge jsonb := payload->'badge';
  average_stat numeric;
  completed timestamptz;
begin
  select onboarding_completed_at into completed from profiles where id = hunter for update;
  if not found then raise exception 'Hunter profile unavailable'; end if;
  if completed is not null then return; end if;
  average_stat := ((stats->>'strength')::int + (stats->>'speed')::int + (stats->>'stamina')::int) / 3.0;
  if average_stat is null or greatest((stats->>'strength')::int, (stats->>'speed')::int,
    (stats->>'stamina')::int) > 100 then raise exception 'Invalid calibration'; end if;
  update profiles set name = payload->>'name', age = (payload->>'age')::int,
    sex = payload->>'sex', height_cm = (payload->>'heightCm')::int, weight_kg = (payload->>'weightKg')::numeric,
    fitness_goal = payload->>'fitnessGoal', body_profile = payload->>'bodyProfile',
    onboarding_completed_at = now(), has_seen_s_rank_preview = true where id = hunter;
  -- Account creation already seeded the starter inventory and empty progression.
  update progression_state set strength = (stats->>'strength')::int, speed = (stats->>'speed')::int,
    stamina = (stats->>'stamina')::int, discipline = 0, last_calibration_date = now(),
    rank = case when average_stat >= 82 then 'A' when average_stat >= 68 then 'B'
      when average_stat >= 54 then 'C' when average_stat >= 38 then 'D' else 'E' end
    where user_id = hunter;
  if not found then raise exception 'Missing progression'; end if;
  update trust_badge_state set tier = coalesce(badge->>'tier', 'none'),
    motion_sensors_enabled = coalesce((badge->>'motionSensorsEnabled')::boolean, false),
    gps_enabled = coalesce((badge->>'gpsEnabled')::boolean, false),
    smartwatch_connected = coalesce((badge->>'smartwatchConnected')::boolean, false),
    last_updated = now() where user_id = hunter;
  delete from movement_restrictions where user_id = hunter;
  insert into movement_restrictions(user_id, area, description, reported_at)
    select hunter, r->>'area', r->>'description', coalesce((r->>'reportedAt')::timestamptz, now())
    from jsonb_array_elements(payload->'restrictions') r;
end;
$$;

create function public.save_mission_loadout(items text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  if not found then raise exception 'Missing hunter'; end if;
  if exists (select 1 from unnest(items) item where not exists (
    select from equipment_ownership where user_id = hunter and equipment_item_id = item
  )) then raise exception 'Equipment not owned'; end if;
  delete from equipment_loadouts where user_id = hunter;
  insert into equipment_loadouts(user_id, equipment_item_id, sort_order)
    select hunter, item, min(idx)-1 from unnest(array_prepend('bodyweight', items))
      with ordinality selected(item, idx) group by item;
end;
$$;

create function public.set_skill_equipped(skill text, enabled boolean)
returns text[] language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
  player progression_state%rowtype;
  capacity integer;
  required_level integer;
begin
  select * into player from progression_state where user_id=hunter for update;
  if not found then raise exception 'Missing hunter'; end if;
  if enabled then
    capacity := (array[1,2,3,4,5,5,6,7,8])[sysfit_rank_index(player.rank)+1];
    select min_level into required_level from (values
      ('iron-body',1),
      ('steel-body',5),
      ('titan-body',12),
      ('quick-step',1),
      ('velocity-boost',6),
      ('ghost-step',13),
      ('endurance-core',1),
      ('second-wind',7),
      ('iron-lungs',14),
      ('streak-guard',10),
      ('unbroken-will',20),
      ('system-devotion',30)
    ) rules(id,min_level) where id=skill;
    if required_level is null and skill not in ('stealth','analyst','iron-specialist','endurance-monk','wanderer','phantom')
      then raise exception 'Unknown skill'; end if;
    if player.level < required_level
      or (skill='stealth' and (sysfit_rank_index(player.rank)<2 or player.has_interacted_with_clan))
      or (skill='analyst' and player.high_sqs_session_count<60)
      or (skill='endurance-monk' and player.just_right_streak<20)
      or (skill='phantom' and player.night_session_count<30)
      or (skill='iron-specialist' and (
        coalesce((player.sessions_by_type->>'cardio-endurance')::int,0)>0 or
        coalesce((player.sessions_by_type->>'upper-body')::int,0)
        +coalesce((player.sessions_by_type->>'lower-body')::int,0)
        +coalesce((player.sessions_by_type->>'full-body')::int,0)<50))
    then raise exception 'Skill locked'; end if;
    insert into skill_equips(user_id,skill_id) values(hunter,skill) on conflict do nothing;
    if (select count(*) from skill_equips where user_id=hunter) > capacity then raise exception 'Skill slots full'; end if;
  else
    delete from skill_equips where user_id=hunter and skill_id=skill;
  end if;
  return array(select skill_id from skill_equips where user_id=hunter order by equipped_at,skill_id);
end;
$$;
revoke execute on function public.set_skill_equipped(text, boolean) from public, anon;
grant execute on function public.set_skill_equipped(text, boolean) to authenticated;

-- Prevent stale clients from granting promotions or mission credit independently.
revoke execute on function public.promote_rank(text), public.update_mission_progress(text,numeric)
  from public, anon, authenticated;

alter table public.session_runs add column client_run_id text, add column receipt jsonb,
  add column perceived_effort smallint check (perceived_effort between 1 and 5),
  add unique (user_id, client_run_id);
alter table public.mission_progress add column session_units numeric;
-- Restore prior one-third increments lost to numeric(5,4) rounding.
update public.mission_progress set session_units = round(progress * 3, 3)
  where mission_id = 'weekly-strength-sessions';

create function public.record_session_effort(run_id uuid, effort integer)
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
      'setReduction', case when effort = 5 then 1 else 0 end,
      'preferSaferAlternatives', effort = 5,
      'intensityNote', case when effort < 3 then 'Slightly higher volume after your last rating.'
        when effort > 3 then 'Lower volume after your last rating.' else 'Maintain your current intensity.' end)
      where user_id = hunter;
  end if;
end;
$$;

create or replace function public.finalize_session_run(payload jsonb)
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
  v_target text := v_session->>'examTarget';
  v_rules record;
  v_passed boolean := false;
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
  v_completion_ratio := v_blocks_done::numeric / v_total_blocks;
  v_base_xp := greatest(0, least(v_sets * 28, (v_session->>'baseXp')::int));
  v_new_level := v_prev.level;

  if v_mission = 'exam' then
    select * into v_rules from (values
      ('D',4,0.70,55,1,array['resistance-bands','dumbbells']),
      ('C',5,0.75,60,1,array['pull-up-bar','bench']),
      ('B',6,0.80,65,2,array['barbell']),
      ('A',6,0.85,70,3,array['cable-machine','treadmill','stationary-bike']),
      ('S',6,0.90,75,3,null), ('SS',6,0.95,80,4,null), ('SSS',6,0.95,85,4,null)
    ) rules(target,blocks,ratio,sqs,trust,gear) where target = v_target;
    if not found or sysfit_rank_index(v_target) <> sysfit_rank_index(v_prev.rank)+1
      or v_prev.pending_calibration or v_rules.blocks <> v_total_blocks
    then raise exception 'Exam unavailable for current rank'; end if;
    if array(select (b->>'targetSets')::int from jsonb_array_elements(v_blocks) with ordinality as blocks(b,n) order by n)
      <> (case v_target when 'D' then array[2,2,2,2] when 'C' then array[3,3,3,2,2] else array[3,3,3,3,2,2] end)
    then raise exception 'Incorrect exam set targets'; end if;
    if not exists (select from trust_badge_state where user_id = v_user_id and
      array_position(array['none','bronze','silver','gold'], tier) >= v_rules.trust)
    then raise exception 'Trust badge requirement not met'; end if;
    if not (coalesce(v_rules.gear, array['resistance-bands','dumbbells','pull-up-bar','bench',
      'barbell','cable-machine','treadmill','stationary-bike','kettlebell','squat-rack','leg-press'])
      <@ array(select equipment_item_id from equipment_ownership where user_id = v_user_id))
    then raise exception 'Missing required exam equipment'; end if;
    v_passed := v_completion_ratio >= v_rules.ratio and v_sqs >= v_rules.sqs;
    if v_passed then
      v_reward := 'rank-exam-' || v_target;
      v_coins := 75;
    end if;
  elsif v_mission = 'first-prescribed-session' and v_blocks_done = v_total_blocks then
    v_reward := 'first-prescribed-session';
    v_coins := 40;
  elsif v_blocks_done > 0 and v_mission in ('daily-prescribed-session','weekly-strength-sessions','weekly-cardio-sessions') then
    v_goal := case v_mission when 'weekly-strength-sessions' then 3 when 'weekly-cardio-sessions' then 2 else 1 end;
    v_period := to_char(case when v_daily then v_today else date_trunc('week',v_today::timestamp)::date end, 'YYYY-MM-DD');
    select coalesce(session_units, progress * v_goal) into v_units from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    v_units := least(v_goal, coalesce(v_units,0) + v_completion_ratio);
    v_progress := case when v_units >= v_goal - 0.0000001 then 1 else least(0.9999, round(v_units/v_goal,4)) end;
    if v_progress = 1 then
      v_reward := 'mission-complete-' || v_mission || '-' || v_period;
      v_coins := case when v_daily then 25 else 60 end;
      v_bonus := case v_goal when 1 then 80 when 2 then 200 else 320 end;
      v_reward_stat := case when v_workout_type = 'cardio-endurance' then 'stamina'
        when v_workout_type in ('core-stability','mobility-recovery') then 'discipline' else 'strength' end;
    end if;
    insert into mission_progress(user_id,mission_id,progress,session_units,daily_key,weekly_key,completed_at,claimed_at)
      values(v_user_id,v_mission,v_progress,v_units,case when v_daily then v_period end,
        case when not v_daily then v_period end,case when v_progress=1 then now() end,case when v_progress=1 then now() end)
      on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
        daily_key=excluded.daily_key, weekly_key=excluded.weekly_key,
        completed_at=excluded.completed_at,claimed_at=excluded.claimed_at
      where mission_progress.progress < 1 or coalesce(mission_progress.daily_key,mission_progress.weekly_key) is distinct from v_period;
  end if;
  if v_prev.claimed_reward_ids ? v_reward then
    v_reward := null;
    v_coins := 0;
    v_bonus := 0;
    v_reward_stat := null;
  end if;

  v_fatigue := (recover_fatigue_state()->>'fatigueValue')::int;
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

  -- Match computeSessionStatDeltas, then add any once-per-period mission bonus.
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_amount := case when v_stat = v_primary then ceil(v_blocks_done * 0.5)
      when v_stat = v_secondary and v_completion_ratio >= 0.6 then ceil(v_blocks_done * 0.2) else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_amount := greatest(v_amount, ceil(v_blocks_done * 0.15));
    end if;
    if v_stat = v_reward_stat then
      v_amount := v_amount + case v_goal when 1 then 2 when 2 then 4 else 5 end;
    end if;
    if sysfit_rank_index(v_prev.rank) < 6 then
      v_amount := least(v_amount, greatest(0, 100 - (to_jsonb(v_prev)->>v_stat)::int));
    end if;
    v_gain := v_gain || jsonb_build_object(v_stat, v_amount);
  end loop;

  if v_blocks_done > 0 then
    update progression_state set
      level=v_new_level, xp=v_new_xp, coins=coins+v_coins,
      claimed_reward_ids=case when v_reward is null then claimed_reward_ids else claimed_reward_ids || jsonb_build_array(v_reward) end,
      rank=case when v_passed then v_target else rank end,
      pending_calibration=pending_calibration or v_passed,
      strength=strength+(v_gain->>'strength')::int, speed=speed+(v_gain->>'speed')::int,
      stamina=stamina+(v_gain->>'stamina')::int, discipline=discipline+(v_gain->>'discipline')::int,
      streak_days=case (last_session_date at time zone 'Asia/Manila')::date
        when v_today then streak_days when v_today-1 then streak_days+1
        when v_today-2 then case when exists(select from skill_equips where user_id=v_user_id and skill_id='streak-guard')
          then streak_days+1 else 1 end else 1 end,
      last_session_date=now(), total_sessions_completed=total_sessions_completed+1,
      high_sqs_session_count=high_sqs_session_count+(v_sqs>=85)::int,
      just_right_streak=case when jsonb_array_length(v_feedback)=0 then just_right_streak
        when (select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right') >= jsonb_array_length(v_feedback)*0.6
        then just_right_streak+1 else 0 end,
      recent_session_sqs=case when jsonb_array_length(recent_session_sqs)>=10 then recent_session_sqs-0
        else recent_session_sqs end || jsonb_build_array(v_sqs),
      sessions_by_type=jsonb_set(sessions_by_type,array[v_workout_type],
        to_jsonb(coalesce((sessions_by_type->>v_workout_type)::int,0)+1)),
      sqs_history=sqs_history || jsonb_build_array(jsonb_build_object('sqs',v_sqs,'recordedAt',now())),
      night_session_count=night_session_count + (extract(hour from timezone('Asia/Manila',now())) in (22,23,0,1,2,3,4))::int
    where user_id=v_user_id returning * into v_new;
    update progression_state set stat_history=stat_history || jsonb_build_array(jsonb_build_object(
      'strength',v_new.strength,'speed',v_new.speed,'stamina',v_new.stamina,'discipline',v_new.discipline,'recordedAt',now()))
      where user_id=v_user_id;
    v_fatigue := least(100,v_fatigue + v_blocks_done*6);
    update fatigue_state set fatigue_value=v_fatigue, fatigue_state=sysfit_fatigue_state_for_value(v_fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(v_fatigue),last_session_at=now() where user_id=v_user_id;
    update adaptation_profile set
      recent_too_easy_count=recent_too_easy_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-easy'),
      recent_too_hard_count=recent_too_hard_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-hard'),
      recent_just_right_count=recent_just_right_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right'),
      recent_completion_ratios=recent_completion_ratios || jsonb_build_array(v_completion_ratio),
      last_prescribed_workout_types=last_prescribed_workout_types || jsonb_build_array(v_workout_type),
      next_session_tuning='{}'
      where user_id=v_user_id;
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
    'missionProgress',v_progress,'examPassed',v_passed);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;

revoke execute on function public.complete_hunter_onboarding(jsonb), public.save_mission_loadout(text[]),
  public.finalize_session_run(jsonb), public.record_session_effort(uuid,integer) from public, anon;
grant execute on function public.complete_hunter_onboarding(jsonb), public.save_mission_loadout(text[]),
  public.finalize_session_run(jsonb), public.record_session_effort(uuid,integer) to authenticated;
commit;
