-- SYSFIT 1.0.3 | Phase 21 to 49 | One-time upgrade
-- Back up first and test on a staging copy. Run the entire file in one SQL Editor query.
-- Use this instead of the individual phase 22-49 migrations or the phase 43 upgrade.
-- Revision 2 archives the recognized EMPTY legacy clan war tables and two retired RPCs.
-- On a conflict, stop and inspect the named objects. Keep all existing player data.
begin;
set local lock_timeout = '5s';

do $preflight$
declare
  baseline boolean;
  detected_later text;
  conflicts text;
  missing text;
begin
  with markers(first_phase,last_phase,filename,detected) as (
  values
    (21,21,'20260511_phase21_clan_authority_rpc.sql', to_regprocedure('public.create_clan_with_cost(text,text,text,text)') is not null),
    (22,22,'20261221_phase22_gameplay.sql', to_regprocedure('public.complete_hunter_onboarding(jsonb)') is not null),
    (23,23,'20261222_phase23_social.sql', to_regclass('public.hunter_directory') is not null),
    (24,24,'20261223_phase24_arena.sql', to_regclass('public.arena_runs') is not null),
    (25,25,'20261224_phase25_rivals.sql', to_regclass('public.arena_duels') is not null),
    (26,26,'20261225_phase26_hunter_art.sql', to_regprocedure('public.set_hunter_art(text)') is not null),
    (27,27,'20261226_phase27_showcase.sql', to_regprocedure('public.set_showcase(boolean)') is not null),
    (28,28,'20261227_phase28_integrity.sql', to_regclass('public.community_reports') is not null),
    (29,29,'20261228_phase29_arena.sql', to_regprocedure('public.arena_journal()') is not null),
    (30,30,'20261229_phase30_training_history.sql', to_regprocedure('public.training_month(date)') is not null),
    (31,31,'20261230_phase31_recovery.sql', to_regclass('public.recovery_entries') is not null),
    (32,32,'20261231_phase32_gameplay.sql', to_regclass('public.training_plans') is not null),
    (33,33,'20270101_phase33_arena.sql', to_regclass('public.season_scores') is not null),
    (34,34,'20270102_phase34_gameplay.sql', to_regprocedure('public.raid_steps(integer[])') is not null),
    (35,35,'20270103_phase35_training.sql', to_regclass('public.clan_training_days') is not null),
    (36,36,'20270104_phase36_preparation.sql', to_regclass('public.movement_checks') is not null),
    (37,37,'20270105_phase37_training.sql', to_regclass('public.training_cycles') is not null),
    (38,39,'20270106_phase38_39_arena.sql', to_regclass('public.rival_queue') is not null),
    (40,41,'20270107_phase40_41_rewards.sql', to_regclass('public.trophy_display') is not null),
    (42,42,'20270108_phase42_training.sql', exists (select 1 from pg_proc where oid=to_regprocedure('public.finalize_session_v33(jsonb)') and prosrc like '%Invalid rest measurements%')),
    (43,43,'20270109_phase43_progression.sql', to_regprocedure('public.level_modifiers(integer)') is not null),
    (44,44,'20270110_phase44_economy.sql', to_regclass('public.wallet_events') is not null),
    (45,48,'20270111_phase45_48_forge.sql', to_regprocedure('public.forge_hub(jsonb)') is not null),
    (49,49,'20270112_phase49_rune_recall.sql', to_regprocedure('public.rune_recall(jsonb)') is not null)
)
  select bool_or(detected) filter (where first_phase=21),
         string_agg(filename, ', ' order by first_phase) filter (where first_phase>21 and detected)
    into baseline,detected_later from markers;
  if baseline is not true then raise exception 'SYSFIT phase 21 clan RPC is missing. Check your starting schema.'; end if;
  if detected_later is not null then
    raise exception 'SYSFIT upgrade stopped. Later migration markers already present: %',detected_later;
  end if;
  select string_agg(name, ', ' order by name) into missing
    from unnest(array['profiles','progression_state','session_runs','session_blocks','session_feedback',
      'mission_progress','equipment_ownership','equipment_loadouts','skill_equips','adaptation_profile',
      'trust_badge_state','movement_restrictions','clans','clan_members','chat_messages','feed_posts',
      'feed_comments','premium_subscriptions','premium_item_ownership']) name
    where to_regclass('public.'||name) is null;
  if missing is not null then raise exception 'SYSFIT missing prerequisite tables: %',missing; end if;
  select string_agg(name, ', ' order by name) into conflicts from (
    select name from unnest(array['hunter_directory','weekly_hunter_scores','hall_of_fame','gear_credits','training_preferences','arena_runs','arena_duels','hunter_styles','stage_traces','hunter_blocks','community_reports','recovery_entries','training_catalog','training_moves','training_plans','season_scores','season_places','player_activity','training_schedules','clan_training_days','war_training_days','movement_checks','training_credit','training_cycles','rival_queue','relative_traces','trophy_display','wallet_events','forge_catalog','forge_inventory','forge_victories','worn_kit','recall_state']) name
      where to_regclass('public.'||name) is not null
    union all
    select table_name||'.'||column_name from information_schema.columns where table_schema='public'
      and (table_name,column_name) in (('session_runs','client_run_id'),('session_runs','receipt'),
        ('mission_progress','session_units'),('profiles','share_game_stats'),('clan_members','contribution_week'),
        ('progression_state','hunter_tokens'),('progression_state','iron_fragments'))
  ) overlaps_found;
  if conflicts is not null then raise exception 'SYSFIT existing objects require review before upgrade: %',conflicts; end if;
end $preflight$;

-- The earlier clan extension uses clan_a/clan_b and accepts client contributions.
-- Keep its empty objects together, outside the API. The original SQL bodies are
-- for reference only, since they explicitly name the old public tables.
do $legacy_wars$
declare
  wars regclass := to_regclass('public.clan_wars');
  contributions regclass := to_regclass('public.clan_war_contributions');
  opener regprocedure := to_regprocedure('public.initiate_clan_war(text,text,text)');
  scorer regprocedure := to_regprocedure('public.contribute_to_clan_war(uuid,numeric,numeric)');
begin
  if wars is null and contributions is null and opener is null and scorer is null then return; end if;
  if wars is null or contributions is null or opener is null or scorer is null
    or to_regnamespace('sysfit_legacy_wars') is not null
    or (select count(*) from pg_class where oid in (wars,contributions)
          and relkind='r' and not relispartition)<>2 then
    raise exception 'SYSFIT existing objects require review before upgrade: clan_wars (unrecognized legacy setup)';
  end if;

  -- Check both tables under lock, with no RLS-filtered empty result.
  lock table public.clan_wars, public.clan_war_contributions in access exclusive mode;
  if to_regclass('public.clan_wars') is distinct from wars
    or to_regclass('public.clan_war_contributions') is distinct from contributions
    or row_security_active(wars) or row_security_active(contributions) then
    raise exception 'SYSFIT cannot confirm all clan_wars rows are visible. No changes applied.';
  end if;
  if exists(select from public.clan_wars) or exists(select from public.clan_war_contributions) then
    raise exception 'SYSFIT found existing clan wars or contributions. Stop for a data migration.';
  end if;

  if (select jsonb_object_agg(attname,atttypid::regtype::text) from pg_attribute
      where attrelid=wars and attnum>0 and not attisdropped) is distinct from
    '{"id":"uuid","clan_a_id":"text","clan_b_id":"text","status":"text","war_type":"text",
      "duration_days":"integer","clan_a_score":"numeric","clan_b_score":"numeric","winner_clan_id":"text",
      "started_at":"timestamp with time zone","ends_at":"timestamp with time zone","created_at":"timestamp with time zone"}'::jsonb
    or (select jsonb_object_agg(attname,atttypid::regtype::text) from pg_attribute
      where attrelid=contributions and attnum>0 and not attisdropped) is distinct from
    '{"id":"uuid","war_id":"uuid","user_id":"uuid","clan_id":"text","contribution_value":"numeric",
      "session_count":"integer","updated_at":"timestamp with time zone"}'::jsonb
    or not exists(select from pg_constraint where contype='f' and conrelid=contributions and confrelid=wars
      and conkey=array[(select attnum from pg_attribute where attrelid=contributions and attname='war_id')])
    or exists(select from pg_constraint where contype='f' and confrelid in (wars,contributions)
      and conrelid not in (wars,contributions))
    or exists(select from pg_proc where pronamespace='public'::regnamespace and oid not in (opener,scorer)
      and (proname in ('initiate_clan_war','contribute_to_clan_war') or prosrc ~* '\mclan_war(s|_contributions)\M'))
    then raise exception 'SYSFIT clan_wars layout or dependencies differ. Review before upgrading.';
  end if;

  create schema sysfit_legacy_wars;
  revoke all on schema sysfit_legacy_wars from public,anon,authenticated;
  revoke all on public.clan_wars,public.clan_war_contributions from public,anon,authenticated;
  revoke execute on function public.initiate_clan_war(text,text,text),
    public.contribute_to_clan_war(uuid,numeric,numeric) from public,anon,authenticated;
  alter function public.initiate_clan_war(text,text,text) set schema sysfit_legacy_wars;
  alter function public.contribute_to_clan_war(uuid,numeric,numeric) set schema sysfit_legacy_wars;
  alter table public.clan_wars set schema sysfit_legacy_wars;
  alter table public.clan_war_contributions set schema sysfit_legacy_wars;
end $legacy_wars$;

-- 20261221_phase22_gameplay.sql
-- Phase 22. Single-transaction onboarding, loadouts, session rewards and exam results.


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

-- 20261222_phase23_social.sql
-- Channel access and weekly clan contributions. Requires phase 22.

-- Membership changes go through the checked phase 21 functions.
revoke insert, update, delete on public.clans, public.clan_members from public, anon, authenticated;

create function public.chat_contacts()
returns table (id uuid, name text, channel_id text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.name, least(p.id,auth.uid())::text || ':' || greatest(p.id,auth.uid())::text
  from social_follows a
  join social_follows b on b.follower_user_id=a.following_user_id and b.following_user_id=a.follower_user_id
  join profiles p on p.id=a.following_user_id
  join progression_state ps on ps.user_id=p.id and ps.rank <> 'E'
  where a.follower_user_id=auth.uid() and exists (
    select from progression_state where user_id=auth.uid() and rank <> 'E'
  )
  order by p.name,p.id;
$$;

create function public.can_use_chat(kind text, channel text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select from progression_state where user_id=auth.uid() and rank <> 'E')
    and case kind
      when 'public' then channel='global'
      when 'clan' then exists (select from clan_members where user_id=auth.uid() and clan_id=channel)
      when 'friends' then exists (select from chat_contacts() where channel_id=channel)
      else false end;
$$;
revoke execute on function public.chat_contacts(), public.can_use_chat(text,text) from public,anon;
grant execute on function public.chat_contacts(), public.can_use_chat(text,text) to authenticated;

drop policy "chat_messages_select_authenticated" on public.chat_messages;
drop policy "chat_messages_insert_own" on public.chat_messages;
create policy chat_read on public.chat_messages for select to authenticated
  using (public.can_use_chat(channel_type, channel_id));
create policy chat_send on public.chat_messages for insert to authenticated
  with check (sender_id=auth.uid() and public.can_use_chat(channel_type, channel_id)
    and char_length(trim(message)) between 1 and 1000);
create function public.chat_sender_identity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select p.name, ps.rank into new.sender_name,new.sender_rank from profiles p
    join progression_state ps on ps.user_id=p.id where p.id=auth.uid();
  new.created_at := now();
  return new;
end;
$$;
create trigger set_chat_identity before insert on public.chat_messages
  for each row execute function public.chat_sender_identity();

-- Count only a full, committed workout. Reads ignore previous weeks even before
-- the first contribution of a new week. Retry receipts do not fire this trigger.
alter table public.clan_members add column contribution_week date;
create function public.credit_clan_session() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  week_start date := date_trunc('week',timezone('Asia/Manila',now()))::date;
begin
  update clan_members m set
    sessions=case when contribution_week=week_start then sessions+1 else 1 end,
    contribution_week=week_start, hunter_rank=p.rank
  from progression_state p where p.user_id=new.user_id and m.user_id=p.user_id and sysfit_rank_index(p.rank)>=2;
  return new;
end;
$$;
create trigger credit_clan_session after insert on public.session_runs
  for each row when (new.blocks_done=new.total_blocks and new.total_blocks>0)
  execute function public.credit_clan_session();

-- Expose a narrow social projection only by choice. Raw sessions and profiles
-- remain owner-only. Stealth suppresses the listing even when sharing is on.
alter table public.profiles add column share_game_stats boolean not null default false;
create view public.hunter_directory with (security_barrier=true) as
  select p.id,p.id as user_id,p.name,p.avatar_url,p.display_mode,
    ps.rank,ps.level,ps.xp,ps.strength,ps.speed,ps.stamina,ps.discipline,ps.streak_days,t.tier
  from public.profiles p join public.progression_state ps on ps.user_id=p.id
    join public.trust_badge_state t on t.user_id=p.id
  where p.id=auth.uid() or (
    p.share_game_stats and ps.rank <> 'E' and p.onboarding_completed_at is not null
    and exists (select from public.progression_state viewer where viewer.user_id=auth.uid() and viewer.rank <> 'E')
    and not exists (select from public.skill_equips where user_id=p.id and skill_id='stealth'));
create view public.weekly_hunter_scores with (security_barrier=true) as
  select d.id,d.name,d.rank,sum(r.awarded_xp+round(r.sqs*0.5))::int as score
  from public.hunter_directory d join public.session_runs r on r.user_id=d.id
  where r.created_at >= date_trunc('week',timezone('Asia/Manila',now())) at time zone 'Asia/Manila'
    and r.blocks_done>0 and exists (select from public.progression_state
      where user_id=auth.uid() and public.sysfit_rank_index(rank)>=3)
  group by d.id,d.name,d.rank;
revoke all on public.hunter_directory,public.weekly_hunter_scores from public,anon,authenticated;
grant select on public.hunter_directory,public.weekly_hunter_scores to authenticated;

-- Only shared S+ profiles enter the Hall, including when viewing your own standing.
create view public.hall_of_fame with (security_barrier=true) as
  select d.id, d.name, d.rank, public.sysfit_rank_index(d.rank) as rank_order, d.level, d.streak_days,
    round(avg(r.sqs))::int as average_sqs
  from public.hunter_directory d
  join public.profiles p on p.id=d.id and p.share_game_stats
  left join public.session_runs r on r.user_id=d.id and r.blocks_done>0
  where public.sysfit_rank_index(d.rank)>=5
    and not exists(select from public.skill_equips e where e.user_id=d.id and e.skill_id='stealth')
    and exists(select from public.progression_state where user_id=auth.uid() and public.sysfit_rank_index(rank)>=5)
  group by d.id,d.name,d.rank,d.level,d.streak_days;
revoke all on public.hall_of_fame from public,anon,authenticated;
grant select on public.hall_of_fame to authenticated;

-- Staff can schedule a match. No fabricated opponents, automatic matchmaking or prize claims.
create table public.clan_wars (
  id uuid primary key default gen_random_uuid(),
  home_id text not null references public.clans(id) on delete cascade,
  away_id text not null references public.clans(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  home_score integer not null default 0,
  away_score integer not null default 0,
  check (home_id <> away_id and starts_at < ends_at)
);
alter table public.clan_wars enable row level security;
revoke all on public.clan_wars from public,anon,authenticated;
grant select on public.clan_wars to authenticated;
create policy war_read on public.clan_wars for select to authenticated using (
  exists(select from public.progression_state where user_id=auth.uid() and public.sysfit_rank_index(rank)>=3)
);
create function public.credit_war_session() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update clan_wars w set home_score=home_score+(m.clan_id=home_id)::int,
    away_score=away_score+(m.clan_id=away_id)::int
    from clan_members m join progression_state p on p.user_id=m.user_id
    where m.user_id=new.user_id and m.clan_id in (home_id,away_id)
      and sysfit_rank_index(p.rank)>=3 and new.created_at>=w.starts_at and new.created_at<w.ends_at;
  return new;
end;
$$;
create trigger credit_war_session after insert on public.session_runs
  for each row when (new.blocks_done=new.total_blocks and new.total_blocks>0)
  execute function public.credit_war_session();

-- Only a trusted billing integration may grant paid plans. Coin purchases
-- still use purchase_premium_store_item.
revoke execute on function public.activate_premium_plan(text) from public,anon,authenticated;
revoke insert,update,delete on public.premium_subscriptions,public.premium_item_ownership from public,anon,authenticated;

-- 20261223_phase24_arena.sql
revoke insert,delete on public.progression_state from public,anon,authenticated;
revoke insert,update,delete on public.premium_item_ownership from public,anon,authenticated;
-- Arena v1. Keep historical ranks, separate new promotions from ordinary workout receipts.
revoke execute on function public.purchase_equipment_item(text) from public,anon,authenticated;

-- Legacy ownership has no transaction ledger. Credit each non-starter item at the
-- actual historical RPC price once. Preserve the original inventory for audit.
create table public.gear_credits(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  coins integer not null, credited_at timestamptz not null default now()
);
alter table public.gear_credits enable row level security;
revoke all on public.gear_credits from public,authenticated,anon;
with refunds as (
  insert into public.gear_credits(user_id,coins)
    select user_id,sum(price) from public.equipment_ownership join (values
    ('resistance-bands',100),('dumbbells',180),('pull-up-bar',220),('bench',280),
    ('barbell',450),('cable-machine',900),('treadmill',850),('stationary-bike',780),
    ('kettlebell',320),('squat-rack',980),('leg-press',1000)
    ) prices(item,price) on equipment_item_id=item group by user_id
    on conflict do nothing returning user_id,coins
)
update public.progression_state p set coins=p.coins+r.coins from refunds r where p.user_id=r.user_id;

create or replace function public.complete_hunter_onboarding(payload jsonb)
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
    rank = 'E'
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

create or replace function public.save_mission_loadout(items text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  if not found then raise exception 'Missing hunter'; end if;
  if items is null or cardinality(items)>12 or array_position(items,null) is not null
    or not items <@ array['bodyweight','resistance-bands','dumbbells','pull-up-bar','bench','barbell',
      'cable-machine','treadmill','stationary-bike','kettlebell','squat-rack','leg-press']
    then raise exception 'Unknown equipment'; end if;
  delete from equipment_loadouts where user_id = hunter;
  insert into equipment_loadouts(user_id, equipment_item_id, sort_order)
    select hunter, item, min(idx)-1 from unnest(array_prepend('bodyweight', items))
      with ordinality selected(item, idx) group by item;
end;
$$;


create table public.training_preferences(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  weekdays int[] not null default array[1,2,4,5,6],
  outfit text[] not null default '{}',
  show_results boolean not null default false,
  check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7] and array_position(weekdays,null) is null)
);
alter table public.training_preferences enable row level security;
revoke all on public.training_preferences from public,authenticated,anon;
grant select on public.training_preferences to authenticated;
create policy preferences_self on public.training_preferences for select using (user_id=auth.uid());

create function public.save_training_preferences(payload jsonb) returns void
language plpgsql security definer set search_path = public,pg_temp as $$
begin
  insert into training_preferences(user_id) values(auth.uid()) on conflict do nothing;
  if payload ? 'days' then
    update training_preferences set weekdays=array(select distinct value::int from jsonb_array_elements_text(payload->'days') order by 1)
      where user_id=auth.uid();
  end if;
  if payload ? 'outfit' then
    if jsonb_array_length(payload->'outfit')>5 or exists(
      select from jsonb_array_elements_text(payload->'outfit') item where not exists(
        select from premium_item_ownership where user_id=auth.uid() and item_id=item
      )) then raise exception 'Cosmetic unavailable'; end if;
    update training_preferences set outfit=array(select value from jsonb_array_elements_text(payload->'outfit'))
      where user_id=auth.uid();
  end if;
  if payload ? 'publish' then
    update training_preferences set show_results=(payload->>'publish')::boolean where user_id=auth.uid();
  end if;
end $$;

-- A planned day off preserves the existing streak. It never earns an extra training day.
create function public.honor_rest_days() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  previous_day date := timezone('Asia/Manila',old.last_session_date)::date;
  current_day date := timezone('Asia/Manila',new.last_session_date)::date;
  schedule int[];
begin
  if new.streak_days=1 and old.streak_days>0 and current_day-previous_day between 2 and 7 then
    select weekdays into schedule from training_preferences where user_id=new.user_id;
    if not exists(select from generate_series(1,current_day-previous_day-1) i
      where extract(isodow from previous_day+i)::int=any(coalesce(schedule,array[1,2,4,5,6]))) then
      new.streak_days:=old.streak_days+1;
    end if;
  end if;
  return new;
end $$;
create trigger protect_planned_rest before update of last_session_date on public.progression_state
  for each row execute function public.honor_rest_days();

alter function public.finalize_session_run(jsonb) rename to finalize_training_v23;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;
create function public.finalize_session_run(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  result jsonb;
  workout text:=payload#>>'{session,workoutType}';
  mission text;
  week_key text:=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD');
  units numeric;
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
    or (result->>'awardedCoins')::int<>25 then return result; end if;
  if workout='cardio-endurance' then
    mission:='weekly-cardio-sessions'; goal:=2; bonus:=200;
  elsif workout in ('upper-body','lower-body','full-body') then
    mission:='weekly-strength-sessions'; goal:=3; bonus:=320;
  else return result; end if;
  reward:='mission-complete-'||mission||'-'||week_key;
  select coalesce(session_units,progress*goal) into units from mission_progress
    where user_id=hunter and mission_id=mission and weekly_key=week_key;
  if units>=goal then return result; end if;
  units:=least(goal,coalesce(units,0)+1);
  insert into mission_progress(user_id,mission_id,progress,session_units,weekly_key,completed_at,claimed_at)
    values(hunter,mission,round(units/goal,4),units,week_key,case when units>=goal then now() end,case when units>=goal then now() end)
    on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
      weekly_key=excluded.weekly_key,completed_at=excluded.completed_at,claimed_at=excluded.claimed_at;
  result:=result||jsonb_build_object('weeklyMission',mission,'weeklyUnits',units);
  if units>=goal then
    select level,xp+bonus,
      case when goal<>3 then 0 when sysfit_rank_index(rank)<6 then least(5,greatest(0,100-strength)) else 5 end,
      case when goal<>2 then 0 when sysfit_rank_index(rank)<6 then least(4,greatest(0,100-stamina)) else 4 end
      into lvl,points,strength_bonus,stamina_bonus from progression_state where user_id=hunter;
    while points>=sysfit_xp_for_level(lvl) loop
      points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
    end loop;
    update progression_state set xp=points,level=lvl,coins=coins+60,
      strength=strength+strength_bonus,stamina=stamina+stamina_bonus,
      stat_history=jsonb_set(stat_history,'{-1}',(stat_history->-1)||jsonb_build_object(
        'strength',strength+strength_bonus,'stamina',stamina+stamina_bonus)),
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',80+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,'awardedCoins',85,
      'statDeltas',(result->'statDeltas')||jsonb_build_object(
        'strength',(result#>>'{statDeltas,strength}')::int+strength_bonus,
        'stamina',(result#>>'{statDeltas,stamina}')::int+stamina_bonus));
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;

create table public.arena_runs(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check(mode in ('rank','daily','weekly')),
  target text not null,
  movements text[] not null,
  goals int[] not null,
  results int[] not null default '{}',
  started_at timestamptz not null default clock_timestamp(),
  ready_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  passed boolean,
  period date not null,
  version int not null default 1
);
create index arena_history on public.arena_runs(user_id,started_at desc);
create unique index arena_unique_award on public.arena_runs(user_id,mode,period) where passed and mode<>'rank';
alter table public.arena_runs enable row level security;
revoke all on public.arena_runs from public,anon,authenticated;
grant select on public.arena_runs to authenticated;
create policy arena_self on public.arena_runs for select using(user_id=auth.uid());

create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  player progression_state%rowtype;
  run arena_runs%rowtype;
  today date:=timezone('Asia/Manila',now())::date;
  movements_v text[]:=array['squat','push','plank'];
  goals_v int[];
  target_v text;
  idx int;
begin
  select * into player from progression_state where user_id=hunter for update;
  if not found or player.pending_calibration or not exists(select from profiles where id=hunter and onboarding_completed_at is not null)
    then raise exception 'Finish calibration first'; end if;
  if kind='rank' then
    select target,array[s,p,h] into target_v,goals_v from (values
      ('E','D',6,3,10),('D','C',10,6,20),('C','B',15,10,30),('B','A',20,15,40),
      ('A','S',25,20,50),('S','SS',30,25,60),('SS','SSS',35,30,75)
    ) limits(current_tier,target,s,p,h) where current_tier=player.rank;
    if not found then raise exception 'All trials cleared'; end if;
  elsif kind='daily' then
    idx:=1+(today-date '2020-01-01')%3;
    movements_v:=array[movements_v[idx]];
    goals_v:=array[(array[8,4,15])[idx]];
    target_v:='Daily';
  elsif kind='weekly' then
    goals_v:=array[12,8,25];
    target_v:='Weekly';
    today:=date_trunc('week',today::timestamp)::date;
  else raise exception 'Unknown trial'; end if;
  if kind<>'rank' and exists(select from arena_runs where user_id=hunter and mode=kind and period=today and passed)
    then raise exception 'Challenge already cleared. Try practice instead.'; end if;
  delete from arena_runs where user_id=hunter and finished_at is null;
  insert into arena_runs(user_id,mode,target,movements,goals,period)
    values(hunter,kind,target_v,movements_v,goals_v,today) returning * into run;
  return to_jsonb(run);
end $$;

-- Recompute the count using only time and joint angles, never a client-supplied score.
-- This catches inconsistent movement evidence. An untrusted camera client cannot prove identity.
create function public.arena_score(movement text, frames jsonb) returns int
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  f jsonb; ms int; knee int; elbow int; hip int; tilt int;
  last_ms int:=-1; up_at int; down_at int; held_from int; score int:=0;
  aligned boolean; extension boolean; flexion boolean;
begin
  if jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between 1 and 2401
    then raise exception 'Invalid evidence size'; end if;
  for f in select value from jsonb_array_elements(frames) loop
    if jsonb_array_length(f)<>5 or f @> '[null]'::jsonb then raise exception 'Missing sample'; end if;
    ms:=(f->>0)::int; knee:=(f->>1)::int; elbow:=(f->>2)::int; hip:=(f->>3)::int; tilt:=(f->>4)::int;
    if ms not between 0 and 240000 or (last_ms>=0 and ms-last_ms not between 80 and 900)
      or least(knee,elbow,hip,tilt)<0 or greatest(knee,elbow,hip)>180 or tilt>90
      then raise exception 'Tracking interrupted. Retry with your full body visible.'; end if;
    last_ms:=ms;
    aligned:=tilt<=30 and hip>=150 and knee>=150;
    if movement='plank' then
      if aligned and elbow between 60 and 120 then
        held_from:=coalesce(held_from,ms);
        score:=greatest(score,(ms-held_from)/1000);
      else held_from:=null; end if;
    else
      if movement='squat' then
        extension:=tilt>=60 and knee>=155 and hip>=150;
        flexion:=tilt>=35 and knee<=110 and hip<=130;
      elsif movement='push' then
        extension:=aligned and elbow>=150;
        flexion:=aligned and elbow<=105;
      else raise exception 'Invalid stage'; end if;
      if extension then
        if down_at is not null and ms-down_at>=200 and ms-up_at>=800 then
          score:=score+1; up_at:=ms; down_at:=null;
        end if;
        up_at:=coalesce(up_at,ms);
      elsif flexion and ms-up_at>=250 then down_at:=coalesce(down_at,ms);
      elsif (movement='push' and not aligned) or (movement='squat' and tilt<35) then
        up_at:=null; down_at:=null;
      end if;
    end if;
  end loop;
  return score;
end $$;

create function public.submit_arena_stage(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null then raise exception 'Attempt ended'; end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if not cleared or idx=cardinality(run.goals) then
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

-- Opt-in season scores. Never publish exercise logs, failed attempts, or joint measurements.
create function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,
      (array_agg(r.target order by r.finished_at desc) filter(where r.mode='rank'))[1] as rank,
      count(*) filter(where r.finished_at>=date_trunc('month',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as clears,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      p.id=auth.uid() as me
    from arena_runs r join profiles p on r.user_id=p.id
      join training_preferences t on t.user_id=p.id and t.show_results
    where r.passed group by p.id,p.name
    order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id'),'[]') from scores
$$;
revoke execute on function public.arena_score(text,jsonb),public.arena_board(),public.start_arena(text),
  public.submit_arena_stage(jsonb),public.finalize_session_run(jsonb),public.save_training_preferences(jsonb)
  from public,anon,authenticated;
grant execute on function public.arena_board(),public.start_arena(text),public.submit_arena_stage(jsonb),
  public.finalize_session_run(jsonb),public.save_training_preferences(jsonb) to authenticated;

-- Existing owners keep their cosmetics. New honor emotes require a recorded achievement.
alter function public.purchase_premium_store_item(text) rename to purchase_cosmetic_v23;
revoke execute on function public.purchase_cosmetic_v23(text) from public,anon,authenticated;
create function public.purchase_premium_store_item(requested_item text)
returns table(purchased_item_id text, remaining_coins integer)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  if requested_item in ('em-ranked','em-monarch') and not exists(
    select from premium_item_ownership where user_id=auth.uid() and item_id=requested_item
  ) then
    if requested_item='em-ranked' and not exists(select from arena_runs where user_id=auth.uid() and passed and mode='rank')
      then raise exception 'Clear a rank exam first'; end if;
    if requested_item='em-monarch' and (select count(*) from arena_runs where user_id=auth.uid() and passed)<10
      then raise exception 'Clear ten trials first'; end if;
  end if;
  return query select * from purchase_cosmetic_v23(requested_item);
end $$;
revoke execute on function public.purchase_premium_store_item(text) from public,anon;
grant execute on function public.purchase_premium_store_item(text) to authenticated;

-- 20261224_phase25_rivals.sql
create table public.arena_duels (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.profiles(id) on delete cascade,
  guest uuid references public.profiles(id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz not null default (now() + interval '24 hours'),
  check (host <> guest and (guest is null) = (starts_at is null))
);
create index arena_duel_hosts on public.arena_duels(host, ends_at desc);
create index arena_duel_guests on public.arena_duels(guest, ends_at desc);
alter table public.arena_duels enable row level security;
revoke all on public.arena_duels from public, anon, authenticated;

-- The invitation is a one-use capability. Only the host can retrieve it.
create function public.arena_duel(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid := auth.uid();
  action text := payload->>'action';
  match_row arena_duels%rowtype;
  rival uuid;
  mine int;
  theirs int;
begin
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in to compete'; end if;
  select * into match_row from arena_duels
    where (host=hunter or guest=hunter) and (guest is not null or ends_at>now())
    order by ends_at desc limit 1 for update;
  if action in ('join','create') then
    if match_row.ends_at>now() then raise exception 'You already have an open duel'; end if;
    if action='create' then
      insert into arena_duels(host) values(hunter) returning * into match_row;
    else
      update arena_duels set guest=hunter, starts_at=now(), ends_at=now()+interval '7 days'
        where id::text=lower(payload->>'code') and guest is null and host<>hunter and ends_at>now()
        returning * into match_row;
      if not found then raise exception 'Invite unavailable or expired'; end if;
    end if;
  elsif action='cancel' then
    delete from arena_duels where id::text=payload->>'code' and host=hunter and guest is null;
    if not found then raise exception 'Refresh to see the latest duel'; end if;
    return null;
  elsif action is distinct from 'list' then raise exception 'Unknown duel action';
  end if;
  if match_row.id is null then return null; end if;
  if match_row.guest is null then
    return jsonb_build_object('code',match_row.id,'state','waiting','until',match_row.ends_at);
  end if;
  rival := case when match_row.host=hunter then match_row.guest else match_row.host end;
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival)
    into mine,theirs from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'state',case when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;
revoke execute on function public.arena_duel(jsonb) from public,anon;
grant execute on function public.arena_duel(jsonb) to authenticated;

-- 20261225_phase26_hunter_art.sql
alter table public.training_preferences add column hunter_art text check(hunter_art in ('male','female'));
create function public.set_hunter_art(art text) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if art is null or art not in ('male','female') then raise exception 'Unknown hunter artwork'; end if;
  insert into training_preferences(user_id,hunter_art) values(auth.uid(),art)
    on conflict(user_id) do update set hunter_art=excluded.hunter_art;
end $$;
revoke execute on function public.set_hunter_art(text) from public,anon;
grant execute on function public.set_hunter_art(text) to authenticated;

-- 20261226_phase27_showcase.sql
alter table public.training_preferences drop constraint training_preferences_hunter_art_check,
  add constraint training_preferences_hunter_art_check check(hunter_art in ('male','female','silver','ember')),
  add column showcase boolean not null default false;
create or replace function public.set_hunter_art(art text) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if art is null or art not in ('male','female','silver','ember') then raise exception 'Unknown hunter artwork'; end if;
  insert into training_preferences(user_id,hunter_art) values(auth.uid(),art)
    on conflict(user_id) do update set hunter_art=excluded.hunter_art;
end $$;
create function public.set_showcase(enabled boolean) returns void language sql security definer
set search_path=public,pg_temp as $$
  insert into training_preferences(user_id,showcase) values(auth.uid(),enabled)
    on conflict(user_id) do update set showcase=excluded.showcase;
$$;
-- Keep the existing directory consent, rank and Stealth checks. Never infer a public portrait from sex.
create view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit from public.hunter_directory d
    join public.training_preferences p on p.user_id=d.id where p.showcase;
revoke all on public.hunter_styles from public,anon,authenticated;
grant select on public.hunter_styles to authenticated;

alter table public.feed_posts add column milestone text;
-- The client provides an owned run ID. Only persist the display label.
create function public.check_milestone() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare label text;
begin
  if tg_op='UPDATE' then
    if new.milestone is distinct from old.milestone or new.user_id<>old.user_id then raise exception 'Immutable achievement'; end if;
    return new;
  end if;
  if new.milestone is null then return new; end if;
  if auth.uid() is distinct from new.user_id or not exists(select from progression_state where user_id=auth.uid() and rank<>'E')
    then raise exception 'Community unavailable'; end if;
  select case when mode='rank' then 'Rank '||target else target||' challenge' end into label
    from arena_runs where id=new.milestone::uuid and user_id=auth.uid() and passed;
  if label is null and exists(select from session_runs where id=new.milestone::uuid and user_id=auth.uid()
    and blocks_done=total_blocks and blocks_done>0) then label:='Workout complete'; end if;
  if label is null then raise exception 'No completed result found'; end if;
  new.milestone:=label;
  return new;
end $$;
create trigger validate_milestone before insert or update on public.feed_posts for each row execute function public.check_milestone();

create function public.check_sticker() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare body text;
begin
  body:=case when tg_table_name='chat_messages' then to_jsonb(new)->>'message' else to_jsonb(new)->>'text' end;
  if body ~ '^:em-[a-z]+:$' and not exists(select from premium_item_ownership
    where user_id=auth.uid() and item_id=trim(both ':' from body)) then raise exception 'Unlock this emote first'; end if;
  return new;
end $$;
create trigger validate_sticker before insert or update of message on public.chat_messages for each row execute function public.check_sticker();
create trigger validate_reaction before insert or update of text on public.feed_comments for each row execute function public.check_sticker();

alter table public.clans add column emblem int check(emblem between 4 and 11);
create function public.set_clan_emblem(icon int) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  update clans set emblem=icon where leader_user_id=auth.uid();
  if not found then raise exception 'Only the clan leader can choose the emblem'; end if;
end $$;
revoke execute on function public.set_showcase(boolean), public.set_clan_emblem(int) from public,anon;
grant execute on function public.set_showcase(boolean), public.set_clan_emblem(int) to authenticated;
-- Change order only. Preserve the goal attached to each movement and the original receipt rules.
create function public.arrange_arena_stages() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare rotation int;
begin
  rotation:=case when new.mode='weekly' then ((new.period-date '2020-01-06')/7)%3
                 when new.target in ('C','S') then 1 when new.target in ('A','SS') then 2 else 0 end;
  if rotation>0 then
    new.movements:=new.movements[rotation+1:3] || new.movements[1:rotation];
    new.goals:=new.goals[rotation+1:3] || new.goals[1:rotation];
  end if;
  return new;
end $$;
create trigger order_arena_stages before insert on public.arena_runs for each row
  when (cardinality(new.movements)=3) execute function public.arrange_arena_stages();

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,
      (array_agg(r.target order by r.finished_at desc) filter(where r.mode='rank'))[1] as rank,
      count(*) filter(where r.finished_at>=date_trunc('month',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as clears,
      count(*) filter(where r.finished_at>=date_trunc('week',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold') limit 1) as sigil,
      p.id=auth.uid() as me
    from arena_runs r join profiles p on r.user_id=p.id
      join training_preferences t on t.user_id=p.id and t.show_results
    where r.passed and not exists(select from skill_equips where user_id=p.id and skill_id='stealth')
    group by p.id,p.name order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

-- 20261227_phase28_integrity.sql
-- Preserve attempted work separately from the number of sets that met their target.
alter table public.session_blocks add column completed_seconds integer,
  add column set_amounts integer[];
alter function public.finalize_session_run(jsonb) rename to finalize_session_v27;
revoke execute on function public.finalize_session_v27(jsonb) from public,anon,authenticated;

create function public.finalize_session_run(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); result jsonb; b jsonb; normalized jsonb:='[]';
  amounts int[]; dose int; volume int; full_sets int; timed boolean;
  total_seconds int:=0; earned int:=0; idx int:=0;
begin
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 32
    then raise exception 'Missing workout blocks'; end if;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    if (b->>'blockIndex')::int is distinct from idx or jsonb_typeof(b->'setAmounts') is distinct from 'array'
       or jsonb_array_length(b->'setAmounts')>20 then raise exception 'Update the app to record sets'; end if;
    amounts:=array(select value::int from jsonb_array_elements_text(b->'setAmounts'));
    timed:=(b->>'targetReps') !~ '^[0-9]+$';
    if timed then
      select sum(m[1]::int * case when lower(m[2])='min' then 60 else 1 end)
        into dose from regexp_matches(b->>'targetReps','([0-9]+)\s*(min|s)\M','gi') m;
    else dose:=(b->>'targetReps')::int; end if;
    if dose is null or dose not between 1 and 7200 or cardinality(amounts) is distinct from (b->>'completedSets')::int
      or cardinality(amounts)>(b->>'targetSets')::int
      or exists(select from unnest(amounts) n where n is null or n not between 0 and dose)
      then raise exception 'Invalid set measurements'; end if;
    select coalesce(sum(n),0),count(*) filter(where n=dose) into volume,full_sets from unnest(amounts) n;
    if (b->>'completedReps')::int is distinct from (case when timed then 0 else volume end)
       or coalesce((b->>'completedSeconds')::int,0)<>(case when timed then volume else 0 end)
       or (b->>'done')::boolean is distinct from (full_sets=(b->>'targetSets')::int)
      then raise exception 'Set totals do not match workout'; end if;
    if timed then total_seconds:=total_seconds+volume; end if;
    earned:=earned+28*full_sets;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets));
    idx:=idx+1;
  end loop;
  if total_seconds>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then raise exception 'Timer exceeds workout duration'; end if;
  result:=finalize_session_v27(jsonb_set(jsonb_set(payload,'{blocks}',normalized),'{session,baseXp}',to_jsonb(earned)));
  update session_blocks s set completed_seconds=coalesce((entry->>'completedSeconds')::int,0),
    set_amounts=array(select value::int from jsonb_array_elements_text(entry->'setAmounts'))
    from jsonb_array_elements(payload->'blocks') entry
    where s.session_run_id=(result->>'sessionRunId')::uuid and s.block_index=(entry->>'blockIndex')::int;
  return result;
end $$;

-- Each camera run starts with three short position cues issued by the database.
-- Check the sampled wrist height relative to the shoulder, in torso lengths.
alter table public.arena_runs add column cues text[], add column presence_at timestamptz;
create function public.issue_presence_cues() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  new.cues:=array(select pose from unnest(array['up','level','down']) pose order by random());
  return new;
end $$;
create trigger issue_presence before insert on public.arena_runs for each row execute function public.issue_presence_cues();

create function public.confirm_presence(payload jsonb) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; packet jsonb; point jsonb; idx int:=0; last_ms int:=-1; ms int; height int; first_ms int;
begin
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.finished_at is not null or r.cues is null or r.presence_at is not null
    or clock_timestamp()>r.started_at+interval '45 seconds'
    or jsonb_array_length(payload->'samples') is distinct from 3 then raise exception 'Restart the camera check'; end if;
  for packet in select value from jsonb_array_elements(payload->'samples') loop
    idx:=idx+1;
    if jsonb_array_length(packet) not between 3 and 12 then raise exception 'Hold the requested position'; end if;
    first_ms:=(packet->0->>0)::int;
    for point in select value from jsonb_array_elements(packet) loop
      ms:=(point->>0)::int; height:=(point->>1)::int;
      if ms is null or height is null or ms<0 or ms<=last_ms or (ms<>first_ms and ms-last_ms not between 75 and 500)
        or not (case r.cues[idx] when 'up' then height between 35 and 250
          when 'level' then abs(height)<=22 else height between -250 and -35 end)
        then raise exception 'Position check failed'; end if;
      last_ms:=ms;
    end loop;
    if ms-first_ms<450 then raise exception 'Hold the requested position'; end if;
  end loop;
  if ms>extract(epoch from clock_timestamp()-r.started_at)*1000+250 then raise exception 'Check timing mismatch'; end if;
  update arena_runs set presence_at=clock_timestamp(),ready_at=clock_timestamp() where id=r.id;
  return true;
end $$;

-- Keep only a digest of the submitted movement trace. An acknowledged retry is idempotent.
create table public.stage_traces (
  fingerprint text primary key, run_id uuid not null references public.arena_runs(id) on delete cascade
);
alter table public.stage_traces enable row level security;
revoke all on public.stage_traces from public,anon,authenticated;
alter function public.submit_arena_stage(jsonb) rename to submit_stage_v27;
revoke execute on function public.submit_stage_v27(jsonb) from public,anon,authenticated;
create function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if idx<=cardinality(r.results) then return submit_stage_v27(payload); end if;
  if coalesce((payload#>>'{frames,0,0}')::int,901)>900 then raise exception 'Camera tracking started too late'; end if;
  result:=submit_stage_v27(payload);
  if (result->'results'->>(idx-1))::int>=r.goals[idx] then
    insert into stage_traces(fingerprint,run_id) values(md5((payload->'frames')::text),r.id)
      on conflict do nothing;
    if not found then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  end if;
  return result;
end $$;
revoke execute on function public.finalize_session_run(jsonb),public.confirm_presence(jsonb),public.submit_arena_stage(jsonb) from public,anon;
grant execute on function public.finalize_session_run(jsonb),public.confirm_presence(jsonb),public.submit_arena_stage(jsonb) to authenticated;

-- Blocking hides feed content and chat in both directions and removes mutual follows.
create table public.hunter_blocks(
  owner_id uuid not null references profiles(id) on delete cascade,
  blocked_id uuid not null references profiles(id) on delete cascade,
  primary key(owner_id,blocked_id), check(owner_id<>blocked_id)
);
create table public.community_reports(
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references profiles(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete cascade,
  kind text not null check(kind in ('post','comment','message')),
  content_id uuid not null, reason text not null check(reason in ('Spam','Harassment','Inappropriate content','Other')),
  excerpt text not null, created_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','removed','dismissed')),
  unique(reporter,kind,content_id)
);
alter table public.hunter_blocks enable row level security;
alter table public.community_reports enable row level security;
revoke all on public.hunter_blocks,public.community_reports from public,anon,authenticated;

create function public.social_blocked(other uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select from hunter_blocks
    where (owner_id=auth.uid() and blocked_id=other) or (blocked_id=auth.uid() and owner_id=other))
$$;
create function public.blocked_hunters() returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name),'[]')
  from hunter_blocks b join profiles p on p.id=b.blocked_id where b.owner_id=auth.uid()
$$;

create policy posts_visible on public.feed_posts as restrictive for select to authenticated
  using (not public.social_blocked(user_id));
create policy discussion_visible on public.feed_comments as restrictive for select to authenticated
  using (not public.social_blocked(user_id) and exists(select from public.feed_posts p where p.id::text=post_id));
create policy discussion_allowed on public.feed_comments as restrictive for insert to authenticated
  with check (exists(select from public.feed_posts p where p.id::text=post_id));
create policy messages_visible on public.chat_messages as restrictive for select to authenticated
  using (not public.social_blocked(sender_id));
create policy follow_allowed on public.social_follows as restrictive for insert to authenticated
  with check(not public.social_blocked(following_user_id));
create policy reactions_allowed on public.feed_reactions as restrictive for insert to authenticated
  with check(exists(select from public.feed_posts p where p.id=post_id));
create policy reactions_visible on public.feed_reactions as restrictive for select to authenticated
  using (not public.social_blocked(user_id) and exists(select from public.feed_posts p where p.id=post_id));

create or replace view public.hunter_directory with (security_barrier=true) as
  select p.id,p.id as user_id,p.name,p.avatar_url,p.display_mode,
    ps.rank,ps.level,ps.xp,ps.strength,ps.speed,ps.stamina,ps.discipline,ps.streak_days,t.tier
  from public.profiles p join public.progression_state ps on ps.user_id=p.id
    join public.trust_badge_state t on t.user_id=p.id
  where p.id=auth.uid() or (
    p.share_game_stats and ps.rank <> 'E' and p.onboarding_completed_at is not null
    and exists (select from public.progression_state viewer where viewer.user_id=auth.uid() and viewer.rank <> 'E')
    and not public.social_blocked(p.id)
    and not exists (select from public.skill_equips where user_id=p.id and skill_id='stealth'));

-- Legacy post_id is text. Keep the foreign key for future replies while tolerating old orphan rows.
alter table public.feed_comments add column parent_post uuid generated always as (case when post_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then post_id::uuid end) stored;
alter table public.feed_comments add constraint comments_parent foreign key(parent_post)
  references public.feed_posts(id) on delete cascade not valid;

create function public.moderate_content(payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid:=auth.uid(); target uuid:=(payload->>'id')::uuid; author uuid;
  action text:=payload->>'action'; kind text:=payload->>'kind'; body text;
begin
  if actor is null or target is null then raise exception 'Missing user or content'; end if;
  if action='unblock' then
    delete from hunter_blocks where owner_id=actor and blocked_id=target;
    return;
  end if;
  if action='block' then
    insert into hunter_blocks values(actor,target) on conflict do nothing;
    delete from social_follows where (follower_user_id=actor and following_user_id=target)
      or (follower_user_id=target and following_user_id=actor);
    return;
  end if;
  if kind='post' then
    select user_id,content into author,body from feed_posts where id=target;
  elsif kind='comment' then
    select c.user_id,c.text into author,body from feed_comments c join feed_posts p on c.post_id=p.id::text
      where c.id=target and (c.user_id=actor or not social_blocked(p.user_id));
  elsif kind='message' then
    select sender_id,message into author,body from chat_messages where id=target
      and (sender_id=actor or can_use_chat(channel_type,channel_id));
  end if;
  if author is null or social_blocked(author) then raise exception 'Content unavailable'; end if;
  if action='delete' and author=actor then
    if kind='post' then delete from feed_posts where id=target and user_id=actor;
    elsif kind='comment' then delete from feed_comments where id=target and user_id=actor;
    else delete from chat_messages where id=target and sender_id=actor; end if;
  elsif action='report' and author<>actor then
    insert into community_reports(reporter,author_id,kind,content_id,reason,excerpt)
      values(actor,author,kind,target,payload->>'reason',left(body,2000))
      on conflict do nothing;
  else raise exception 'Action unavailable'; end if;
end $$;
revoke execute on function public.social_blocked(uuid), public.blocked_hunters(),public.moderate_content(jsonb) from public,anon;
grant execute on function public.social_blocked(uuid), public.blocked_hunters(),public.moderate_content(jsonb) to authenticated;

-- A database administrator can triage the queue without exposing reports in the player API.
create function public.review_community_report(report_id uuid,remove_content boolean)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare r community_reports%rowtype;
begin
  select * into r from community_reports where id=report_id and status='pending' for update;
  if not found or remove_content is null then raise exception 'No pending decision'; end if;
  if remove_content then
    if r.kind='post' then delete from feed_posts where id=r.content_id and user_id=r.author_id;
    elsif r.kind='comment' then delete from feed_comments where id=r.content_id and user_id=r.author_id;
    else delete from chat_messages where id=r.content_id and sender_id=r.author_id; end if;
    update community_reports set status='removed' where kind=r.kind and content_id=r.content_id and status='pending';
  else
    update community_reports set status='dismissed' where id=r.id;
  end if;
end $$;
revoke execute on function public.review_community_report(uuid,boolean) from public,anon,authenticated;

-- 20261228_phase29_arena.sql
-- The existing camera checks, receipt lock and unique daily/weekly rewards apply to every scored mode.
alter table public.arena_runs drop constraint arena_runs_mode_check,
  add constraint arena_runs_mode_check check(mode in ('rank','daily','weekly','raid','survival')),
  add column raid_clan text;
create index arena_finished on public.arena_runs(user_id,finished_at desc,id desc) where finished_at is not null;
create index arena_raid_week on public.arena_runs(raid_clan,period) where mode='raid' and passed;

-- Keep the existing last three stages. Add short opening tests for elite ranks.
create function public.elite_openers() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if new.target='SS' then
    new.movements:=array['squat']||new.movements;
    new.goals:=array[6]||new.goals;
  elsif new.target='SSS' then
    new.movements:=array['push','plank']||new.movements;
    new.goals:=array[3,10]||new.goals;
  end if;
  return new;
end $$;
create trigger z_elite_openers before insert on public.arena_runs for each row
  when (new.mode='rank' and cardinality(new.movements)=3) execute function public.elite_openers();

alter function public.start_arena(text) rename to start_arena_v28;
revoke execute on function public.start_arena_v28(text) from public,anon,authenticated;
create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); player progression_state%rowtype; run arena_runs%rowtype;
  today date:=timezone('Asia/Manila',now())::date;
  moves text[]; goals_v int[]; target_v text; team text;
begin
  select * into player from progression_state where user_id=hunter for update;
  if not found or player.pending_calibration or not exists(select from profiles where id=hunter and onboarding_completed_at is not null)
    then raise exception 'Finish calibration first'; end if;
  if kind='rank' and player.rank='SSS' then
    if (select count(distinct period) from arena_runs where user_id=hunter and mode='weekly' and passed)<3
      then raise exception 'Clear three weekly trials to qualify for Monarch'; end if;
    target_v:='Monarch';
    moves:=array['squat','push','plank','squat','push','plank'];
    goals_v:=array[6,3,10,35,30,75];
  elsif kind='survival' then
    target_v:='Survival';
    moves:=array['squat','push','plank','squat','push','plank','squat','push','plank'];
    goals_v:=array[4,2,8,8,4,15,12,6,25];
  elsif kind='raid' then
    select clan_id into team from clan_members where user_id=hunter;
    if team is null then raise exception 'Join a clan to raid'; end if;
    target_v:='Raid';
    if ((today-date '2020-01-06')/7)%2=0 then
      moves:=array['push','squat','plank']; goals_v:=array[5,10,15];
    else
      moves:=array['plank','squat','push']; goals_v:=array[20,8,5];
    end if;
  else return start_arena_v28(kind); end if;
  if kind<>'rank' and exists(select from arena_runs where user_id=hunter and mode=kind and period=today and passed)
    then raise exception 'Already cleared today. Try practice instead.'; end if;
  delete from arena_runs where user_id=hunter and finished_at is null;
  insert into arena_runs(user_id,mode,target,movements,goals,period,raid_clan)
    values(hunter,kind,target_v,moves,goals_v,today,team) returning * into run;
  return to_jsonb(run);
end $$;

create function public.validate_raid() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not exists(select from clan_members where user_id=new.user_id and clan_id=new.raid_clan)
    or timezone('Asia/Manila',new.finished_at)::date<>new.period then
    raise exception 'Clan or raid day changed. Start a new raid.';
  end if;
  return new;
end $$;
create trigger validate_raid_clear before update of passed on public.arena_runs
  for each row when (new.mode='raid' and new.passed) execute function public.validate_raid();

-- Only expose the current clan's cooperative total and the viewer's own participation.
create function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  hits as (
    select user_id from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),'damage',count(*)*2,'hunters',count(distinct user_id),
    'mine',count(*) filter(where user_id=auth.uid())*2) from hits
$$;

-- Lifetime stats are independent of the page size. Never return camera evidence or other players' attempts.
create function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,finished_at from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
$$;

create function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,finished_at,raid_clan
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), latest as (
    select distinct on (mode) * from history order by mode,finished_at desc,id desc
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
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(*)>=3 and count(distinct a.user_id)>=2
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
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
    'survivalBest',coalesce((select max(cardinality(results)-case when passed then 0 else 1 end) from history where mode='survival'),0)
  )
$$;

-- Inner scorer remains callable only through the phase 28 verification wrapper.
create or replace function public.submit_stage_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null then raise exception 'Attempt ended'; end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if not cleared or idx=cardinality(run.goals) then
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 when 'raid' then 10 when 'survival' then 20 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

-- Phase 28 checks individual sets before calling the training scorer through finalize_session_v27.
-- Keep XP for completed work, but do not add partial attempts together for mission rewards.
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
    select coalesce(session_units, progress * v_goal) into v_units from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    -- Repeating the same easy blocks must never stand in for a complete workout.
    v_units := case
      when v_daily then greatest(coalesce(v_units,0),v_completion_ratio)
      when v_completed then least(v_goal,coalesce(v_units,0)+1)
      else coalesce(v_units,0)
    end;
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
    'missionProgress',v_progress,'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- Page before joining identities. Cursor uses both timestamp and ID so ties are stable.
create index feed_page_order on public.feed_posts(created_at desc,id desc);
create index feed_discussion_order on public.feed_comments(parent_post,created_at desc,id desc);
create function public.feed_page(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  with page as (
    select p.* from feed_posts p where
      (payload->>'id' is null or (p.created_at,p.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
      and case payload->>'filter'
        when 'following' then exists(select from social_follows where follower_user_id=auth.uid() and following_user_id=p.user_id)
        when 'mine' then p.user_id=auth.uid()
        when 'clan' then p.is_clan
        when 'public' then not p.is_clan and p.user_id<>auth.uid()
        when 'all' then true else false end
    order by p.created_at desc,p.id desc limit 13
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object(
    'comments_count',(select count(*) from feed_comments where parent_post=p.id),
    'liked',exists(select from feed_reactions where post_id=p.id and user_id=auth.uid())
  ) order by p.created_at desc,p.id desc),'[]') from page p
$$;
create function public.discussion_page(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id desc),'[]') from (
    select id,post_id,user_id,hunter_name,rank_key,text,created_at from feed_comments
    where parent_post=(payload->>'post_id')::uuid and
      (payload->>'id' is null or (created_at,id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
    order by created_at desc,id desc limit 21
  ) r
$$;
create function public.profile_likes(hunter uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('total',(select count(*) from feed_reactions r join feed_posts p on p.id=r.post_id where p.user_id=hunter),
    'recent',coalesce((select jsonb_agg(to_jsonb(t) order by created_at desc) from (
      select r.post_id,r.user_id,r.created_at,left(p.content,35) content from feed_reactions r join feed_posts p on p.id=r.post_id
        where p.user_id=hunter order by r.created_at desc limit 50
    ) t),'[]'))
$$;

revoke execute on function public.start_arena(text),public.arena_journal(),public.attempt_page(jsonb),public.raid_progress(),
 public.feed_page(jsonb),public.discussion_page(jsonb),public.profile_likes(uuid) from public,anon;
grant execute on function public.start_arena(text),public.arena_journal(),public.attempt_page(jsonb),public.raid_progress(),
 public.feed_page(jsonb),public.discussion_page(jsonb),public.profile_likes(uuid) to authenticated;

-- 20261229_phase30_training_history.sql
create index session_activity_date on public.session_runs(user_id,created_at desc,id desc);

-- Return daily totals for one calendar month plus the six preceding days for the chart.
-- Count recorded partial effort, but keep empty starts off the calendar.
create function public.training_month(period date) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with bounds as (
    select date_trunc('month',period::timestamp) as first_day
  ), totals as (
    select timezone('Asia/Manila',r.created_at)::date as day, count(*) as sessions,
      sum(r.awarded_xp) as xp, sum(r.elapsed_seconds) as seconds,
      count(*) filter(where r.blocks_done=r.total_blocks and r.total_blocks>0) as completed
    from session_runs r cross join bounds
    where r.user_id=auth.uid()
      and r.created_at >= (first_day - interval '6 days') at time zone 'Asia/Manila'
      and r.created_at < (first_day + interval '1 month') at time zone 'Asia/Manila'
      and (r.blocks_done>0 or exists(select from session_blocks b where b.session_run_id=r.id and 0<any(b.set_amounts)))
    group by 1
  )
  select jsonb_build_object(
    'first', (select timezone('Asia/Manila',r.created_at)::date from session_runs r
      where r.user_id=auth.uid() and (r.blocks_done>0 or exists(select from session_blocks b
        where b.session_run_id=r.id and 0<any(b.set_amounts)))
      order by r.created_at,r.id limit 1),
    'days',coalesce((select jsonb_object_agg(day,to_jsonb(t)-'day') from totals t),'{}')
  )
$$;

create function public.training_day(payload jsonb) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with page as (
    select r.id,r.created_at,r.mission_title,r.awarded_xp,r.elapsed_seconds,r.blocks_done,r.total_blocks
    from session_runs r where r.user_id=auth.uid()
      and r.created_at >= (payload->>'day')::date::timestamp at time zone 'Asia/Manila'
      and r.created_at < ((payload->>'day')::date+1)::timestamp at time zone 'Asia/Manila'
      and (payload->>'id' is null or (r.created_at,r.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
      and (r.blocks_done>0 or exists(select from session_blocks b where b.session_run_id=r.id and 0<any(b.set_amounts)))
    order by r.created_at desc,r.id desc limit 11
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('blocks',(
    select coalesce(jsonb_agg(jsonb_build_object(
      'name',b.exercise_name,'target',b.target_reps,'sets',b.target_sets,'amounts',b.set_amounts,'done',b.done
    ) order by b.block_index),'[]') from session_blocks b where b.session_run_id=p.id
  )) order by p.created_at desc,p.id desc),'[]') from page p
$$;
revoke execute on function public.training_month(date),public.training_day(jsonb) from public,anon;
grant execute on function public.training_month(date),public.training_day(jsonb) to authenticated;

-- Update a single area as one transaction, preserving other active preferences.
create function public.set_movement_limit(area_key text,enabled boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare hunter uuid:=auth.uid(); label text;
begin
  label:=case area_key when 'upper-body' then 'Upper body' when 'lower-body' then 'Lower body'
    when 'core-back' then 'Core and back' when 'general-fatigue' then 'General fatigue' end;
  if label is null or enabled is null then raise exception 'Unknown movement restriction'; end if;
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in first'; end if;
  update movement_restrictions set cleared_at=now() where user_id=hunter and area=area_key and cleared_at is null;
  if enabled then
    insert into movement_restrictions(user_id,area,description,reported_at) values(hunter,area_key,label,now());
  end if;
  return jsonb_build_object('area',area_key,'reportedAt',now(),'description',label);
end $$;

-- The same matches as the training movement filter. Fixed exams cannot swap stages.
create function public.check_trial_movements() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if exists(select from movement_restrictions r where r.user_id=new.user_id and r.cleared_at is null
    and r.reported_at>now()-interval '14 days' and (
      (r.area='upper-body' and new.movements && array['push','plank']) or
      (r.area='lower-body' and 'squat'=any(new.movements)) or
      (r.area='core-back' and 'plank'=any(new.movements))
    )) then raise exception 'Trial conflicts with your movement restrictions. Review them in Training.'; end if;
  return new;
end $$;
create trigger zz_trial_movements before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.check_trial_movements();
revoke execute on function public.set_movement_limit(text,boolean) from public,anon;
grant execute on function public.set_movement_limit(text,boolean) to authenticated;

-- 20261230_phase31_recovery.sql
-- Only server-side session and recovery transactions may change the fatigue meter.
alter function public.recover_fatigue_state() security definer;
alter function public.recover_fatigue_state() set search_path=public,pg_temp;
revoke execute on function public.recover_fatigue_state() from public,anon;
revoke update on public.fatigue_state from public,authenticated,anon;
create table public.recovery_entries(
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  kind text not null check(kind in ('rest','sleep')),
  choice text not null,
  reduction integer not null check(reduction between 0 and 18),
  primary key(user_id,day,kind)
);
alter table public.recovery_entries enable row level security;
revoke all on public.recovery_entries from public,anon,authenticated;

create function public.recovery_today() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_object_agg(kind,jsonb_build_object('choice',choice,'reduction',reduction)),'{}')
    from recovery_entries where user_id=auth.uid() and day=timezone('Asia/Manila',now())::date
$$;

create function public.log_recovery(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  entry text:=payload->>'kind'; selection text:=payload->>'choice'; previous text;
  hours numeric; reduction_v int; before_v int; next_v int;
begin
  perform 1 from fatigue_state where user_id=hunter for update;
  if not found then raise exception 'Sign in first'; end if;
  if (payload->>'day')::date is distinct from today then raise exception 'Day changed. Reopen recovery.'; end if;
  select choice into previous from recovery_entries where user_id=hunter and day=today and kind=entry;
  if found then
    if previous is distinct from selection then raise exception 'Already logged today. Check recovery.'; end if;
    return recovery_today();
  end if;
  if entry='sleep' then
    if selection is null or selection not in ('4','5.5','8','10') then raise exception 'Invalid sleep selection'; end if;
    hours:=selection::numeric;
    reduction_v:=case when hours=8 then 16 when hours>=5 then 10 else 4 end;
  elsif entry='rest' then
    reduction_v:=case selection when 'active-recovery' then 14 when 'passive-rest' then 10 when 'full-rest' then 18 end;
  end if;
  if reduction_v is null then raise exception 'Invalid recovery selection'; end if;
  before_v:=(recover_fatigue_state()->>'fatigueValue')::int;
  next_v:=greatest(0,before_v-reduction_v);
  if entry='sleep' then
    insert into sleep_sessions(user_id,started_at,ended_at,duration_minutes,source)
      values(hunter,now()-hours*interval '1 hour',now(),(hours*60)::int,'manual');
  end if;
  update fatigue_state set fatigue_value=next_v,fatigue_state=sysfit_fatigue_state_for_value(next_v),
    recovery_speed=sysfit_fatigue_recovery_for_value(next_v),last_sleep_hours=coalesce(hours,last_sleep_hours),
    last_sleep_quality=case when hours is null then last_sleep_quality when hours=8 then 'optimal'
      when hours>=5 then 'normal' else 'low' end where user_id=hunter;
  insert into recovery_entries values(hunter,today,entry,selection,before_v-next_v);
  return recovery_today();
end $$;
revoke execute on function public.log_recovery(jsonb),public.recovery_today() from public,anon;
grant execute on function public.log_recovery(jsonb),public.recovery_today() to authenticated;

-- 20261231_phase32_gameplay.sql
-- A partial session can still earn training XP. Only completions extend a streak.
create function public.require_streak_completion() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.total_sessions_completed=old.total_sessions_completed then
    new.last_session_date:=old.last_session_date;
    new.streak_days:=old.streak_days;
    new.just_right_streak:=old.just_right_streak;
  end if;
  return new;
end $$;
create trigger check_streak_completion before update of total_sessions_completed on public.progression_state
  for each row execute function public.require_streak_completion();

-- Keep closed results under the original rules. New matches share the same
-- seven resets and one weekly opening, even if one hunter already played today.
alter table public.arena_duels add column cancelled boolean not null default false,
  add column shared_resets boolean not null default false;
update public.arena_duels d set cancelled=true where ends_at>now() and exists (
  select from public.hunter_blocks b where (b.owner_id,b.blocked_id) in ((d.host,d.guest),(d.guest,d.host))
);
create function public.stop_blocked_duel() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  update arena_duels set cancelled=true where ends_at>now()
    and (host,guest) in ((new.owner_id,new.blocked_id),(new.blocked_id,new.owner_id));
  return new;
end $$;
create trigger stop_blocked_duel after insert on public.hunter_blocks
  for each row execute function public.stop_blocked_duel();

create or replace function public.arena_duel(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid := auth.uid();
  action text := payload->>'action';
  match_row arena_duels%rowtype;
  rival uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  mine int;
  theirs int;
  daily_done boolean;
  weekly_done boolean;
  weekly_at timestamptz;
begin
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in to compete'; end if;
  select * into match_row from arena_duels
    where not cancelled and (host=hunter or guest=hunter)
      and (guest is null or not social_blocked(case when host=hunter then guest else host end)) and (guest is not null or ends_at>now())
    order by ends_at desc limit 1 for update;
  if action in ('join','create') then
    if match_row.ends_at>now() then raise exception 'You already have an open duel'; end if;
    if action='create' then
      insert into arena_duels(host) values(hunter) returning * into match_row;
    else
      update arena_duels set guest=hunter, shared_resets=true, starts_at=opens, ends_at=opens+interval '7 days'
        where id::text=lower(payload->>'code') and guest is null and host<>hunter and not social_blocked(host) and ends_at>now()
        returning * into match_row;
      if not found then raise exception 'Invite unavailable or expired'; end if;
    end if;
  elsif action='cancel' then
    delete from arena_duels where id::text=payload->>'code' and host=hunter and guest is null;
    if not found then raise exception 'Refresh to see the latest duel'; end if;
    return null;
  elsif action is distinct from 'list' then raise exception 'Unknown duel action';
  end if;
  if match_row.id is null then return null; end if;
  if match_row.guest is null then
    return jsonb_build_object('code',match_row.id,'state','waiting','until',match_row.ends_at);
  end if;
  rival := case when match_row.host=hunter then match_row.guest else match_row.host end;
  weekly_at:=date_trunc('week',timezone('Asia/Manila',match_row.starts_at)+interval '6 days') at time zone 'Asia/Manila';
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival),
    count(*) filter(where user_id=hunter and mode='daily' and period=timezone('Asia/Manila',now())::date)>0,
    count(*) filter(where user_id=hunter and mode='weekly')>0
    into mine,theirs,daily_done,weekly_done from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and (not match_row.shared_resets or period between timezone('Asia/Manila',match_row.starts_at)::date
        and timezone('Asia/Manila',match_row.ends_at)::date-1)
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'nextReset',opens,'weeklyOpen',weekly_at<=now(),'weeklyAt',weekly_at,'weeklyDone',weekly_done,'dailyDone',daily_done,
    'startsAt',match_row.starts_at,'sharedResets',match_row.shared_resets,
    'state',case when match_row.starts_at>now() then 'scheduled' when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,
      (array_agg(r.target order by r.finished_at desc) filter(where r.mode='rank'))[1] as rank,
      count(*) filter(where r.finished_at>=date_trunc('month',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as clears,
      count(*) filter(where r.finished_at>=date_trunc('week',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold') limit 1) as sigil,
      p.id=auth.uid() as me
    from arena_runs r join profiles p on r.user_id=p.id
      join training_preferences t on t.user_id=p.id and t.show_results
    where r.passed and not social_blocked(p.id) and not exists(select from skill_equips where user_id=p.id and skill_id='stealth')
    group by p.id,p.name order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

-- Keep completed stages when the player leaves or starts a replacement run.
alter table public.arena_runs add column interrupted boolean not null default false;
alter function public.start_arena(text) rename to start_arena_v31;
revoke execute on function public.start_arena_v31(text) from public,anon,authenticated;
create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where user_id=auth.uid() and finished_at is null;
  return start_arena_v31(kind);
end $$;
create function public.interrupt_arena(run_id uuid) returns void language sql security definer
set search_path=public,pg_temp as $$
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where id=run_id and user_id=auth.uid() and finished_at is null
$$;
revoke execute on function public.start_arena(text), public.interrupt_arena(uuid) from public,anon;
grant execute on function public.start_arena(text), public.interrupt_arena(uuid) to authenticated;

create or replace function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
$$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,raid_clan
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
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(*)>=3 and count(distinct a.user_id)>=2
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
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
    'survivalBest',coalesce((select max(cardinality(results)-case when passed or interrupted then 0 else 1 end) from history where mode='survival'),0)
  )
$$;

-- Canonical blocks from the prescription builder. Each variant references
-- its warm-up, main exercise pool and cool-down by zero-based index.
-- Entry = [movement, phase, base target, rest seconds, base sets at builder tier].
create table public.training_catalog (
  workout text primary key, exercises jsonb not null, variants jsonb not null
);
create table public.training_moves (
  movement text primary key, limits text[] not null, alternatives jsonb not null
);
revoke all on public.training_catalog,public.training_moves from public,anon,authenticated;
alter table public.training_catalog enable row level security;
alter table public.training_moves enable row level security;
insert into public.training_catalog values
('upper-body','[
  ["Dynamic upper-body warm-up","warm-up","60s",0,1],
  ["Push-ups","main","12",60,3],
  ["Superman holds","main","30s",45,3],
  ["Pike push-ups","main","10",60,3],
  ["Prone Y raises","main","10",60,3],
  ["Close-grip push-ups","main","12",45,3],
  ["Shoulder taps","main","10",45,3],
  ["Upper-body cool-down stretch","cool-down","75s",0,1],
  ["Diamond push-ups","main","8",50,3],
  ["Shoulder taps","main","20",45,3],
  ["Shoulder taps","main","12",45,3],
  ["Band pull-apart","main","15",45,3],
  ["Resistance band rows","main","10",60,3],
  ["Band bicep curls","main","10",45,3],
  ["Resistance band rows","main","12",45,3],
  ["Band bicep curls","main","12",45,3],
  ["Floor press","main","10",60,3],
  ["Overhead press","main","8",60,3],
  ["Dumbbell rows","main","10",60,3],
  ["Hammer curls","main","10",45,3],
  ["Floor press","main","10",50,3],
  ["Arnold press","main","10",45,3],
  ["Hammer curls","main","12",45,3],
  ["Arnold press","main","10",60,3],
  ["Pull-ups","main","8",60,3],
  ["Chin-up negatives","main","10",45,3],
  ["Chin-up negatives","main","12",45,3],
  ["Tricep dips","main","12",45,3],
  ["Dumbbell bench press","main","10",60,3],
  ["Push-ups","main","10",60,3],
  ["Barbell overhead press","main","8",60,3],
  ["Barbell rows","main","10",60,3],
  ["Barbell overhead press","main","10",60,3],
  ["Barbell bench press","main","10",60,3],
  ["Cable chest press","main","10",60,3],
  ["Cable face pulls","main","15",45,3],
  ["Cable shoulder press","main","8",60,3],
  ["Seated cable rows","main","10",60,3],
  ["Cable curls","main","10",45,3],
  ["Cable fly","main","10",50,3],
  ["Lat pulldown","main","12",45,3],
  ["Cable lateral raise","main","10",45,3],
  ["Cable curls","main","12",45,3],
  ["Cable tricep pressdown","main","10",50,3],
  ["Cable shoulder press","main","10",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,1,5,8,3,4,6,7],[0,4,2,6,3,1,5,7],[0,3,9,2,1,4,5,7],[0,10,5,8,3,4,1,7],[0,1,11,3,12,5,13,7],[0,1,5,8,3,12,13,7],[0,12,14,13,3,1,5,7],[0,3,9,11,1,12,5,7],[0,15,5,8,3,12,1,7],[0,16,2,17,18,5,19,7],[0,16,5,20,17,18,19,7],[0,18,2,19,17,16,5,7],[0,17,21,2,16,18,5,7],[0,22,5,20,23,18,16,7],[0,16,11,17,18,5,13,7],[0,16,5,20,17,18,13,7],[0,18,14,13,17,16,5,7],[0,17,21,11,16,18,5,7],[0,15,5,20,23,18,16,7],[0,1,2,3,24,5,25,7],[0,1,5,8,3,24,25,7],[0,25,24,2,3,1,5,7],[0,3,9,2,1,24,5,7],[0,26,5,8,3,24,1,7],[0,1,11,3,24,5,13,7],[0,1,5,8,3,24,13,7],[0,14,24,13,3,1,5,7],[0,3,9,11,1,24,5,7],[0,15,5,8,3,24,1,7],[0,1,2,3,4,27,6,7],[0,1,27,8,3,4,6,7],[0,4,2,6,3,1,27,7],[0,3,9,2,1,4,27,7],[0,10,27,8,3,4,1,7],[0,1,11,3,12,27,13,7],[0,1,27,8,3,12,13,7],[0,12,14,13,3,1,27,7],[0,3,9,11,1,12,27,7],[0,15,27,8,3,12,1,7],[0,28,2,17,18,27,19,7],[0,28,27,20,17,18,19,7],[0,18,2,19,17,28,27,7],[0,17,21,2,28,18,27,7],[0,22,27,20,23,18,28,7],[0,28,11,17,18,27,13,7],[0,28,27,20,17,18,13,7],[0,18,14,13,17,28,27,7],[0,17,21,11,28,18,27,7],[0,15,27,20,23,18,28,7],[0,1,2,3,24,27,25,7],[0,1,27,8,3,24,25,7],[0,25,24,2,3,1,27,7],[0,3,9,2,1,24,27,7],[0,26,27,8,3,24,1,7],[0,1,11,3,24,27,13,7],[0,1,27,8,3,24,13,7],[0,14,24,13,3,1,27,7],[0,3,9,11,1,24,27,7],[0,15,27,8,3,24,1,7],[0,29,2,30,31,5,6,7],[0,1,5,8,30,31,6,7],[0,31,2,6,30,1,5,7],[0,30,9,2,1,31,5,7],[0,10,5,8,32,31,1,7],[0,29,11,30,31,5,13,7],[0,1,5,8,30,31,13,7],[0,31,14,13,30,1,5,7],[0,30,9,11,1,31,5,7],[0,15,5,8,32,31,1,7],[0,16,2,30,31,5,19,7],[0,16,5,20,30,31,19,7],[0,31,2,19,30,16,5,7],[0,30,21,2,16,31,5,7],[0,22,5,20,23,31,16,7],[0,16,11,30,31,5,13,7],[0,16,5,20,30,31,13,7],[0,31,14,13,30,16,5,7],[0,30,21,11,16,31,5,7],[0,15,5,20,23,31,16,7],[0,29,2,30,31,5,25,7],[0,1,5,8,30,31,25,7],[0,31,2,25,30,1,5,7],[0,26,5,8,32,31,1,7],[0,33,2,30,31,27,6,7],[0,33,27,8,30,31,6,7],[0,31,2,6,30,33,27,7],[0,30,9,2,33,31,27,7],[0,10,27,8,32,31,33,7],[0,33,11,30,31,27,13,7],[0,33,27,8,30,31,13,7],[0,31,14,13,30,33,27,7],[0,30,9,11,33,31,27,7],[0,15,27,8,32,31,33,7],[0,33,2,30,31,27,19,7],[0,33,27,20,30,31,19,7],[0,31,2,19,30,33,27,7],[0,30,21,2,33,31,27,7],[0,22,27,20,23,31,33,7],[0,33,27,20,30,31,13,7],[0,30,21,11,33,31,27,7],[0,15,27,20,23,31,33,7],[0,33,2,30,31,27,25,7],[0,33,27,8,30,31,25,7],[0,31,2,25,30,33,27,7],[0,26,27,8,32,31,33,7],[0,34,35,36,37,5,38,7],[0,34,5,39,36,37,38,7],[0,37,40,38,36,34,5,7],[0,36,41,35,34,37,5,7],[0,42,5,43,44,37,34,7],[0,34,11,36,37,5,38,7],[0,37,14,38,36,34,5,7],[0,36,41,11,34,37,5,7],[0,16,35,17,37,5,38,7],[0,16,5,20,17,37,38,7],[0,37,40,38,17,16,5,7],[0,17,21,35,16,37,5,7],[0,42,5,20,23,37,16,7],[0,16,11,17,37,5,38,7],[0,37,14,38,17,16,5,7],[0,17,21,11,16,37,5,7],[0,34,35,36,37,27,38,7],[0,34,27,39,36,37,38,7],[0,37,40,38,36,34,27,7],[0,36,41,35,34,37,27,7],[0,42,27,43,44,37,34,7],[0,34,11,36,37,27,38,7],[0,37,14,38,36,34,27,7],[0,36,41,11,34,37,27,7],[0,28,35,17,37,27,38,7],[0,28,27,20,17,37,38,7],[0,37,40,38,17,28,27,7],[0,17,21,35,28,37,27,7],[0,42,27,20,23,37,28,7],[0,28,11,17,37,27,38,7],[0,37,14,38,17,28,27,7],[0,17,21,11,28,37,27,7],[0,34,35,30,37,5,38,7],[0,34,5,39,30,37,38,7],[0,37,40,38,30,34,5,7],[0,30,41,35,34,37,5,7],[0,42,5,43,32,37,34,7],[0,34,11,30,37,5,38,7],[0,37,14,38,30,34,5,7],[0,30,41,11,34,37,5,7],[0,16,35,30,37,5,38,7],[0,16,5,20,30,37,38,7],[0,37,40,38,30,16,5,7],[0,30,21,35,16,37,5,7],[0,16,11,30,37,5,38,7],[0,37,14,38,30,16,5,7],[0,30,21,11,16,37,5,7],[0,33,35,30,37,27,38,7],[0,33,27,39,30,37,38,7],[0,37,40,38,30,33,27,7],[0,30,41,35,33,37,27,7],[0,42,27,43,32,37,33,7],[0,33,11,30,37,27,38,7],[0,37,14,38,30,33,27,7],[0,30,41,11,33,37,27,7],[0,33,27,20,30,37,38,7],[0,30,21,35,33,37,27,7],[0,42,27,20,23,37,33,7],[0,30,21,11,33,37,27,7]]'),
('lower-body','[
  ["Leg swings","warm-up","30s",0,1],
  ["Bodyweight squats","main","15",60,3],
  ["Single-leg deadlifts","main","12",60,3],
  ["Reverse lunges","main","12",60,3],
  ["Glute bridges","main","15",45,3],
  ["Calf raises","main","20",30,3],
  ["Wall sit","main","30s",45,3],
  ["Standing quad stretch","cool-down","45s",0,1],
  ["Reverse lunges","main","12",45,3],
  ["Hip hinge reach","main","10",50,3],
  ["Bodyweight squats","main","15",45,3],
  ["Donkey kicks","main","14",30,3],
  ["Single-leg calf raises","main","12",30,3],
  ["Goblet squats","main","15",60,3],
  ["Romanian deadlifts","main","12",60,3],
  ["Step-ups","main","12",45,3],
  ["Good mornings","main","12",50,3],
  ["Hip thrusts","main","12",45,3],
  ["Kettlebell goblet squats","main","15",60,3],
  ["Kettlebell deadlifts","main","12",60,3],
  ["Back squats","main","15",60,3],
  ["Leg press","main","15",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,1,8,3,6,4,5,7],[0,2,4,3,9,5,6,7],[0,4,3,10,11,5,6,7],[0,5,12,8,1,4,6,7],[0,13,14,3,4,5,6,7],[0,13,8,3,6,4,5,7],[0,14,4,3,9,5,6,7],[0,5,12,8,13,4,6,7],[0,1,15,3,6,4,5,7],[0,5,12,15,1,4,6,7],[0,13,15,3,6,4,5,7],[0,5,12,15,13,4,6,7],[0,1,14,3,4,5,6,7],[0,14,4,3,16,5,6,7],[0,17,3,10,11,5,6,7],[0,18,19,3,4,5,6,7],[0,18,8,3,6,4,5,7],[0,19,4,3,9,5,6,7],[0,5,12,8,18,4,6,7],[0,18,15,3,6,4,5,7],[0,5,12,15,18,4,6,7],[0,18,14,3,4,5,6,7],[0,20,14,3,4,5,6,7],[0,20,8,3,6,4,5,7],[0,5,12,8,20,4,6,7],[0,20,15,3,6,4,5,7],[0,5,12,15,20,4,6,7],[0,21,2,3,4,5,6,7],[0,8,21,3,6,4,5,7],[0,5,12,8,21,4,6,7],[0,15,21,3,6,4,5,7],[0,5,12,15,21,4,6,7],[0,21,14,3,4,5,6,7]]'),
('full-body','[
  ["World''s greatest stretch","warm-up","5",0,1],
  ["Burpees","main","8",60,3],
  ["Push-ups","main","12",45,3],
  ["Bodyweight squats","main","15",45,3],
  ["Plank","main","30s",30,3],
  ["Superman holds","main","30s",60,3],
  ["Mountain climbers","main","30s",30,3],
  ["Deep breathing","cool-down","2 min",0,1],
  ["Bodyweight squats","main","15",60,3],
  ["Prone Y raises","main","10",60,3],
  ["Reverse lunges","main","12",60,3],
  ["Burpees","main","8",45,3],
  ["Mountain climbers","main","30s",20,3],
  ["Jumping jacks","main","45s",20,3],
  ["Push-ups","main","12",30,3],
  ["Bodyweight squats","main","18",30,3],
  ["Plank","main","30s",20,3],
  ["Jump squats","main","10",60,3],
  ["High knees","main","30s",30,3],
  ["Reverse lunges","main","10",45,3],
  ["Push-ups","main","10",45,3],
  ["Dumbbell thrusters","main","10",60,3],
  ["Dumbbell rows","main","10",60,3],
  ["Romanian deadlifts","main","12",60,3],
  ["Dumbbell thrusters","main","10",45,3],
  ["Dumbbell thrusters","main","8",60,3],
  ["Push press","main","8",60,3],
  ["Barbell thrusters","main","10",60,3],
  ["Barbell thrusters","main","10",45,3],
  ["Barbell thrusters","main","8",60,3],
  ["Cable rows","main","10",60,3],
  ["Kettlebell swings","main","14",60,3],
  ["Kettlebell swings","main","10",60,3],
  ["Kettlebell swings","main","16",45,3],
  ["Kettlebell swings","main","8",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,8,2,9,10,4,6,7],[0,11,12,13,14,15,16,7],[0,17,1,18,19,20,4,7],[0,21,2,3,4,22,6,7],[0,21,2,22,23,4,6,7],[0,24,12,13,14,15,16,7],[0,25,26,18,19,20,4,7],[0,27,2,3,4,5,6,7],[0,27,2,9,23,4,6,7],[0,28,12,13,14,15,16,7],[0,29,26,18,19,20,4,7],[0,27,2,3,4,22,6,7],[0,27,2,22,23,4,6,7],[0,1,2,3,4,30,6,7],[0,8,2,30,10,4,6,7],[0,21,2,3,4,30,6,7],[0,21,2,30,23,4,6,7],[0,27,2,3,4,30,6,7],[0,27,2,30,23,4,6,7],[0,31,2,3,4,5,6,7],[0,32,2,9,23,4,6,7],[0,33,12,13,14,15,16,7],[0,34,1,18,19,20,4,7],[0,31,2,3,4,30,6,7],[0,32,2,30,23,4,6,7]]'),
('core-stability','[
  ["Cat-cow stretch","warm-up","30s",0,1],
  ["Plank","main","30s",30,3],
  ["Dead bugs","main","12",30,3],
  ["Bird dogs","main","10",30,3],
  ["Bicycle crunches","main","20",30,3],
  ["Side plank","main","20s",30,3],
  ["Bodyweight brace hold","main","20s",30,3],
  ["Child''s pose breathing","cool-down","45s",0,1],
  ["Single-arm carry march","main","30s",30,3],
  ["Hollow hold","main","20s",30,3],
  ["Single-leg deadlift reach","main","10",30,3],
  ["Pallof press iso","main","20s",30,3],
  ["Cable Pallof press","main","20s",30,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,6,3,8,5,2,1,7],[0,1,9,2,6,5,3,7],[0,3,2,5,10,6,1,7],[0,1,2,3,4,5,11,7],[0,11,3,8,5,2,1,7],[0,1,9,2,11,5,3,7],[0,3,2,5,10,11,1,7],[0,1,2,3,4,5,12,7],[0,12,3,8,5,2,1,7],[0,1,9,2,12,5,3,7],[0,3,2,5,10,12,1,7]]'),
('cardio-endurance','[
  ["Warm-up walk","warm-up","3 min",0,1],
  ["Run intervals","main","60s run / 60s walk",0,3],
  ["High knees","main","30s",30,3],
  ["Jumping jacks","main","45s",30,3],
  ["Bodyweight squats","main","15",30,3],
  ["Cool-down walk","cool-down","3 min",0,1],
  ["Steady jog","main","4 min",0,3],
  ["Marching reset","main","45s",15,3],
  ["Reverse lunges","main","12",30,3],
  ["Brisk walk","main","3 min",0,3],
  ["Run intervals","main","30s sprint / 60s walk",0,3],
  ["High knees","main","30s",20,3],
  ["Burpees","main","8",30,3],
  ["Jumping jacks","main","45s",20,3],
  ["EMOM push pace","main","60s",0,3],
  ["Bodyweight squats","main","15",20,3],
  ["Mountain climbers","main","30s",20,3],
  ["Step-ups","main","12",30,3],
  ["Treadmill intervals","main","60s run / 60s walk",0,3],
  ["Treadmill steady run","main","4 min",0,3],
  ["Treadmill intervals","main","30s sprint / 60s walk",0,3],
  ["Bike intervals","main","60s hard / 60s easy",0,3],
  ["Stationary bike ride","main","4 min",0,3],
  ["Bike intervals","main","30s sprint / 60s easy",0,3]
]',
 '[[0,1,2,3,4,5],[0,6,7,8,9,5],[0,10,11,12,13,5],[0,14,15,11,16,5],[0,6,7,17,9,5],[0,18,2,3,4,5],[0,19,7,8,9,5],[0,20,11,12,13,5],[0,19,7,17,9,5],[0,21,2,3,4,5],[0,22,7,8,9,5],[0,23,11,12,13,5],[0,22,7,17,9,5]]'),
('mobility-recovery','[
  ["Gentle mobility warm-up","warm-up","45s",0,1],
  ["World''s greatest stretch","main","8",0,1],
  ["Hip 90/90 stretch","main","45s",0,1],
  ["Thoracic rotation","main","10",0,1],
  ["Foam roll (or self-massage)","main","60s",0,1],
  ["Deep breathing","main","2 min",0,1],
  ["Deep breathing reset","cool-down","90s",0,1],
  ["Hamstring floss","main","45s",0,1],
  ["Ankle rocks","main","12",0,1],
  ["Figure-four stretch","main","45s",0,1],
  ["Chest opener stretch","main","45s",0,1],
  ["Shoulder CARs","main","8",0,1],
  ["Wall slides","main","12",0,1],
  ["Cat-cow stretch","main","60s",0,1],
  ["Child''s pose breathing","main","60s",0,1],
  ["Box breathing","main","2 min",0,1],
  ["Thoracic rotation","main","8",0,1]
]',
 '[[0,1,2,3,4,5,6],[0,2,7,8,9,5,6],[0,3,10,11,12,13,5,6],[0,14,15,16,2,5,6]]');

-- Return protocol has fixed targets independent of adaptation.
insert into public.training_catalog values ('return', '[
  ["Cat-cow stretch","warm-up","60s",0,1],
  ["World''s greatest stretch","main","6",0,1],
  ["Bodyweight squats","main","10",45,2],
  ["Wall push-ups","main","12",45,2],
  ["Hip 90/90 stretch","main","45s",0,1],
  ["Deep breathing","cool-down","2 min",0,1]
]', '[[0,1,2,3,4,5]]');

-- Reviewed alternatives and restriction tags shared by all variants.
insert into public.training_moves values
  ('Dynamic upper-body warm-up','{}','[]'),
  ('Push-ups','{upper-body}','[["Knee push-ups",8],["Incline push-ups",8,"bench"]]'),
  ('Superman holds','{upper-body,core-back}','[]'),
  ('Pike push-ups','{upper-body}','[["Push-ups",8],["Incline push-ups",8,"bench"]]'),
  ('Prone Y raises','{}','[]'),
  ('Close-grip push-ups','{upper-body}','[]'),
  ('Shoulder taps','{upper-body}','[]'),
  ('Upper-body cool-down stretch','{}','[]'),
  ('Diamond push-ups','{upper-body}','[]'),
  ('Band pull-apart','{upper-body}','[]'),
  ('Resistance band rows','{upper-body}','[]'),
  ('Band bicep curls','{upper-body}','[]'),
  ('Floor press','{upper-body}','[]'),
  ('Overhead press','{upper-body}','[["Pike push-ups",6],["Arnold press (lighter)",8,"dumbbells"]]'),
  ('Dumbbell rows','{upper-body}','[["Superman holds","20s"],["Resistance band rows",10,"resistance-bands"]]'),
  ('Hammer curls','{upper-body}','[]'),
  ('Arnold press','{upper-body}','[]'),
  ('Pull-ups','{upper-body}','[]'),
  ('Chin-up negatives','{upper-body}','[["Band-assisted rows",8,"resistance-bands"],["Dumbbell rows",8,"dumbbells"]]'),
  ('Tricep dips','{upper-body}','[["Tricep push-downs (band)",8,"resistance-bands"],["Diamond push-ups",5]]'),
  ('Dumbbell bench press','{upper-body}','[["Push-ups",8],["Floor press",8,"dumbbells"]]'),
  ('Barbell overhead press','{upper-body}','[]'),
  ('Barbell rows','{upper-body}','[]'),
  ('Barbell bench press','{upper-body}','[]'),
  ('Cable chest press','{upper-body}','[]'),
  ('Cable face pulls','{}','[]'),
  ('Cable shoulder press','{upper-body}','[]'),
  ('Seated cable rows','{upper-body}','[]'),
  ('Cable curls','{upper-body}','[]'),
  ('Cable fly','{upper-body}','[]'),
  ('Lat pulldown','{upper-body}','[]'),
  ('Cable lateral raise','{}','[]'),
  ('Cable tricep pressdown','{upper-body}','[]'),
  ('Leg swings','{}','[]'),
  ('Bodyweight squats','{lower-body}','[["Wall sit","20s"],["Reverse lunges",6]]'),
  ('Single-leg deadlifts','{lower-body,core-back}','[["Glute bridges",8],["Romanian deadlifts",8,"dumbbells"]]'),
  ('Reverse lunges','{lower-body}','[["Bodyweight squats",8],["Split squats",6]]'),
  ('Glute bridges','{lower-body}','[["Hip thrusts (floor)",8],["Donkey kicks",8]]'),
  ('Calf raises','{lower-body}','[["Seated calf raises",10],["Single-leg calf raises",6]]'),
  ('Wall sit','{lower-body}','[]'),
  ('Standing quad stretch','{}','[]'),
  ('Hip hinge reach','{}','[]'),
  ('Donkey kicks','{lower-body}','[]'),
  ('Single-leg calf raises','{lower-body}','[]'),
  ('Goblet squats','{lower-body}','[["Bodyweight squats",10],["Split squats",6]]'),
  ('Romanian deadlifts','{lower-body,core-back}','[["Good mornings (bodyweight)",8],["Glute bridges",8]]'),
  ('Step-ups','{lower-body}','[]'),
  ('Good mornings','{core-back}','[]'),
  ('Hip thrusts','{lower-body}','[]'),
  ('Kettlebell goblet squats','{lower-body}','[]'),
  ('Kettlebell deadlifts','{lower-body,core-back}','[]'),
  ('Back squats','{lower-body}','[]'),
  ('Leg press','{upper-body,lower-body}','[]'),
  ('World''s greatest stretch','{}','[]'),
  ('Burpees','{upper-body,lower-body,core-back,general-fatigue}','[["Squat thrust",6],["Burpees (no jump)",6]]'),
  ('Plank','{upper-body,core-back}','[["Dead bug",6],["Bird dog",6]]'),
  ('Mountain climbers','{upper-body,lower-body,core-back,general-fatigue}','[["High knees","20s"],["Jumping jacks","20s"]]'),
  ('Deep breathing','{}','[]'),
  ('Jumping jacks','{lower-body,general-fatigue}','[["Step jacks","30s"],["High knees","20s"]]'),
  ('Jump squats','{lower-body,general-fatigue}','[]'),
  ('High knees','{lower-body,general-fatigue}','[["Marching in place","30s"],["Step touch","30s"]]'),
  ('Dumbbell thrusters','{}','[["Goblet squats",8,"dumbbells"],["Burpees (no jump)",5]]'),
  ('Push press','{upper-body}','[]'),
  ('Barbell thrusters','{}','[]'),
  ('Cable rows','{upper-body}','[]'),
  ('Kettlebell swings','{}','[]'),
  ('Cat-cow stretch','{}','[]'),
  ('Dead bugs','{core-back}','[["Bird dogs",6],["Hollow body hold","20s"]]'),
  ('Bird dogs','{core-back}','[]'),
  ('Bicycle crunches','{core-back}','[["Dead bugs",8],["Leg raises",6]]'),
  ('Side plank','{upper-body,core-back}','[]'),
  ('Bodyweight brace hold','{}','[]'),
  ('Child''s pose breathing','{}','[]'),
  ('Single-arm carry march','{lower-body}','[]'),
  ('Hollow hold','{core-back}','[]'),
  ('Single-leg deadlift reach','{lower-body,core-back}','[]'),
  ('Pallof press iso','{upper-body}','[]'),
  ('Cable Pallof press','{upper-body}','[]'),
  ('Warm-up walk','{lower-body}','[]'),
  ('Run intervals','{lower-body,general-fatigue}','[["High knees","20s"],["Brisk walk","60s"]]'),
  ('Cool-down walk','{lower-body}','[]'),
  ('Steady jog','{lower-body}','[]'),
  ('Marching reset','{lower-body}','[]'),
  ('Brisk walk','{lower-body}','[]'),
  ('EMOM push pace','{}','[]'),
  ('Treadmill intervals','{lower-body,general-fatigue}','[]'),
  ('Treadmill steady run','{lower-body}','[]'),
  ('Bike intervals','{lower-body,general-fatigue}','[]'),
  ('Stationary bike ride','{lower-body}','[]'),
  ('Gentle mobility warm-up','{}','[]'),
  ('Hip 90/90 stretch','{}','[]'),
  ('Thoracic rotation','{core-back}','[]'),
  ('Foam roll (or self-massage)','{}','[]'),
  ('Deep breathing reset','{}','[]'),
  ('Hamstring floss','{}','[]'),
  ('Ankle rocks','{}','[]'),
  ('Figure-four stretch','{}','[]'),
  ('Chest opener stretch','{}','[]'),
  ('Shoulder CARs','{upper-body}','[]'),
  ('Wall slides','{upper-body}','[]'),
  ('Box breathing','{}','[]'),
  ('Knee push-ups','{upper-body}','[]'),
  ('Incline push-ups','{upper-body}','[]'),
  ('Arnold press (lighter)','{upper-body}','[]'),
  ('Tricep push-downs (band)','{upper-body}','[]'),
  ('Band-assisted rows','{upper-body}','[]'),
  ('Split squats','{lower-body}','[]'),
  ('Good mornings (bodyweight)','{lower-body,core-back}','[]'),
  ('Hip thrusts (floor)','{lower-body}','[]'),
  ('Seated calf raises','{lower-body}','[]'),
  ('Dead bug','{core-back}','[]'),
  ('Bird dog','{core-back}','[]'),
  ('Leg raises','{core-back}','[]'),
  ('Hollow body hold','{core-back}','[]'),
  ('Burpees (no jump)','{upper-body,lower-body,core-back,general-fatigue}','[]'),
  ('Squat thrust','{lower-body}','[]'),
  ('Marching in place','{lower-body}','[]'),
  ('Step touch','{lower-body}','[]'),
  ('Step jacks','{lower-body}','[]'),
  ('Wall push-ups','{upper-body}','[]');

-- Clients can reorder the main pool to avoid recent exercises. A single
-- variant must explain the whole workout, including each repeated movement.
create function public.valid_training_plan(kind text, tier text, optional boolean, blocks jsonb, limits_v text[],
  tuning jsonb, practice jsonb) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare
  catalog training_catalog%rowtype; template jsonb; entry jsonb; idx int; target text;
  scale_v float8; sets_v int; max_main int; expected int; omitted int;
  main_count int:=0; warm_count int:=0; cool_count int:=0;
  candidates jsonb[]:='{}'; pool jsonb[]; keys_v jsonb[]:='{}'; item jsonb; pos int;
  main_sets int; blocked text[]; warm int; cool int;
begin
  select * into catalog from training_catalog where workout=kind;
  if not found then return false; end if;
  select dose,sets,n into scale_v,main_sets,max_main from (values
    ('foundation',0.6,2,4),('starter',0.8,2,5),('builder',1,3,5),
    ('challenger',1,3,6),('performance',1,4,6)
  ) tiers(label,dose,sets,n) where label=tier;
  if not found then return false; end if;
  select array(select movement from training_moves where limits && limits_v) into blocked;
  for entry in select value from jsonb_array_elements(catalog.exercises) loop
    target:=entry->>2;
    sets_v:=(entry->>4)::int;
    if kind<>'return' and entry->>1='main' then
      sets_v:=greatest(1,(case when sets_v=1 then 1 else main_sets end)+coalesce((tuning->>'setReduction')::int,0));
      if target ~ '^[0-9]+s?$' then
        target:=greatest(case when right(target,1)='s' then 5 else 1 end,
          floor(rtrim(target,'s')::float8*coalesce((tuning->>'repMultiplier')::float8,1)*scale_v+0.5)::int)::text
          ||case when right(target,1)='s' then 's' else '' end;
      end if;
    end if;
    candidates:=array_append(candidates,jsonb_build_array(entry->>0,entry->>1,target,entry->3,sets_v));
  end loop;
  for entry in select value from jsonb_array_elements(blocks) order by (value->>'blockIndex')::int loop
    if entry->>'exerciseName'=any(blocked) then return false; end if;
    item:=jsonb_build_array(entry->>'exerciseName',entry->>'phase',entry->>'targetReps',entry->'restSeconds',entry->'targetSets');
    case entry->>'phase'
      when 'warm-up' then warm_count:=warm_count+1;
      when 'cool-down' then cool_count:=cool_count+1;
      when 'main' then main_count:=main_count+1;
      else return false;
    end case;
    if main_count=1 and item=practice then continue; end if;
    keys_v:=array_append(keys_v,item);
  end loop;
  if main_count<1 then return false; end if;
  <<variants>>
  for template in select value from jsonb_array_elements(catalog.variants) loop
    expected:=least(max_main,jsonb_array_length(template)-2);
    omitted:=0; warm:=0; cool:=0; pool:='{}';
    for idx in select value::int from jsonb_array_elements_text(template) loop
      item:=candidates[idx+1];
      if item->>0=any(blocked) then
        if item->>1='main' then omitted:=omitted+1; end if;
        continue;
      end if;
      if item->>1='warm-up' then warm:=1; end if;
      if item->>1='cool-down' then cool:=1; end if;
      pool:=array_append(pool,item);
    end loop;
    if warm_count<>warm or cool_count<>cool or main_count>expected
      or main_count>cardinality(pool)-warm-cool
      or (not optional and main_count<expected-omitted) then continue; end if;
    foreach item in array keys_v loop
      pos:=array_position(pool,item);
      if pos is null and optional and item->>1='main' then
        -- Time-budget workouts may reduce sets, never the target per set.
        select i into pos from generate_subscripts(pool,1) i where pool[i]-4=item-4
          and (item->>4)::int between 1 and (pool[i]->>4)::int limit 1;
      end if;
      if pos is null then continue variants; end if;
      pool[pos]:=null;
    end loop;
    return true;
  end loop;
  return false;
end $$;
revoke execute on function public.valid_training_plan(text,text,boolean,jsonb,text[],jsonb,jsonb) from public,anon,authenticated;

-- Freeze the exact sequence and permitted substitutions before the first set.
create table public.training_plans (
  hunter uuid not null references public.profiles(id) on delete cascade,
  run_key text not null, registered_at timestamptz not null default clock_timestamp(),
  header jsonb not null, blocks jsonb not null, choices jsonb not null,
  primary key(hunter,run_key)
);
alter table public.training_plans enable row level security;
revoke all on public.training_plans from public,anon,authenticated;

create function public.training_header(info jsonb) returns jsonb language sql immutable set search_path=public,pg_temp as $$
  select jsonb_build_array(info->>'missionId',info->>'workoutType',info->>'tier',
    info->>'primaryStat',info->>'secondaryStat',info->>'disciplineFocus')
$$;
create function public.training_blocks(blocks jsonb) returns jsonb language sql immutable set search_path=public,pg_temp as $$
  select jsonb_agg(jsonb_build_object('blockIndex',b->'blockIndex','exerciseName',b->>'exerciseName',
    'phase',b->>'phase','targetSets',b->'targetSets','targetReps',b->>'targetReps','restSeconds',b->'restSeconds') order by n)
  from jsonb_array_elements(blocks) with ordinality as entries(b,n)
$$;

create function public.begin_training(payload jsonb) returns boolean language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); info jsonb:=payload->'session'; run_id text:=info->>'clientRunId';
  mission text:=info->>'missionId'; kind text:=info->>'workoutType'; tier_v text:=info->>'tier';
  optional boolean:=mission in ('general-training','focus-session');
  original training_plans%rowtype; blocks_v jsonb; limits_v text[]; tuning jsonb; practice jsonb;
  b jsonb; opt jsonb; allowed jsonb; choices jsonb:='[]'; target text;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found or run_id is null or length(run_id) not between 1 and 128 then raise exception 'Missing hunter or session ID'; end if;
  if mission='exam' then raise exception 'Use a camera exam in the Arena'; end if;
  if mission is null or mission not in ('first-prescribed-session','daily-prescribed-session','weekly-strength-sessions',
    'weekly-cardio-sessions','general-training','focus-session')
    or (mission='weekly-cardio-sessions' and kind<>'cardio-endurance')
    or (mission='weekly-strength-sessions' and kind not in ('upper-body','lower-body','full-body'))
    or kind is null or kind='return' then raise exception 'Workout does not match this mission'; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 8
    then raise exception 'Missing workout blocks'; end if;
  blocks_v:=training_blocks(payload->'blocks');
  if exists(select from jsonb_array_elements(blocks_v) with ordinality as entries(e,n)
    where e->'blockIndex' is distinct from to_jsonb(n-1) or e->>'targetSets' is null or
      (e->>'targetSets') !~ '^[1-5]$' or jsonb_typeof(e->'targetSets')<>'number'
      or (e->>'phase'='warm-up' and n<>1) or (e->>'phase'='cool-down' and n<>jsonb_array_length(blocks_v)))
    then raise exception 'Invalid training sequence'; end if;
  select * into original from training_plans where hunter=player and run_key=run_id;
  if found then
    if original.header<>training_header(info) or original.blocks<>blocks_v then raise exception 'This workout is already locked'; end if;
    return true;
  end if;
  if exists(select from session_runs where user_id=player and client_run_id=run_id) then raise exception 'Workout already saved'; end if;
  select array(select area from movement_restrictions where user_id=player and cleared_at is null
    and reported_at>now()-interval '14 days') into limits_v;
  select next_session_tuning into tuning from adaptation_profile where user_id=player;
  if mission='daily-prescribed-session' then
    -- An exam preparation block can have a smaller target only if it matches a recorded missed stage.
    with latest as (
      select distinct on (mode) mode,results,movements,passed,finished_at from arena_runs
      where user_id=player and finished_at is not null and not interrupted order by mode,finished_at desc,id desc
    ), focus as (
      select movements[cardinality(results)] move,greatest(1,floor(results[cardinality(results)]*.7)::int) amount,passed,finished_at
      from latest where (mode='rank' and not passed) or timezone('Asia/Manila',finished_at)::date>=timezone('Asia/Manila',now())::date-7
      order by (mode='rank' and not passed) desc,finished_at desc limit 1
    )
    select jsonb_build_array(case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end,
      'main',case when move='plank' then least(30,amount)::text||'s' else least(12,amount)::text end,45,1)
      into practice from focus where not passed and move is not null and not exists(
        select from session_runs r join session_blocks b on r.id=b.session_run_id
        where r.user_id=player and r.created_at>=focus.finished_at and r.blocks_done=r.total_blocks
          and b.done and b.phase='main'
          and b.exercise_name=case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end
          and (case when move='plank' then b.completed_seconds else b.completed_reps end)>0
      );
  end if;
  if optional and kind='mobility-recovery' and blocks_v#>>'{0,exerciseName}'='Cat-cow stretch' and tier_v='foundation'
    then kind:='return'; end if;
  if not valid_training_plan(kind,tier_v,optional,blocks_v,limits_v,tuning,practice)
    then raise exception 'Training plan changed. Reopen Training to refresh your exercises and targets.'; end if;
  for b in select value from jsonb_array_elements(blocks_v) loop
    allowed:=jsonb_build_array(b);
    for opt in select o from training_moves m cross join lateral jsonb_array_elements(m.alternatives) o
      join training_moves alt on alt.movement=o->>0
      where m.movement=b->>'exerciseName' and not (alt.limits && limits_v)
        and (o->>2 is null or (payload->'equipment') ? (o->>2)) loop
      target:=opt->>1;
      if target ~ '^[0-9]+$' and b->>'targetReps' ~ '^[0-9]+$' then
        target:=least(target::int,(b->>'targetReps')::int)::text;
      end if;
      allowed:=allowed||jsonb_build_array(b||jsonb_build_object('exerciseName',opt->>0,'targetReps',target));
    end loop;
    choices:=choices||jsonb_build_array(allowed);
  end loop;
  insert into training_plans(hunter,run_key,header,blocks,choices) values(player,run_id,training_header(info),blocks_v,choices);
  return true;
end $$;

alter function public.finalize_session_run(jsonb) rename to finalize_session_v31;
revoke execute on function public.finalize_session_v31(jsonb) from public,anon,authenticated;
create function public.finalize_session_run(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); run_id text:=payload#>>'{session,clientRunId}'; result jsonb;
  plan training_plans%rowtype; measured jsonb; seconds_logged int;
  pause_v int:=coalesce((payload#>>'{session,pauseSeconds}')::int,0);
  block_score numeric; diff_score numeric; rest_budget numeric; rest_ratio numeric; sqs int;
begin
  perform 1 from progression_state where user_id=player for update;
  select receipt into result from session_runs where user_id=player and client_run_id=run_id;
  if found then return result; end if;
  select * into plan from training_plans where hunter=player and run_key=run_id;
  if not found then raise exception 'No registered training plan. Start this workout from Training while online.'; end if;
  measured:=training_blocks(payload->'blocks');
  if training_header(payload->'session')<>plan.header
    or jsonb_array_length(measured) is distinct from jsonb_array_length(plan.blocks)
    or exists(select from jsonb_array_elements(measured) with ordinality as entries(e,n)
      where not exists(select from jsonb_array_elements(plan.choices->(n::int-1)) choice where choice=e))
    then raise exception 'Workout does not match the registered plan'; end if;
  select sum(coalesce((b->>'completedSeconds')::int,0)) into seconds_logged from jsonb_array_elements(payload->'blocks') b;
  if seconds_logged>extract(epoch from clock_timestamp()-plan.registered_at)+1 then
    raise exception 'Timer exceeds registered workout duration'; end if;
  -- Match computeSQSv5Detailed using the same blocks that the inner scorer
  -- validates. A client-supplied quality score cannot unlock a skill.
  select count(*) filter(where (b->>'done')::boolean)*40.0/count(*),
    avg((b->>'restSeconds')::numeric)*sum((b->>'completedSets')::int)
    into block_score,rest_budget from jsonb_array_elements(payload->'blocks') b;
  select coalesce(count(*) filter(where rating='just-right')*25.0/nullif(count(*),0),15)
    into diff_score from jsonb_array_elements_text(payload->'feedback') rating;
  rest_ratio:=case when rest_budget>0 then least(1,0.5+pause_v/rest_budget) else 1 end;
  sqs:=least(case when pause_v>900 then 60 else 100 end,round(block_score+diff_score+14+rest_ratio*15));
  payload:=jsonb_set(payload,'{session,sqs}',to_jsonb(sqs));
  payload:=jsonb_set(payload,'{session,sqsComponents}',jsonb_build_object(
    'blockScore',round(block_score),'diffScore',round(diff_score),'formScore',14,
    'restScore',round(rest_ratio*15),'pauseCapped',pause_v>900,'restComplianceRatio',rest_ratio));
  result:=finalize_session_v31(payload);
  delete from training_plans where hunter=player and run_key=run_id;
  return result;
end $$;
revoke execute on function public.begin_training(jsonb), public.finalize_session_run(jsonb) from public,anon;
grant execute on function public.begin_training(jsonb), public.finalize_session_run(jsonb) to authenticated;

-- 20270101_phase33_arena.sql
alter table public.arena_runs add column overtime boolean not null default false,
  add column theme int, add column boss_phase int;

-- Daily decks are identical across accounts, with no repeat on the boundary.
create function public.daily_card(day_key date) returns int language plpgsql immutable set search_path=public,pg_temp as $$
declare
  day_no int:=day_key-date '1970-01-01';
  seed bigint:=day_no/9+100000;
  previous_last int:=((seed-1)*48271%2147483647)%9;
  deck int[]:=array[0,1,2,3,4,5,6,7,8]; j int; tmp int;
begin
  for i in reverse 9..2 loop
    seed:=seed*48271%2147483647;
    j:=1+seed%i;
    tmp:=deck[i]; deck[i]:=deck[j]; deck[j]:=tmp;
  end loop;
  if deck[1]=previous_last then
    tmp:=deck[1]; deck[1]:=deck[2]; deck[2]:=tmp;
  end if;
  return deck[1+day_no%9];
end $$;

-- Run after the older order and elite opener triggers, before the restriction check.
create function public.issue_arena_format() returns trigger language plpgsql security definer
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
    select least(2,count(*)) into phase from arena_runs where raid_clan=new.raid_clan and mode='raid' and passed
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
create trigger zy_arena_format before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.issue_arena_format();

-- A third hit alone cannot win the encounter. Keep phase records scoped to the current clan.
create or replace function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  hits as (
    select user_id,period,boss_phase from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),'damage',count(*)*2,'hunters',count(distinct user_id),
    'mine',count(*) filter(where user_id=auth.uid())*2,
    'log',coalesce(jsonb_agg(jsonb_build_object('date',period,'phase',boss_phase) order by period desc)
       filter(where user_id=auth.uid()),'[]')) from hits
$$;

-- Stage nine permanently banks one clear. A miss, exit or replacement ends only the bonus stages.
create or replace function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  update arena_runs set overtime=false where user_id=auth.uid() and overtime;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where user_id=auth.uid() and finished_at is null;
  return start_arena_v31(kind);
end $$;
create or replace function public.interrupt_arena(run_id uuid) returns void language sql security definer
set search_path=public,pg_temp as $$
  update arena_runs set overtime=false where id=run_id and user_id=auth.uid() and overtime;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where id=run_id and user_id=auth.uid() and finished_at is null
$$;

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
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 when 'raid' then 10 when 'survival' then 20 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set goals=run.goals,movements=run.movements,overtime=run.overtime,
    results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

create or replace function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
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
  return result;
end $$;

-- First clear fixes the division for that season. Sharing changes affect only the open month.
create table public.season_scores (
  season text not null, hunter uuid not null references public.profiles(id) on delete cascade,
  division text not null, clears int not null, entered boolean not null,
  primary key(season,hunter)
);
alter table public.season_scores enable row level security;
revoke all on public.season_scores from public,anon,authenticated;
create function public.arena_division(tier text) returns text language sql immutable set search_path=public,pg_temp as $$
  select case when tier in ('SS','SSS','Monarch') then 'Apex' when tier in ('A','S') then 'Elite' else 'Open' end
$$;
create function public.arena_visible(player uuid) returns boolean language sql stable set search_path=public,pg_temp as $$
  select exists(select from training_preferences where user_id=player and show_results)
    and not exists(select from skill_equips where user_id=player and skill_id='stealth')
$$;
-- Include existing scores this month. Do not reconstruct previous seasons using current consent.
insert into public.season_scores
select to_char(timezone('Asia/Manila',now()),'YYYY-MM'),r.user_id,arena_division(p.rank),count(*),arena_visible(r.user_id)
from arena_runs r join progression_state p on p.user_id=r.user_id
where r.passed and r.finished_at>=date_trunc('month',timezone('Asia/Manila',now())) at time zone 'Asia/Manila'
group by r.user_id,p.rank;

create function public.count_season_clear() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='UPDATE' and old.passed is true then return new; end if;
  insert into season_scores
    select to_char(timezone('Asia/Manila',new.finished_at),'YYYY-MM'),new.user_id,arena_division(rank),1,arena_visible(new.user_id)
    from progression_state where user_id=new.user_id
    on conflict(season,hunter) do update set clears=season_scores.clears+1;
  return new;
end $$;
create trigger count_season_clear after insert or update of passed on public.arena_runs for each row
  when (new.passed) execute function public.count_season_clear();

create function public.refresh_entry() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=case when tg_op='DELETE' then old.user_id else new.user_id end;
begin
  update season_scores set entered=arena_visible(player) where hunter=player
    and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM');
  return null;
end $$;
create trigger refresh_entry after insert or update of show_results or delete on public.training_preferences
  for each row execute function public.refresh_entry();
create trigger refresh_stealth after insert or update or delete on public.skill_equips
  for each row execute function public.refresh_entry();
create view public.season_places as
  select *,rank() over(partition by season,division order by clears desc) as place
  from public.season_scores where entered;
revoke all on public.season_places from public,anon,authenticated;

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,s.division,s.place,s.clears,p.id=auth.uid() as me,
      (select target from arena_runs where user_id=p.id and mode='rank' and passed order by finished_at desc limit 1) as rank,
      (select count(*) from arena_runs where user_id=p.id and passed and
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

-- Rank first, then apply display privacy so hiding a rival cannot improve placement.
create function public.podium_record() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with past as materialized (
    select * from season_places where season<to_char(timezone('Asia/Manila',now()),'YYYY-MM') and place<=3
  )
  select jsonb_build_object(
    'division',(select division from season_scores where hunter=auth.uid() and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),
    'podiums',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'place',place,'clears',clears)
      order by season desc) from past where hunter=auth.uid()),'[]'),
    'champions',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'name',p.name,'clears',clears)
      order by season desc,division,p.name) from past join profiles p on p.id=hunter
      where place=1 and arena_visible(hunter) and not social_blocked(hunter)),'[]')
  )
$$;
revoke execute on function public.podium_record(),public.arena_visible(uuid) from public,anon,authenticated;

create or replace function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,theme,boss_phase from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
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
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(*)>=3 and count(distinct a.user_id)>=2
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
    'seasonRecord',podium_record(),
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


-- Both participants see the same eight openings, with one mark per scored point.
create or replace function public.arena_duel(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid := auth.uid();
  action text := payload->>'action';
  match_row arena_duels%rowtype;
  rival uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  mine int;
  theirs int;
  daily_done boolean;
  weekly_done boolean;
  weekly_at timestamptz;
  slots jsonb;
begin
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in to compete'; end if;
  select * into match_row from arena_duels
    where not cancelled and (host=hunter or guest=hunter)
      and (guest is null or not social_blocked(case when host=hunter then guest else host end)) and (guest is not null or ends_at>now())
    order by ends_at desc limit 1 for update;
  if action in ('join','create') then
    if match_row.ends_at>now() then raise exception 'You already have an open duel'; end if;
    if action='create' then
      insert into arena_duels(host) values(hunter) returning * into match_row;
    else
      update arena_duels set guest=hunter, shared_resets=true, starts_at=opens, ends_at=opens+interval '7 days'
        where id::text=lower(payload->>'code') and guest is null and host<>hunter and not social_blocked(host) and ends_at>now()
        returning * into match_row;
      if not found then raise exception 'Invite unavailable or expired'; end if;
    end if;
  elsif action='cancel' then
    delete from arena_duels where id::text=payload->>'code' and host=hunter and guest is null;
    if not found then raise exception 'Refresh to see the latest duel'; end if;
    return null;
  elsif action is distinct from 'list' then raise exception 'Unknown duel action';
  end if;
  if match_row.id is null then return null; end if;
  if match_row.guest is null then
    return jsonb_build_object('code',match_row.id,'state','waiting','until',match_row.ends_at);
  end if;
  rival := case when match_row.host=hunter then match_row.guest else match_row.host end;
  weekly_at:=date_trunc('week',timezone('Asia/Manila',match_row.starts_at)+interval '6 days') at time zone 'Asia/Manila';
  with eligible as (
    select user_id,mode,period,
      case when mode='weekly' then 8 else 1+(period-timezone('Asia/Manila',match_row.starts_at)::date) end slot
    from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and (not match_row.shared_resets or period between timezone('Asia/Manila',match_row.starts_at)::date
        and timezone('Asia/Manila',match_row.ends_at)::date-1)
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at
  )
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival),
    count(*) filter(where user_id=hunter and mode='daily' and period=timezone('Asia/Manila',now())::date)>0,
    count(*) filter(where user_id=hunter and mode='weekly')>0,
    (select jsonb_agg(jsonb_build_object(
        'mine',exists(select from eligible where slot=i and user_id=hunter),
        'theirs',exists(select from eligible where slot=i and user_id=rival),
        'date',case when i=8 then timezone('Asia/Manila',weekly_at)::date
          else timezone('Asia/Manila',match_row.starts_at)::date+i-1 end
      ) order by i) from generate_series(1,8) i)
    into mine,theirs,daily_done,weekly_done,slots from eligible;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'slots',slots,'nextReset',opens,'weeklyOpen',weekly_at<=now(),'weeklyAt',weekly_at,'weeklyDone',weekly_done,'dailyDone',daily_done,
    'startsAt',match_row.starts_at,'sharedResets',match_row.shared_resets,
    'state',case when match_row.starts_at>now() then 'scheduled' when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;

-- 20270102_phase34_gameplay.sql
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

-- 20270103_phase35_training.sql
-- Resolve each missed day under the schedule in effect on that day.
create table public.training_schedules (
  hunter uuid not null references public.profiles(id) on delete cascade,
  effective date not null, weekdays int[] not null, primary key(hunter,effective)
);
alter table public.training_schedules enable row level security;
revoke all on public.training_schedules from public,anon,authenticated;
insert into public.training_schedules select user_id,'-infinity',weekdays from public.training_preferences;

create function public.record_training_schedule() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  insert into training_schedules values(new.user_id,timezone('Asia/Manila',now())::date,new.weekdays)
    on conflict(hunter,effective) do update set weekdays=excluded.weekdays;
  return new;
end $$;
create trigger save_schedule after insert or update of weekdays on public.training_preferences
  for each row execute function public.record_training_schedule();

create function public.was_planned_rest(player uuid,previous_day date,today date) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select today-previous_day between 2 and 7 and not exists(
    select from generate_series(1,least(6,today-previous_day-1)) i
    where extract(isodow from previous_day+i)::int=any(coalesce(
      (select weekdays from training_schedules where hunter=player and effective<=previous_day+i
        order by effective desc limit 1),array[1,2,4,5,6])))
$$;
revoke execute on function public.was_planned_rest(uuid,date,date) from public,anon,authenticated;

create or replace function public.refresh_training_streak() returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid();
  today date:=timezone('Asia/Manila',now())::date;
  previous_day date;
  days int;
begin
  select streak_days,timezone('Asia/Manila',last_session_date)::date into days,previous_day
    from progression_state where user_id=player for update;
  if not found or days=0 or previous_day in (today,today-1) then return days; end if;
  if previous_day=today-2 and exists(select from skill_equips where user_id=player and skill_id='streak-guard')
    then return days; end if;
  if was_planned_rest(player,previous_day,today) then return days; end if;
  update progression_state set streak_days=0 where user_id=player;
  return 0;
end $$;

create or replace function public.honor_rest_days() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if new.streak_days=1 and old.streak_days>0 and was_planned_rest(new.user_id,
    timezone('Asia/Manila',old.last_session_date)::date,timezone('Asia/Manila',new.last_session_date)::date)
  then new.streak_days:=old.streak_days+1; end if;
  return new;
end $$;

-- Logging full rest first is provisional. Undo only the actual reduction, once,
-- before the next measured effort on that same day. Sleep is independent.
create function public.fatigue_before_effort() returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  value_now int:=(recover_fatigue_state()->>'fatigueValue')::int;
  restored int;
begin
  delete from recovery_entries where user_id=auth.uid() and day=timezone('Asia/Manila',now())::date
    and kind='rest' and choice='full-rest' returning reduction into restored;
  return least(100,value_now+coalesce(restored,0));
end $$;
revoke execute on function public.fatigue_before_effort() from public,anon,authenticated;

create or replace function public.log_recovery(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  entry text:=payload->>'kind'; selection text:=payload->>'choice'; previous text;
  hours numeric; reduction_v int; before_v int; next_v int;
begin
  perform 1 from fatigue_state where user_id=hunter for update;
  if not found then raise exception 'Sign in first'; end if;
  if (payload->>'day')::date is distinct from today then raise exception 'Day changed. Reopen recovery.'; end if;
  select choice into previous from recovery_entries where user_id=hunter and day=today and kind=entry;
  if found then
    if previous is distinct from selection then raise exception 'Already logged today. Check recovery.'; end if;
    return recovery_today();
  end if;
  if entry='rest' and selection='full-rest' and exists(
    select from fatigue_state where user_id=hunter and timezone('Asia/Manila',last_session_at)::date=today
  ) then raise exception 'Activity already recorded today. Choose active recovery or passive rest.'; end if;
  if entry='sleep' then
    if selection is null or selection not in ('4','5.5','8','10') then raise exception 'Invalid sleep selection'; end if;
    hours:=selection::numeric;
    reduction_v:=case when hours=8 then 16 when hours>=5 then 10 else 4 end;
  elsif entry='rest' then
    reduction_v:=case selection when 'active-recovery' then 14 when 'passive-rest' then 10 when 'full-rest' then 18 end;
  end if;
  if reduction_v is null then raise exception 'Invalid recovery selection'; end if;
  before_v:=(recover_fatigue_state()->>'fatigueValue')::int;
  next_v:=greatest(0,before_v-reduction_v);
  if entry='sleep' then
    insert into sleep_sessions(user_id,started_at,ended_at,duration_minutes,source)
      values(hunter,now()-hours*interval '1 hour',now(),(hours*60)::int,'manual');
  end if;
  update fatigue_state set fatigue_value=next_v,fatigue_state=sysfit_fatigue_state_for_value(next_v),
    recovery_speed=sysfit_fatigue_recovery_for_value(next_v),last_sleep_hours=coalesce(hours,last_sleep_hours),
    last_sleep_quality=case when hours is null then last_sleep_quality when hours=8 then 'optimal'
      when hours>=5 then 'normal' else 'low' end where user_id=hunter;
  insert into recovery_entries values(hunter,today,entry,selection,before_v-next_v);
  return recovery_today();
end $$;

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
    fatigue:=least(100,fatigue_before_effort()+ceil(6.0*amount/target)::int);
    update fatigue_state set fatigue_value=fatigue, fatigue_state=sysfit_fatigue_state_for_value(fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(fatigue),last_session_at=now() where user_id=r.user_id;
    result:=result||jsonb_build_object('active_ms',r.active_ms+duration_ms);
  end if;
  return result;
end $$;

-- A hunter contributes once per UTC+8 date to the clan goal. A war uses the
-- best complete session for that date, including upgrades, in the same clan.
drop trigger credit_clan_session on public.session_runs;
drop trigger credit_war_session on public.session_runs;
drop function public.credit_clan_session();
drop function public.credit_war_session();
create table public.clan_training_days (
  hunter uuid not null references public.profiles(id) on delete cascade,
  day date not null, team text not null, primary key(hunter,day)
);
create table public.war_training_days (
  war uuid not null references public.clan_wars(id) on delete cascade,
  hunter uuid not null references public.profiles(id) on delete cascade,
  day date not null, points int not null, primary key(war,hunter,day)
);
alter table public.clan_training_days enable row level security;
alter table public.war_training_days enable row level security;
revoke all on public.clan_training_days,public.war_training_days from public,anon,authenticated;

create function public.credit_training_day() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  today date:=timezone('Asia/Manila',new.created_at)::date;
  monday date:=date_trunc('week',today::timestamp)::date;
  team_v text; tier text; battle record; score int; prior int;
begin
  select m.clan_id,p.rank into team_v,tier from clan_members m join progression_state p on p.user_id=m.user_id
    where m.user_id=new.user_id;
  if not found or sysfit_rank_index(tier)<2 then return new; end if;
  select case when sum(completed_sets)>=6 then 2 else 1 end into score from session_blocks
    where session_run_id=new.id and phase='main' and done having count(*)>0;
  if not found then return new; end if;
  insert into clan_training_days values(new.user_id,today,team_v) on conflict do nothing;
  if found then
    update clan_members set sessions=case when contribution_week=monday then sessions+1 else 1 end,
      contribution_week=monday,hunter_rank=tier where user_id=new.user_id and clan_id=team_v;
  end if;
  if sysfit_rank_index(tier)<3 or not exists(select from clan_training_days
    where hunter=new.user_id and day=today and clan_training_days.team=team_v)
    then return new; end if;
  for battle in select * from clan_wars where team_v in (home_id,away_id)
    and new.created_at>=starts_at and new.created_at<ends_at order by id for update loop
    select points into prior from war_training_days where hunter=new.user_id and war=battle.id and day=today;
    prior:=coalesce(prior,0);
    if score<=prior then continue; end if;
    insert into war_training_days values(battle.id,new.user_id,today,score)
      on conflict(war,hunter,day) do update set points=excluded.points;
    update clan_wars set home_score=home_score+(team_v=home_id)::int*(score-prior),
      away_score=away_score+(team_v=away_id)::int*(score-prior) where id=battle.id;
  end loop;
  return new;
end $$;
-- The first receipt is written after the blocks, before any daily/weekly bonus merge.
create trigger credit_training_day after update of receipt on public.session_runs for each row
  when (old.receipt is null and new.receipt is not null and new.blocks_done=new.total_blocks and new.total_blocks>0)
  execute function public.credit_training_day();

-- Preserve existing claims. Seed today's credit for a rollout in mid-week.
alter table public.mission_progress add column last_credit_day date;
update public.mission_progress m set last_credit_day=timezone('Asia/Manila',now())::date
where m.mission_id in ('weekly-strength-sessions','weekly-cardio-sessions')
  and m.weekly_key=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD')
  and exists(select from public.session_runs s where s.user_id=m.user_id and s.blocks_done=s.total_blocks
    and s.blocks_done>0 and timezone('Asia/Manila',s.created_at)::date=timezone('Asia/Manila',now())::date
    and (s.mission_id=m.mission_id or s.receipt->>'weeklyMission'=m.mission_id));

-- Retain the registration and validation chain. Compute load from checked measurements
-- before attempted sets are reduced to full sets for the reward calculation.
create or replace function public.finalize_session_v31(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); result jsonb; b jsonb; normalized jsonb:='[]';
  amounts int[]; dose int; volume int; full_sets int; timed boolean;
  total_seconds int:=0; earned int:=0; idx int:=0;
begin
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 32
    then raise exception 'Missing workout blocks'; end if;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    if (b->>'blockIndex')::int is distinct from idx or jsonb_typeof(b->'setAmounts') is distinct from 'array'
       or jsonb_array_length(b->'setAmounts')>20 then raise exception 'Update the app to record sets'; end if;
    amounts:=array(select value::int from jsonb_array_elements_text(b->'setAmounts'));
    timed:=(b->>'targetReps') !~ '^[0-9]+$';
    if timed then
      select sum(m[1]::int * case when lower(m[2])='min' then 60 else 1 end)
        into dose from regexp_matches(b->>'targetReps','([0-9]+)\s*(min|s)\M','gi') m;
    else dose:=(b->>'targetReps')::int; end if;
    if dose is null or dose not between 1 and 7200 or cardinality(amounts) is distinct from (b->>'completedSets')::int
      or cardinality(amounts)>(b->>'targetSets')::int
      or exists(select from unnest(amounts) n where n is null or n not between 0 and dose)
      then raise exception 'Invalid set measurements'; end if;
    select coalesce(sum(n),0),count(*) filter(where n=dose) into volume,full_sets from unnest(amounts) n;
    if (b->>'completedReps')::int is distinct from (case when timed then 0 else volume end)
       or coalesce((b->>'completedSeconds')::int,0)<>(case when timed then volume else 0 end)
       or (b->>'done')::boolean is distinct from (full_sets=(b->>'targetSets')::int)
      then raise exception 'Set totals do not match workout'; end if;
    if timed then total_seconds:=total_seconds+volume; end if;
    earned:=earned+28*full_sets;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets,
      'loadPoints',ceil(6.0*volume/(dose*greatest(1,(b->>'targetSets')::int)))::int));
    idx:=idx+1;
  end loop;
  if total_seconds>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then raise exception 'Timer exceeds workout duration'; end if;
  result:=finalize_session_v27(jsonb_set(jsonb_set(payload,'{blocks}',normalized),'{session,baseXp}',to_jsonb(earned)));
  update session_blocks s set completed_seconds=coalesce((entry->>'completedSeconds')::int,0),
    set_amounts=array(select value::int from jsonb_array_elements_text(entry->'setAmounts'))
    from jsonb_array_elements(payload->'blocks') entry
    where s.session_run_id=(result->>'sessionRunId')::uuid and s.block_index=(entry->>'blockIndex')::int;
  return result;
end $$;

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
      v_coins := case when v_daily then 25 else 60 end;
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
  -- Warm-up and cooldown sets still count for base XP and fatigue.
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_amount := case when v_stat = v_primary then ceil(v_main_sets * 0.25)
      when v_stat = v_secondary and v_main_ratio >= 0.6 then ceil(v_main_sets * 0.1) else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_amount := greatest(v_amount, ceil(v_main_sets * 0.075));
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
      next_session_tuning='{}'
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
    'missionProgress',v_progress,'loadPoints',v_load,
    'weeklyRepeat',coalesce(not v_daily and v_completed and v_credited=v_today,false),'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- The daily reward and direct weekly mission share the same per-category credit day.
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
    or (result->>'awardedCoins')::int<>25 then return result; end if;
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
    update progression_state set xp=points,level=lvl,coins=coins+60,
      strength=strength+strength_bonus,stamina=stamina+stamina_bonus,
      stat_history=jsonb_set(stat_history,'{-1}',(stat_history->-1)||jsonb_build_object(
        'strength',strength+strength_bonus,'stamina',stamina+stamina_bonus)),
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',80+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,'awardedCoins',85,
      'statDeltas',(result->'statDeltas')||jsonb_build_object(
        'strength',(result#>>'{statDeltas,strength}')::int+strength_bonus,
        'stamina',(result#>>'{statDeltas,stamina}')::int+stamina_bonus));
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;

-- 20270104_phase36_preparation.sql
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

-- 20270105_phase37_training.sql
alter table public.session_blocks add column set_weights numeric[];
create table public.training_credit (
  hunter uuid primary key references public.profiles(id) on delete cascade,
  fractions jsonb not null
);
alter table public.training_credit enable row level security;
revoke all on public.training_credit from public,anon,authenticated;

create or replace function public.record_session_effort(run_id uuid, effort integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  if not exists(select from session_runs r join session_blocks b on b.session_run_id=r.id
    where r.id=run_id and r.user_id=hunter and b.phase='main' and 0<any(b.set_amounts)
      and (effort>=4 or r.blocks_done=r.total_blocks))
    then raise exception 'Rate completed training or report a difficult main set'; end if;
  update session_runs set perceived_effort = effort where id = run_id and user_id = hunter;
  if not found or effort is null then raise exception 'Invalid session rating'; end if;
  -- Editing an older rating should not change a newer prescription.
  if run_id = (select id from session_runs r where user_id = hunter
    and exists(select from session_blocks b where b.session_run_id=r.id and b.phase='main' and 0<any(b.set_amounts))
    order by created_at desc,id desc limit 1) then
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

-- Retain the registration and validation chain. Compute load from checked measurements
-- before attempted sets are reduced to full sets for the reward calculation.
create or replace function public.finalize_session_v31(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); result jsonb; b jsonb; normalized jsonb:='[]';
  amounts int[]; dose int; volume int; full_sets int; timed boolean;
  total_seconds int:=0; earned int:=0; idx int:=0;
begin
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 32
    then raise exception 'Missing workout blocks'; end if;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    if (b->>'blockIndex')::int is distinct from idx or jsonb_typeof(b->'setAmounts') is distinct from 'array'
       or jsonb_array_length(b->'setAmounts')>20 then raise exception 'Update the app to record sets'; end if;
    amounts:=array(select value::int from jsonb_array_elements_text(b->'setAmounts'));
    timed:=(b->>'targetReps') !~ '^[0-9]+$';
    if timed then
      select sum(m[1]::int * case when lower(m[2])='min' then 60 else 1 end)
        into dose from regexp_matches(b->>'targetReps','([0-9]+)\s*(min|s)\M','gi') m;
    else dose:=(b->>'targetReps')::int; end if;
    if dose is null or dose not between 1 and 7200 or cardinality(amounts) is distinct from (b->>'completedSets')::int
      or cardinality(amounts)>(b->>'targetSets')::int
      or exists(select from unnest(amounts) n where n is null or n not between 0 and dose)
      then raise exception 'Invalid set measurements'; end if;
    select coalesce(sum(n),0),count(*) filter(where n=dose) into volume,full_sets from unnest(amounts) n;
    if (b->>'completedReps')::int is distinct from (case when timed then 0 else volume end)
       or coalesce((b->>'completedSeconds')::int,0)<>(case when timed then volume else 0 end)
       or (b->>'done')::boolean is distinct from (full_sets=(b->>'targetSets')::int)
      then raise exception 'Set totals do not match workout'; end if;
    if timed then total_seconds:=total_seconds+volume; end if;
    if b->>'phase'='main' then earned:=earned+28*full_sets; end if;
    if b ? 'setWeights' and (jsonb_typeof(b->'setWeights')<>'array'
      or jsonb_array_length(b->'setWeights')<>cardinality(amounts)
      or exists(select from jsonb_array_elements(b->'setWeights') w where w<>'null'::jsonb
        and (jsonb_typeof(w)<>'number' or w::numeric not between 0 and 9999 or round(w::numeric,2)<>w::numeric)))
      then raise exception 'Invalid weight measurements'; end if;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets,
      'loadPoints',ceil((case when b->>'phase'='main' then 3.0 else 1.0 end)*volume/dose)::int));
    idx:=idx+1;
  end loop;
  if total_seconds>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then raise exception 'Timer exceeds workout duration'; end if;
  result:=finalize_session_v27(jsonb_set(jsonb_set(payload,'{blocks}',normalized),'{session,baseXp}',to_jsonb(earned)));
  update session_blocks s set completed_seconds=coalesce((entry->>'completedSeconds')::int,0),
    set_weights=array(select value::numeric from jsonb_array_elements_text(entry->'setWeights')),
    set_amounts=array(select value::int from jsonb_array_elements_text(entry->'setAmounts'))
    from jsonb_array_elements(payload->'blocks') entry
    where s.session_run_id=(result->>'sessionRunId')::uuid and s.block_index=(entry->>'blockIndex')::int;
  -- Mirror only the last measured load for older clients. Per-set history lives on the block.
  insert into weight_logs(user_id,exercise_name,weight_kg,set_count)
    select distinct on (exercise_name) hunter,exercise_name,set_weights[i],i
    from session_blocks s, generate_subscripts(s.set_weights,1) i
    where s.session_run_id=(result->>'sessionRunId')::uuid and set_weights[i] is not null
    order by exercise_name,block_index desc,i desc;
  return result;
end $$;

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
      v_coins := case when v_daily then 25 else 60 end;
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
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- Return one entry per movement even after hundreds of newer sets in other exercises.
create function public.latest_training_weights() returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(w)),'[]') from (
    select distinct on (exercise_name) exercise_name,weight_kg,set_count,logged_at
    from weight_logs where user_id=auth.uid() order by exercise_name,logged_at desc,id desc
  ) w
$$;
revoke execute on function public.latest_training_weights() from public,anon;
grant execute on function public.latest_training_weights() to authenticated;

-- Four seven-day windows from enrollment, using the same day boundary as missions.
create table public.training_cycles (
  hunter uuid references public.profiles(id) on delete cascade,
  started date not null,
  primary key(hunter,started)
);
alter table public.training_cycles enable row level security;
revoke all on public.training_cycles from public,anon,authenticated;

create function public.start_training_cycle() returns date language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date; current_start date;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found then raise exception 'Sign in to start a program'; end if;
  select max(started) into current_start from training_cycles where hunter=player;
  if current_start>today-28 then return current_start; end if;
  insert into training_cycles values(player,today);
  return today;
end $$;

-- Only progress on comparable, completed training days in this cycle. Keep holds,
-- repetitions and optional weights distinct. Never prescribe a heavier load.
create function public.program_rules() returns jsonb language plpgsql stable security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  started_on date; week_no int; goals jsonb:='{}';
begin
  select max(started) into started_on from training_cycles where hunter=player;
  week_no:=1+(today-started_on)/7;
  if week_no in (2,3) and not exists(select from fatigue_state where user_id=player and fatigue_value>50) then
    with days as (
      select distinct on (b.exercise_name,timezone('Asia/Manila',r.created_at)::date)
        b.exercise_name name,timezone('Asia/Manila',r.created_at)::date as day,b.target_reps target,
        b.target_sets sets,b.set_weights weights,r.mission_id mission,
        b.done and r.blocks_done=r.total_blocks and coalesce(r.perceived_effort,3)<=3 ok
      from session_runs r join session_blocks b on b.session_run_id=r.id
      where r.user_id=player and r.created_at>=started_on::timestamp at time zone 'Asia/Manila'
        and b.phase='main' and b.target_reps ~ '^[0-9]+s?$' and 0<any(b.set_amounts)
      order by b.exercise_name,timezone('Asia/Manila',r.created_at)::date desc,r.created_at desc,b.block_index desc
    ), recent as (
      select *,row_number() over(partition by name order by day desc) n from days
    )
    select coalesce(jsonb_object_agg(a.name,
      rtrim(a.target,'s')::int+case when b.ok and a.target=b.target and a.sets=b.sets and a.weights=b.weights
        then case when right(a.target,1)='s' then 5 else 1 end else 0 end),'{}')
      into goals from recent a left join recent b on b.name=a.name and b.n=2
      where a.n=1 and a.ok and (a.mission='daily-prescribed-session' or
        (b.ok and a.target=b.target and a.sets=b.sets and a.weights=b.weights));
  end if;
  return jsonb_build_object('start',started_on,'week',least(coalesce(week_no,0),5),'targets',goals);
end $$;

create function public.training_progress() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with rules as (select program_rules() value), anchor as (
    select coalesce((value->>'start')::date,
      date_trunc('week',timezone('Asia/Manila',now()))::date) start_day from rules
  ), history as (
    select b.exercise_name name, b.target_reps !~ '^[0-9]+$' timed,
      timezone('Asia/Manila',r.created_at)::date as day, r.id, r.created_at, r.perceived_effort effort,
      r.total_blocks=r.blocks_done complete,b.block_index,b.done,b.set_amounts amounts,
      b.set_weights weights,b.target_reps target,b.target_sets sets,b.completed_sets full_sets
    from session_runs r join session_blocks b on b.session_run_id=r.id
    where r.user_id=auth.uid() and b.phase='main' and 0<any(b.set_amounts)
  ), ordered as (
    select *,row_number() over(partition by name,timed order by created_at desc,id,block_index desc) n
    from history
  ), movements as (
    select name,timed,max(day) last_day,
      max((select max(v) from unnest(amounts) v)) best,
      max((select max(v) from unnest(weights) v)) heaviest,
      jsonb_agg(jsonb_build_object('day',day,'amounts',amounts,'weights',weights,
        'target',target,'sets',sets,'done',done,'effort',effort) order by n) filter(where n<=5) entries
    from ordered group by name,timed
  ), weeks as (
    select i+1 as week,start_day+i*7 first_day,count(distinct day) active,
      count(distinct id) filter(where complete) sessions,coalesce(sum(full_sets),0) sets,
      count(distinct id) filter(where not complete) partial,
      count(distinct id) filter(where effort>=4) hard
    from anchor cross join generate_series(-1,3) i
    left join history on day between start_day+i*7 and start_day+i*7+6
    group by i,start_day
  )
  select value||jsonb_build_object(
    'exercises',coalesce((select jsonb_agg(to_jsonb(m) order by last_day desc,name) from movements m),'[]'),
    'weeks',(select jsonb_agg(to_jsonb(w) order by week) from weeks w))
  from rules
$$;
revoke execute on function public.training_progress(),public.program_rules(),public.start_training_cycle() from public,anon;
grant execute on function public.training_progress(),public.program_rules(),public.start_training_cycle() to authenticated;

create or replace function public.valid_training_plan(kind text, tier text, optional boolean, blocks jsonb, limits_v text[],
  tuning jsonb, practice jsonb) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare
  catalog training_catalog%rowtype; template jsonb; entry jsonb; idx int; target text;
  scale_v float8; sets_v int; max_main int; expected int; omitted int;
  main_count int:=0; warm_count int:=0; cool_count int:=0;
  candidates jsonb[]:='{}'; pool jsonb[]; keys_v jsonb[]:='{}'; item jsonb; pos int;
  main_sets int; blocked text[]; warm int; cool int;
begin
  select * into catalog from training_catalog where workout=kind;
  if not found then return false; end if;
  select dose,sets,n into scale_v,main_sets,max_main from (values
    ('foundation',0.6,2,4),('starter',0.8,2,5),('builder',1,3,5),
    ('challenger',1,3,6),('performance',1,4,6)
  ) tiers(label,dose,sets,n) where label=tier;
  if not found then return false; end if;
  select array(select movement from training_moves where limits && limits_v) into blocked;
  for entry in select value from jsonb_array_elements(catalog.exercises) loop
    target:=entry->>2;
    sets_v:=(entry->>4)::int;
    if kind<>'return' and entry->>1='main' then
      sets_v:=greatest(1,(case when sets_v=1 then 1 else main_sets end)+coalesce((tuning->>'setReduction')::int,0));
      if tuning#>>'{program,week}'='4' then
        sets_v:=greatest(1,sets_v-1);
      end if;
      if target ~ '^[0-9]+s?$' then
        target:=greatest(case when right(target,1)='s' then 5 else 1 end,
          floor(rtrim(target,'s')::float8*coalesce((tuning->>'repMultiplier')::float8,1)*scale_v+0.5)::int)::text
          ||case when right(target,1)='s' then 's' else '' end;
        if coalesce((tuning->>'repMultiplier')::numeric,1)=1 and tuning#>'{program,targets}' ? (entry->>0) then
          target:=least(rtrim(target,'s')::int+case when right(target,1)='s' then 10 else 3 end,
            greatest(rtrim(target,'s')::int,(tuning->'program'->'targets'->>(entry->>0))::int))::text
            ||case when right(target,1)='s' then 's' else '' end;
        end if;
      end if;
    end if;
    candidates:=array_append(candidates,jsonb_build_array(entry->>0,entry->>1,target,entry->3,sets_v));
  end loop;
  for entry in select value from jsonb_array_elements(blocks) order by (value->>'blockIndex')::int loop
    if entry->>'exerciseName'=any(blocked) then return false; end if;
    item:=jsonb_build_array(entry->>'exerciseName',entry->>'phase',entry->>'targetReps',entry->'restSeconds',entry->'targetSets');
    case entry->>'phase'
      when 'warm-up' then warm_count:=warm_count+1;
      when 'cool-down' then cool_count:=cool_count+1;
      when 'main' then main_count:=main_count+1;
      else return false;
    end case;
    if main_count=1 and item=practice then continue; end if;
    keys_v:=array_append(keys_v,item);
  end loop;
  if main_count<1 then return false; end if;
  <<variants>>
  for template in select value from jsonb_array_elements(catalog.variants) loop
    expected:=least(max_main,jsonb_array_length(template)-2);
    omitted:=0; warm:=0; cool:=0; pool:='{}';
    for idx in select value::int from jsonb_array_elements_text(template) loop
      item:=candidates[idx+1];
      if item->>0=any(blocked) then
        if item->>1='main' then omitted:=omitted+1; end if;
        continue;
      end if;
      if item->>1='warm-up' then warm:=1; end if;
      if item->>1='cool-down' then cool:=1; end if;
      pool:=array_append(pool,item);
    end loop;
    if warm_count<>warm or cool_count<>cool or main_count>expected
      or main_count>cardinality(pool)-warm-cool
      or (not optional and main_count<expected-omitted) then continue; end if;
    foreach item in array keys_v loop
      pos:=array_position(pool,item);
      if pos is null and optional and item->>1='main' then
        -- Time-budget workouts may reduce sets, never the target per set.
        select i into pos from generate_subscripts(pool,1) i where pool[i]-4=item-4
          and (item->>4)::int between 1 and (pool[i]->>4)::int limit 1;
      end if;
      if pos is null then continue variants; end if;
      pool[pos]:=null;
    end loop;
    return true;
  end loop;
  return false;
end $$;
revoke execute on function public.valid_training_plan(text,text,boolean,jsonb,text[],jsonb,jsonb) from public,anon,authenticated;

create or replace function public.begin_training(payload jsonb) returns boolean language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); info jsonb:=payload->'session'; run_id text:=info->>'clientRunId';
  mission text:=info->>'missionId'; kind text:=info->>'workoutType'; tier_v text:=info->>'tier';
  optional boolean:=mission in ('general-training','focus-session');
  original training_plans%rowtype; blocks_v jsonb; limits_v text[]; tuning jsonb; practice jsonb;
  b jsonb; opt jsonb; allowed jsonb; choices jsonb:='[]'; target text;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found or run_id is null or length(run_id) not between 1 and 128 then raise exception 'Missing hunter or session ID'; end if;
  if mission='exam' then raise exception 'Use a camera exam in the Arena'; end if;
  if mission is null or mission not in ('first-prescribed-session','daily-prescribed-session','weekly-strength-sessions',
    'weekly-cardio-sessions','general-training','focus-session')
    or (mission='weekly-cardio-sessions' and kind<>'cardio-endurance')
    or (mission='weekly-strength-sessions' and kind not in ('upper-body','lower-body','full-body'))
    or kind is null or kind='return' then raise exception 'Workout does not match this mission'; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 8
    then raise exception 'Missing workout blocks'; end if;
  blocks_v:=training_blocks(payload->'blocks');
  if exists(select from jsonb_array_elements(blocks_v) with ordinality as entries(e,n)
    where e->'blockIndex' is distinct from to_jsonb(n-1) or e->>'targetSets' is null or
      (e->>'targetSets') !~ '^[1-5]$' or jsonb_typeof(e->'targetSets')<>'number'
      or (e->>'phase'='warm-up' and n<>1) or (e->>'phase'='cool-down' and n<>jsonb_array_length(blocks_v)))
    then raise exception 'Invalid training sequence'; end if;
  select * into original from training_plans where hunter=player and run_key=run_id;
  if found then
    if original.header<>training_header(info) or original.blocks<>blocks_v then raise exception 'This workout is already locked'; end if;
    return true;
  end if;
  if exists(select from session_runs where user_id=player and client_run_id=run_id) then raise exception 'Workout already saved'; end if;
  select array(select area from movement_restrictions where user_id=player and cleared_at is null
    and reported_at>now()-interval '14 days') into limits_v;
  select next_session_tuning into tuning from adaptation_profile where user_id=player;
  if mission='daily-prescribed-session' then
    tuning:=coalesce(tuning,'{}')||jsonb_build_object('program',program_rules());
    -- An exam preparation block can have a smaller target only if it matches a recorded missed stage.
    with latest as (
      select distinct on (mode) mode,results,movements,passed,finished_at from arena_runs
      where user_id=player and finished_at is not null and not interrupted order by mode,finished_at desc,id desc
    ), focus as (
      select movements[cardinality(results)] move,greatest(1,floor(results[cardinality(results)]*.7)::int) amount,passed,finished_at
      from latest where (mode='rank' and not passed) or timezone('Asia/Manila',finished_at)::date>=timezone('Asia/Manila',now())::date-7
      order by (mode='rank' and not passed) desc,finished_at desc limit 1
    )
    select jsonb_build_array(case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end,
      'main',case when move='plank' then least(30,amount)::text||'s' else least(12,amount)::text end,45,1)
      into practice from focus where not passed and move is not null and not exists(
        select from session_runs r join session_blocks b on r.id=b.session_run_id
        where r.user_id=player and r.created_at>=focus.finished_at and r.blocks_done=r.total_blocks
          and b.done and b.phase='main'
          and b.exercise_name=case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end
          and (case when move='plank' then b.completed_seconds else b.completed_reps end)>0
      );
  end if;
  if optional and kind='mobility-recovery' and blocks_v#>>'{0,exerciseName}'='Cat-cow stretch' and tier_v='foundation'
    then kind:='return'; end if;
  if not valid_training_plan(kind,tier_v,optional,blocks_v,limits_v,tuning,practice)
    then raise exception 'Training plan changed. Reopen Training to refresh your exercises and targets.'; end if;
  for b in select value from jsonb_array_elements(blocks_v) loop
    allowed:=jsonb_build_array(b);
    for opt in select o from training_moves m cross join lateral jsonb_array_elements(m.alternatives) o
      join training_moves alt on alt.movement=o->>0
      where m.movement=b->>'exerciseName' and not (alt.limits && limits_v)
        and (o->>2 is null or (payload->'equipment') ? (o->>2)) loop
      target:=opt->>1;
      if target ~ '^[0-9]+$' and b->>'targetReps' ~ '^[0-9]+$' then
        target:=least(target::int,(b->>'targetReps')::int)::text;
      end if;
      allowed:=allowed||jsonb_build_array(b||jsonb_build_object('exerciseName',opt->>0,'targetReps',target));
    end loop;
    choices:=choices||jsonb_build_array(allowed);
  end loop;
  insert into training_plans(hunter,run_key,header,blocks,choices) values(player,run_id,training_header(info),blocks_v,choices);
  return true;
end $$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with latest_rank as (
    select finished_at from arena_runs where user_id=auth.uid() and mode='rank' and finished_at is not null
      and not interrupted order by finished_at desc,id desc limit 1
  ), measured as (
    select movement,score,finished_at,true as benchmark from movement_checks where user_id=auth.uid() and finished_at is not null
    union all
    select a.movements[i],a.results[i],a.finished_at,false from arena_runs a,generate_subscripts(a.results,1) i
      where a.user_id=auth.uid() and a.finished_at is not null and not a.interrupted
  ), records as (
    select movement,max(score) best,
      max(score) filter(where finished_at>=now()-interval '28 days') recent,
      max(score) filter(where finished_at>=now()-interval '28 days'
        and finished_at>(select finished_at from latest_rank)) recent_since_exam,
      max(finished_at) last_at,max(score) filter(where benchmark) as benchmark,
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

-- 20270106_phase38_39_arena.sql
-- One shared reset window for public matchmaking and consent-based rematches.
alter table public.arena_duels add column ranked boolean not null default false,
  add column host_score int, add column guest_score int, add column rating_delta int;
create table public.rival_queue(
  player uuid primary key references public.profiles(id) on delete cascade,
  rematch uuid references public.arena_duels(id) on delete cascade,
  expires timestamptz not null default now()+interval '24 hours'
);
alter table public.rival_queue enable row level security;
revoke all on public.rival_queue from public,anon,authenticated;

create function public.rival_rating(player uuid) returns int language sql stable security definer
set search_path=public,pg_temp as $$
  select 1000+coalesce(sum(case when host=player then rating_delta else -rating_delta end),0)::int
  from arena_duels where ranked and not cancelled and player in (host,guest)
$$;

-- A closed match has exactly one settlement, including draws. No client-supplied points.
create function public.close_duels(player uuid) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare game arena_duels%rowtype; a int; b int;
begin
  for game in select * from arena_duels where player in (host,guest) and guest is not null
    and ends_at<=now() and not cancelled and host_score is null order by ends_at for update loop
    select count(*) filter(where user_id=game.host),count(*) filter(where user_id=game.guest) into a,b
    from arena_runs where user_id in (game.host,game.guest) and passed and mode in ('daily','weekly')
      and started_at>=game.starts_at and finished_at<game.ends_at
      and (not game.shared_resets or period between timezone('Asia/Manila',game.starts_at)::date
        and timezone('Asia/Manila',game.ends_at)::date-1);
    update arena_duels set host_score=a,guest_score=b,
      rating_delta=case when game.ranked then sign(a-b)::int*16 else 0 end where id=game.id;
  end loop;
end $$;
revoke execute on function public.rival_rating(uuid),public.close_duels(uuid) from public,anon,authenticated;

alter function public.arena_duel(jsonb) rename to private_duel_v37;
revoke execute on function public.private_duel_v37(jsonb) from public,anon,authenticated;
create function public.arena_duel(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if payload->>'action' in ('create','join') then
    perform pg_advisory_xact_lock(39001);
    if exists(select from rival_queue where player=auth.uid() and expires>now()) then
      raise exception 'Leave matchmaking before opening a private duel';
    end if;
  end if;
  return private_duel_v37(payload);
end $$;

create function public.rival_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); op text:=payload->>'action'; other uuid; old_game uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  pending rival_queue%rowtype; history jsonb; active boolean; is_ranked boolean;
begin
  if me is null or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  if op is null or op not in ('list','queue','leave','rematch') then raise exception 'Invalid rival request'; end if;
  -- Serialize joins across the private and ranked entry points, including simultaneous rematches.
  perform pg_advisory_xact_lock(39001);
  perform close_duels(me);
  delete from rival_queue where expires<=now();
  select exists(select from arena_duels where me in (host,guest) and not cancelled and ends_at>now()) into active;
  if op='leave' then
    delete from rival_queue where player=me;
  elsif op in ('queue','rematch') then
    if active then raise exception 'Finish your open duel first'; end if;
    if op='rematch' then
      select id,case when host=me then guest else host end into old_game,other from arena_duels
        where me in (host,guest) and guest is not null and id::text=payload->>'code'
          and not cancelled and ends_at<=now();
      if old_game is null or social_blocked(other) then raise exception 'Rematch unavailable'; end if;
      if not exists(select from rival_queue where player=other and rematch=old_game) then other:=null; end if;
    else
      if exists(select from skill_equips where user_id=me and skill_id='stealth')
        then raise exception 'Disable Stealth to enter ranked matchmaking'; end if;
      select player into other from rival_queue q where player<>me and rematch is null
        and not social_blocked(player) and not exists(select from skill_equips where user_id=player and skill_id='stealth')
        and not exists(select from arena_duels d where q.player in (d.host,d.guest) and not d.cancelled and d.ends_at>now())
        order by abs(rival_rating(player)-rival_rating(me)),expires,player limit 1;
    end if;
    if other is null then
      insert into rival_queue(player,rematch) values(me,old_game)
        on conflict(player) do update set rematch=excluded.rematch,expires=excluded.expires;
    else
      if exists(select from arena_duels where other in (host,guest) and not cancelled and ends_at>now())
        then raise exception 'Opponent busy'; end if;
      delete from rival_queue where player in (me,other);
      insert into arena_duels(host,guest,starts_at,ends_at,shared_resets,ranked)
        values(other,me,opens,opens+interval '7 days',true,op='queue');
    end if;
  end if;
  select * into pending from rival_queue where player=me;
  select ranked into is_ranked from arena_duels where me in (host,guest) and not cancelled
    and guest is not null and not social_blocked(case when host=me then guest else host end)
    order by ends_at desc limit 1;
  with recent as (
    select d.id,d.ends_at,d.ranked,case when host=me then guest else host end rival,
      case when host=me then host_score else guest_score end mine,
      case when host=me then guest_score else host_score end theirs,
      case when host=me then rating_delta else -rating_delta end delta
    from arena_duels d where me in (host,guest) and not cancelled and host_score is not null
      and not social_blocked(case when host=me then guest else host end)
  ), visible as (
    select r.id,p.name,r.ends_at,r.mine,r.theirs,r.delta,r.ranked,
      count(*) over(partition by rival) meetings,
      count(*) filter(where mine>theirs) over(partition by rival) wins,
      count(*) filter(where mine<theirs) over(partition by rival) losses,
      exists(select from rival_queue where player=rival and rematch=r.id) requested
    from recent r join profiles p on p.id=r.rival order by ends_at desc limit 20
  )
  select coalesce(jsonb_agg(to_jsonb(v) order by ends_at desc),'[]') into history from visible v;
  return jsonb_build_object('rating',rival_rating(me),'ranked',coalesce(is_ranked,false),
    'expires',pending.expires,'rematch',pending.rematch,'history',history,'match',private_duel_v37('{"action":"list"}'));
end $$;
revoke execute on function public.rival_hub(jsonb),public.arena_duel(jsonb) from public,anon;
grant execute on function public.rival_hub(jsonb),public.arena_duel(jsonb) to authenticated;

create function public.clear_blocked_rematches() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  delete from rival_queue q using arena_duels d where q.rematch=d.id
    and (d.host,d.guest) in ((new.owner_id,new.blocked_id),(new.blocked_id,new.owner_id));
  return new;
end $$;
create trigger clear_blocked_rematches after insert on public.hunter_blocks for each row
  execute function public.clear_blocked_rematches();

-- After the existing phase and exam checks, before the restriction trigger.
create function public.encounter_rules() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  pattern int; order_v int[]; split_at int; attack text; amount int; back int;
begin
  if new.mode='rank' and new.target='Monarch' and not exists(
    select from arena_runs where user_id=new.user_id and mode='survival' and passed
      and cardinality(results)>=9
  ) then raise exception 'Bank nine Survival stages to qualify for Monarch';
  elsif new.mode='survival' then
    pattern:=daily_card(new.period)%3;
    -- Opening and overtime stay fixed. Later rounds remix the same work for all players.
    order_v:=case pattern when 0 then array[1,2,3,6,5,4,7,8,9]
      when 1 then array[1,2,3,5,6,4,9,7,8] else array[1,2,3,4,5,6,9,8,7] end;
    select array_agg(new.movements[i] order by n),array_agg(new.goals[i] order by n)
      into new.movements,new.goals from unnest(order_v) with ordinality t(i,n);
  elsif new.mode='raid' and new.boss_phase>0 then
    -- Warden splits squats. Sovereign splits the hold. Core moves the larger half to the finish.
    attack:=case when ((new.period-date '2020-01-06')/7)%2=0 then 'squat' else 'plank' end;
    split_at:=array_position(new.movements,attack);
    amount:=new.goals[split_at];
    back:=case when new.boss_phase=1 then amount/3 else amount-amount/3 end;
    new.movements:=array_remove(new.movements,attack);
    new.goals:=new.goals[1:split_at-1]||new.goals[split_at+1:3];
    new.movements:=array[attack]||new.movements||array[attack];
    new.goals:=array[amount-back]||new.goals||array[back];
  end if;
  return new;
end $$;
create trigger zy_encounter_rules before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.encounter_rules();

-- Keep fingerprints only. A replay with a different clock origin is still a replay.
create table public.relative_traces(
  fingerprint text primary key, hunter uuid not null references public.profiles(id) on delete cascade
);
alter table public.relative_traces enable row level security;
revoke all on public.relative_traces from public,anon,authenticated;
create function public.check_relative_trace(frames jsonb) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare signature text;
begin
  select md5(jsonb_agg(jsonb_build_array((f->>0)::int-(frames->0->>0)::int,
    (f->>1)::int,(f->>2)::int,(f->>3)::int,(f->>4)::int) order by n)::text)
    into signature from jsonb_array_elements(frames) with ordinality t(f,n);
  insert into relative_traces values(signature,auth.uid()) on conflict do nothing;
  if not found then raise exception 'Duplicate movement recording. Start a new camera check.'; end if;
end $$;
alter function public.submit_arena_stage(jsonb) rename to score_stage_v37;
alter function public.submit_benchmark(jsonb) rename to score_benchmark_v37;
revoke execute on function public.score_stage_v37(jsonb),public.score_benchmark_v37(jsonb),public.check_relative_trace(jsonb)
  from public,anon,authenticated;
create function public.submit_arena_stage(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare idx int:=(payload->>'stage')::int; prior int; result jsonb;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select cardinality(results) into prior from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid();
  result:=score_stage_v37(payload);
  if idx>prior and (result->'results'->>(idx-1))::int>=(result->'goals'->>(idx-1))::int then
    perform check_relative_trace(payload->'frames');
  end if;
  return result;
end $$;
create function public.submit_benchmark(payload jsonb) returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare fresh boolean; result int;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select finished_at is null into fresh from movement_checks where id=(payload->>'id')::uuid and user_id=auth.uid();
  result:=score_benchmark_v37(payload);
  if fresh then perform check_relative_trace(payload->'frames'); end if;
  return result;
end $$;
revoke execute on function public.submit_arena_stage(jsonb),public.submit_benchmark(jsonb) from public,anon;
grant execute on function public.submit_arena_stage(jsonb),public.submit_benchmark(jsonb) to authenticated;

-- 20270107_phase40_41_rewards.sql
-- Keep pinned rewards separate from paid inventory and the existing visibility opt-in.
create table public.trophy_display(
  hunter uuid primary key references public.profiles(id) on delete cascade,
  pins text[] not null default '{}'
);
alter table public.trophy_display enable row level security;
revoke all on public.trophy_display from public,anon,authenticated;

create function public.hunter_collection() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with today as (select timezone('Asia/Manila',now())::date day_key),
  mine as materialized (
    select mode,target,period,raid_clan,finished_at,results,goals,passed
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), wins as (
    select distinct raid_clan,date_trunc('week',period::timestamp)::date monday
      from mine where mode='raid' and passed
  ), bosses as (
    select case when ((w.monday-date '2020-01-06')/7)%2=0 then 'warden' else 'sovereign' end prize
    from wins w join arena_runs a on a.raid_clan=w.raid_clan and a.mode='raid' and a.passed
      and a.period between w.monday and w.monday+6
    group by w.monday,w.raid_clan
    having count(distinct a.user_id)>=2 and raid_steps(array_agg(a.boss_phase))=3
  ), seasons as (
    select season,clears,division from season_scores where hunter=auth.uid()
  ), sprint as (
    select to_char(period,'YYYY-MM') season,count(distinct period) n from mine
      where passed and mode='daily' and extract(day from period)<=7
        and championship_trial(mode,period,finished_at) group by 1
  ), progress as (
    select coalesce(max(i),0) best from mine,generate_subscripts(results,1) i
      where mode='survival' and results[i]>=goals[i]
  ), earned as (
    select 'rank-'||target prize from mine where mode='rank' and passed
    union select prize from bosses
    union select 'endless-'||n from (values(9),(12),(18)) marks(n),progress where best>=n
    union select 'podium-'||place from season_places,today where hunter=auth.uid()
      and season<to_char(day_key,'YYYY-MM') and place<=3
    union select 'sprint' from sprint where n>=3
    union select 'season-'||n from (values(4),(8),(12)) tiers(n),seasons where clears>=n
    union select 'prestige' where (select count(*) from seasons where clears>=12)>=3
    union select 'rival' from arena_duels where ranked and not cancelled and
      ((host=auth.uid() and host_score>guest_score) or (guest=auth.uid() and guest_score>host_score))
  )
  select jsonb_build_object(
    'banked',exists(select from mine where mode='survival' and passed and cardinality(results)>=9),
    'pins',coalesce((select pins from trophy_display where hunter=auth.uid()),'{}'::text[]),
    'earned',coalesce((select jsonb_agg(prize order by prize) from earned),'[]'),
    'prestige',(select count(*) from seasons where clears>=12),
    'sprint',coalesce((select n from sprint where season=to_char(day_key,'YYYY-MM')),0),
    'sprintOpen',extract(day from day_key)<=7,
    'history',coalesce((select jsonb_agg(to_jsonb(s) order by season desc) from seasons s
      where season<to_char(day_key,'YYYY-MM')),'[]')
  ) from today
$$;

create function public.pin_trophies(payload jsonb) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare items jsonb:=payload->'items'; chosen text[]; earned jsonb;
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>3 then
    raise exception 'Choose up to three trophies'; end if;
  chosen:=array(select jsonb_array_elements_text(items));
  earned:=hunter_collection()->'earned';
  if cardinality(chosen)<>(select count(distinct item) from unnest(chosen) item)
    or not (earned ?& chosen) then raise exception 'Choose distinct earned trophies'; end if;
  insert into trophy_display(hunter,pins) values(auth.uid(),chosen)
    on conflict(hunter) do update set pins=excluded.pins;
end $$;

create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit,coalesce(t.pins,'{}') as pins from public.hunter_directory d
    join public.training_preferences p on p.user_id=d.id
    left join public.trophy_display t on t.hunter=d.id
    where p.showcase and not social_blocked(d.id);
-- Count titles by private hunter ID, even when two names match. Only expose visible champions.
create or replace function public.podium_record() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with past as materialized (
    select * from season_places where season<to_char(timezone('Asia/Manila',now()),'YYYY-MM') and place<=3
  ), champions as (
    select *,count(*) over(partition by hunter,division) titles from past where place=1
  )
  select jsonb_build_object(
    'division',(select division from season_scores where hunter=auth.uid() and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),
    'podiums',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'place',place,'clears',clears)
      order by season desc) from past where hunter=auth.uid()),'[]'),
    'champions',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'name',p.name,'clears',clears,'titles',titles)
      order by season desc,division,p.name) from champions join profiles p on p.id=hunter
      where arena_visible(hunter) and not social_blocked(hunter)),'[]')
  )
$$;

alter function public.arena_journal() rename to arena_journal_v39;
revoke execute on function public.arena_journal_v39() from public,anon,authenticated;
create function public.arena_journal() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  select arena_journal_v39()||jsonb_build_object('collection',hunter_collection())
$$;
revoke execute on function public.arena_journal(),public.hunter_collection(),public.pin_trophies(jsonb) from public,anon,authenticated;
grant execute on function public.arena_journal(),public.pin_trophies(jsonb) to authenticated;

-- 20270108_phase42_training.sql
-- Training quality and replayable receipts. Keep the public streak wrapper.

create or replace function public.finalize_session_v33(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); run_id text:=payload#>>'{session,clientRunId}'; result jsonb;
  plan training_plans%rowtype; measured jsonb; seconds_logged int;
  pause_v int:=coalesce((payload#>>'{session,pauseSeconds}')::int,0);
  block_score numeric; diff_score numeric; rest_budget numeric:=0; rest_ratio numeric; sqs int;
  b jsonb; rests jsonb; target int; gaps int; rest_taken numeric:=0;
  recorded boolean; credited numeric:=0;
begin
  perform 1 from progression_state where user_id=player for update;
  select receipt into result from session_runs where user_id=player and client_run_id=run_id;
  if found then return result; end if;
  select * into plan from training_plans where hunter=player and run_key=run_id;
  if not found then raise exception 'No registered training plan. Start this workout from Training while online.'; end if;
  measured:=training_blocks(payload->'blocks');
  if training_header(payload->'session')<>plan.header
    or jsonb_array_length(measured) is distinct from jsonb_array_length(plan.blocks)
    or exists(select from jsonb_array_elements(measured) with ordinality as entries(e,n)
      where not exists(select from jsonb_array_elements(plan.choices->(n::int-1)) choice where choice=e))
    then raise exception 'Workout does not match the registered plan'; end if;
  select sum(coalesce((entry->>'completedSeconds')::int,0)) into seconds_logged from jsonb_array_elements(payload->'blocks') entry;
  if pause_v<0 or jsonb_typeof(coalesce(payload->'feedback','[]'))<>'array'
    or jsonb_array_length(payload->'feedback')>jsonb_array_length(measured)
    or exists(select from jsonb_array_elements_text(payload->'feedback') f
      where f is null or f not in ('too-easy','too-hard','just-right'))
    then raise exception 'Invalid session feedback or pause'; end if;

  -- Only intervals between logged sets count. A skip is zero. Extra time
  -- cannot compensate for another skipped interval or for a paused timer.
  select bool_or(entry ? 'restTaken') into recorded from jsonb_array_elements(payload->'blocks') entry;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    gaps:=greatest(0,(b->>'completedSets')::int-1);
    target:=(b->>'restSeconds')::int;
    rest_budget:=rest_budget+gaps::numeric*target;
    if recorded then
      rests:=b->'restTaken';
      if jsonb_typeof(rests) is distinct from 'array' or jsonb_array_length(rests)<>gaps
        or exists(select from jsonb_array_elements(rests) n where jsonb_typeof(n)<>'number'
          or n::numeric<>trunc(n::numeric) or n::numeric not between 0 and target)
        then raise exception 'Invalid rest measurements'; end if;
      rest_taken:=rest_taken+(select coalesce(sum(n::numeric),0) from jsonb_array_elements(rests) n);
    end if;
  end loop;
  if seconds_logged+rest_taken>extract(epoch from clock_timestamp()-plan.registered_at)+1 then
    raise exception 'Timer exceeds registered workout duration'; end if;
  if seconds_logged+rest_taken>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then
    raise exception 'Timer exceeds workout duration'; end if;
  -- Older builds reported no rest measurements. Preserve a neutral estimate.
  credited:=case when recorded then rest_taken else rest_budget/2 end;
  rest_ratio:=case when rest_budget>0 then credited/rest_budget else 1 end;
  select count(*) filter(where (entry->>'done')::boolean)*40.0/count(*)
    into block_score from jsonb_array_elements(payload->'blocks') entry;
  select coalesce(count(*) filter(where rating='just-right')*25.0/nullif(count(*),0),15)
    into diff_score from jsonb_array_elements_text(payload->'feedback') rating;
  sqs:=least(case when pause_v>900 then 60 else 100 end,round(block_score+diff_score+14+rest_ratio*15));
  payload:=jsonb_set(payload,'{session,sqs}',to_jsonb(sqs));
  payload:=jsonb_set(payload,'{session,sqsComponents}',jsonb_build_object(
    'blockScore',round(block_score),'diffScore',round(diff_score),'formScore',14,
    'restScore',round(rest_ratio*15),'pauseCapped',pause_v>900,'restComplianceRatio',rest_ratio,
    'restBudget',rest_budget,'restTaken',case when recorded then rest_taken end));
  result:=finalize_session_v31(payload);
  result:=result||jsonb_build_object('sqs',sqs,'sqsComponents',payload#>'{session,sqsComponents}');
  update session_runs set receipt=result where user_id=player and client_run_id=run_id;
  delete from training_plans where hunter=player and run_key=run_id;
  return result;
end $$;
revoke execute on function public.finalize_session_v33(jsonb) from public,anon,authenticated;

-- 20270109_phase43_progression.sql
-- Level rewards belong to the transaction that earns them. A skipped screen,
-- a multi-level gain or a lost response must not lose an unlock.

revoke update(strength,speed,stamina,discipline,pending_calibration,last_calibration_date,
  unlocked_title_modifiers) on public.progression_state from public,anon,authenticated;

create function public.level_modifiers(lvl int) returns jsonb language sql immutable
set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(name order by threshold),'[]'::jsonb)
  from (values (5,'Focused'),(15,'Resolute'),(20,'Relentless'),(25,'Fearless'),(40,'Legendary')) t(threshold,name)
  where threshold<=lvl
$$;

create function public.apply_level_modifiers() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare item text;
begin
  if tg_op='INSERT' or new.level is distinct from old.level then
    for item in select jsonb_array_elements_text(level_modifiers(new.level)) loop
      if not new.unlocked_title_modifiers ? item then
        new.unlocked_title_modifiers:=new.unlocked_title_modifiers||jsonb_build_array(item);
      end if;
    end loop;
  end if;
  if new.equipped_title_modifier is not null and
     (tg_op='INSERT' or new.equipped_title_modifier is distinct from old.equipped_title_modifier)
     and not new.unlocked_title_modifiers ? new.equipped_title_modifier then
    raise exception 'Earn this title before equipping it';
  end if;
  return new;
end $$;
create trigger level_modifiers_on_progress before insert or update of level,equipped_title_modifier
on public.progression_state for each row execute function public.apply_level_modifiers();

-- Preserve previous unlocks and fill in missing milestones for existing hunters.
update public.progression_state p set unlocked_title_modifiers=p.unlocked_title_modifiers||
  (select jsonb_agg(item order by n) from jsonb_array_elements_text(level_modifiers(p.level))
   with ordinality as earned(item,n) where not p.unlocked_title_modifiers ? item)
where not p.unlocked_title_modifiers @> level_modifiers(p.level);

-- Calibration is self-reported. It can raise a baseline to at most 100,
-- never change discipline, rank, earned rewards, or lower trained stats.
create or replace function public.complete_stat_calibration(stat_payload jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p progression_state%rowtype;
begin
  if auth.uid() is null or not exists(select from profiles where id=auth.uid() and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  if jsonb_typeof(stat_payload) is distinct from 'object'
    or not (stat_payload ?| array['strength','speed','stamina'])
    or exists(select from jsonb_each(stat_payload) entry where entry.key not in ('strength','speed','stamina','discipline')
      or jsonb_typeof(entry.value)<>'number' or entry.value::text !~ '^[0-9]{1,3}$'
      or entry.value::numeric>100 or (entry.key='discipline' and entry.value<>'0'::jsonb))
    then raise exception 'Invalid calibration scores'; end if;
  update progression_state set
    strength=greatest(strength,(stat_payload->>'strength')::int),
    speed=greatest(speed,(stat_payload->>'speed')::int),
    stamina=greatest(stamina,(stat_payload->>'stamina')::int),
    last_calibration_date=now(),pending_calibration=false
  where user_id=auth.uid() returning * into strict p;
  return jsonb_build_object('strength',p.strength,'speed',p.speed,'stamina',p.stamina,
    'discipline',p.discipline,'lastCalibrationDate',p.last_calibration_date,'pendingCalibration',p.pending_calibration);
end $$;
revoke execute on function public.apply_level_modifiers(),public.complete_stat_calibration(jsonb) from public,anon;
grant execute on function public.complete_stat_calibration(jsonb) to authenticated;

-- 20270110_phase44_economy.sql
-- Gold retains the existing coins balance. All new currencies are server-owned.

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

-- 20270111_phase45_48_forge.sql
-- Earned identity and collectibles. No loadout table influences movement scoring.

create table public.forge_catalog(
  item text primary key, label text unique not null, art int not null unique,
  slot text not null, required_rank text not null, gold int not null check(gold>=0),
  tokens int not null check(tokens>=0), iron int not null check(iron>=0),
  mastery text, unique(item,slot)
);
insert into public.forge_catalog values
  ('ember','Ember Wolf',0,'Companion','E',300,0,0,'daily'),
  ('frost','Frost Lynx',1,'Companion','D',600,0,0,'weekly'),
  ('storm','Storm Falcon',2,'Companion','C',1000,0,0,'survival'),
  ('abyss','Abyss Serpent',3,'Companion','B',1500,0,0,'raid'),
  ('shadow','Shadow Dragon',4,'Companion','A',2500,0,0,'survival'),
  ('phoenix','Celestial Phoenix',5,'Companion','S',4000,0,0,'weekly'),
  ('leviathan','Void Leviathan',6,'Companion','SS',6000,0,0,'raid'),
  ('eternal','Eternal Sovereign',7,'Companion','Monarch',10000,0,0,'survival'),
  ('sentinel','Warden Sentinel',8,'Companion','E',0,0,0,'raid'),
  ('arc','Arc Katana',9,'Weapon','E',180,0,0,null),
  ('veil','Veil Armor',10,'Armor','D',450,3,0,null),
  ('solar','Solar Wings',11,'Back','C',900,12,0,null),
  ('helm','Warden Helmet',12,'Head','E',300,0,3,null),
  ('plate','Warden Armor',13,'Armor','E',600,0,5,null),
  ('blade','Warden Greatsword',14,'Weapon','E',1000,0,8,null),
  ('aura','Warden Aura',15,'Aura','E',0,0,0,null);
create table public.forge_inventory(
  hunter uuid references public.profiles(id) on delete cascade,
  item text, slot text not null, worn boolean not null default false,
  acquired timestamptz not null default clock_timestamp(),
  sessions int not null default 0, clears int not null default 0,
  juvenile timestamptz, awakened timestamptz, ascended timestamptz,
  primary key(hunter,item), foreign key(item,slot) references public.forge_catalog(item,slot)
);
create unique index one_per_slot on public.forge_inventory(hunter,slot) where worn;
create index forge_ownership on public.forge_inventory(item);
alter table public.forge_catalog enable row level security;
alter table public.forge_inventory enable row level security;
revoke all on public.forge_catalog,public.forge_inventory from public,anon,authenticated;

-- Exactly one progress update per committed full workout or newly cleared run.
-- The final mastery clear must happen after awakening. Survival overtime never double counts.
create function public.advance_companion() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if tg_table_name='session_runs' then
    if new.blocks_done=new.total_blocks and new.total_blocks>0 and new.mission_id<>'exam' then
      update forge_inventory set sessions=sessions+1,juvenile=case when sessions=9 then now() else juvenile end
        where hunter=new.user_id and worn and slot='Companion' and sessions<10;
    end if;
  elsif new.passed and old.passed is not true and new.finished_at is not null then
    update forge_inventory i set
      clears=least(15,clears+1),
      awakened=case when clears=14 then now() else awakened end,
      ascended=case when awakened is not null and c.mastery=new.mode then now() else ascended end
      from forge_catalog c where i.item=c.item and i.hunter=new.user_id and i.worn and i.slot='Companion'
      and juvenile is not null and ascended is null;
  end if;
  return new;
end $$;
revoke execute on function public.advance_companion() from public,anon,authenticated;
create trigger companion_training after insert on public.session_runs for each row execute function public.advance_companion();
create trigger companion_trials after update of passed on public.arena_runs for each row execute function public.advance_companion();

-- Freeze credit for a cooperative boss win once the contributing player visits the forge.
create table public.forge_victories(
  hunter uuid references public.profiles(id) on delete cascade, monday date, primary key(hunter,monday)
);
alter table public.forge_victories enable row level security;
revoke all on public.forge_victories from public,anon,authenticated;

create function public.forge_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); command text:=coalesce(payload->>'action','view');
  wanted text:=payload->>'item'; p progression_state%rowtype; offer forge_catalog%rowtype;
  wins int; items jsonb; events jsonb; before_id bigint:=(payload->>'before')::bigint;
begin
  if player is null then raise exception 'Sign in to access the forge'; end if;
  if payload ? 'owner' and payload->>'owner' is distinct from player::text then raise exception 'Account changed'; end if;
  select * into strict p from progression_state where user_id=player for update;
  -- Report a coarse adoption rate without exposing any list of owners.
  if command='rarity' then
    return (select jsonb_build_object('percent',
      case when total>=20 then round(100.0*owners/total,1) end)
      from (select count(*) total,count(i.hunter) owners from profiles h
        left join forge_inventory i on i.hunter=h.id and i.item=wanted
        where h.onboarding_completed_at is not null) counts);
  end if;
  if command='history' then
    select coalesce(jsonb_agg(to_jsonb(event) order by event.id desc),'[]') into events from (
      select id,reason,gold,tokens,iron,recorded_at,balance,token_balance,iron_balance
      from wallet_events where hunter=player and (before_id is null or id<before_id) order by id desc limit 21
    ) event;
    return events;
  end if;
  insert into forge_victories(hunter,monday)
    with my_weeks as (
      select distinct raid_clan,date_trunc('week',period::timestamp)::date monday
        from arena_runs where user_id=player and mode='raid' and passed and raid_clan is not null
    )
    select player,w.monday from my_weeks w join arena_runs a on a.raid_clan=w.raid_clan
      and a.mode='raid' and a.passed and a.period between w.monday and w.monday+6
    group by w.raid_clan,w.monday having count(distinct a.user_id)>=2 and raid_steps(array_agg(a.boss_phase))=3
    on conflict do nothing;
  select count(*) into wins from forge_victories where hunter=player;
  if command<>'view' then
    select * into offer from forge_catalog where item=wanted;
    if not found then raise exception 'Unknown item'; end if;
    if command='buy' then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then
        if sysfit_rank_index(p.rank)<sysfit_rank_index(offer.required_rank) then raise exception 'Hunter rank required'; end if;
        if wanted='sentinel' and wins<10 then raise exception 'Win ten weekly clan raids'; end if;
        if wanted='aura' and (select count(*) from forge_inventory where hunter=player and item in ('helm','plate','blade'))<>3
          then raise exception 'Craft all three Warden pieces first'; end if;
        if p.coins<offer.gold or p.hunter_tokens<offer.tokens or p.iron_fragments<offer.iron
          then raise exception 'Insufficient currency or materials'; end if;
        insert into forge_inventory(hunter,item,slot) values(player,offer.item,offer.slot);
        if offer.gold+offer.tokens+offer.iron>0 then
          perform set_config('sysfit.reason',offer.label,true);
          update progression_state set coins=coins-offer.gold,hunter_tokens=hunter_tokens-offer.tokens,
            iron_fragments=iron_fragments-offer.iron where user_id=player returning * into p;
        end if;
      end if;
    elsif command in ('equip','remove') then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then raise exception 'Acquire this item first'; end if;
      if command='equip' then
        update forge_inventory set worn=false where hunter=player and slot=offer.slot and worn;
      end if;
      update forge_inventory set worn=(command='equip') where hunter=player and item=wanted;
    else raise exception 'Unknown forge action'; end if;
  end if;
  select jsonb_agg(to_jsonb(c)||jsonb_build_object('owned',i.item is not null,'worn',coalesce(i.worn,false),
     'acquired',i.acquired,'sessions',coalesce(i.sessions,0),'clears',coalesce(i.clears,0),
     'juvenile',i.juvenile,'awakened',i.awakened,'ascended',i.ascended) order by c.art)
    into items from forge_catalog c left join forge_inventory i on i.hunter=player and i.item=c.item;
  return jsonb_build_object('rank',p.rank,'gold',p.coins,'tokens',p.hunter_tokens,'iron',p.iron_fragments,'wins',wins,'items',items);
end $$;
revoke execute on function public.forge_hub(jsonb) from public,anon;
grant execute on function public.forge_hub(jsonb) to authenticated;

-- Only worn pieces from the existing opt-in view are visible to others.
-- No wallet amounts, purchase history or pending progress leave the owner RPC.
create view public.worn_kit as
  select i.hunter,jsonb_agg(jsonb_build_object('item',c.item,'label',c.label,'art',c.art,'slot',c.slot,
      'acquired',timezone('Asia/Manila',i.acquired)::date,'juvenile',timezone('Asia/Manila',i.juvenile)::date,
      'awakened',timezone('Asia/Manila',i.awakened)::date,'ascended',timezone('Asia/Manila',i.ascended)::date,
      'mastery',c.mastery,'required_rank',c.required_rank,'iron',c.iron,'tokens',c.tokens) order by c.art) as pieces
      from public.forge_inventory i join public.forge_catalog c using(item,slot) where i.worn group by i.hunter;
revoke all on public.worn_kit from public,anon,authenticated;
create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit,coalesce(t.pins,'{}') as pins, coalesce(k.pieces,'[]') as kit
    from public.hunter_directory d join public.training_preferences p on p.user_id=d.id
    left join public.trophy_display t on t.hunter=d.id
    left join public.worn_kit k on k.hunter=d.id
    where p.showcase and not social_blocked(d.id);

create or replace function public.arena_journal() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  select arena_journal_v39()||jsonb_build_object('collection',hunter_collection(),
    'kit',coalesce((select pieces from worn_kit where hunter=auth.uid()),'[]'))
$$;

-- 20270112_phase49_rune_recall.sql
-- Casual memory game. Each sequence length pays once per Manila day.

create table public.recall_state(
  hunter uuid primary key references public.profiles(id) on delete cascade,
  played_on date not null, earned int not null default 0 check(earned between 0 and 30),
  best int not null default 0 check(best between 0 and 8),
  ticket uuid, pattern jsonb
);
alter table public.recall_state enable row level security;
revoke all on public.recall_state from public,anon,authenticated;

create function public.rune_recall(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); command text:=coalesce(payload->>'action','view');
  today date:=timezone('Asia/Manila',now())::date;
  game recall_state%rowtype; size int; success boolean; prize int:=0;
begin
  if player is null or payload->>'owner' is distinct from player::text then raise exception 'Account changed'; end if;
  perform 1 from progression_state where user_id=player for update;
  if not found then raise exception 'Finish onboarding to play'; end if;
  insert into recall_state(hunter,played_on) values(player,today) on conflict do nothing;
  select * into strict game from recall_state where hunter=player;
  if game.played_on<>today then
    game.played_on:=today; game.earned:=0; game.ticket:=null; game.pattern:=null;
  end if;
  if command='start' then
    size:=3;
  elsif command='check' then
    if game.ticket is null or game.ticket::text is distinct from payload->>'ticket'
      then raise exception 'Round expired. Refresh to play again.'; end if;
    size:=jsonb_array_length(game.pattern);
    success:=coalesce(game.pattern=payload->'answer',false);
    game.ticket:=null; game.pattern:=null;
    if success then
      game.best:=greatest(game.best,size);
      if game.earned<(size-2)*5 then
        prize:=5; game.earned:=game.earned+prize;
        perform set_config('sysfit.reason','Rune Recall',true);
        update progression_state set coins=coins+prize where user_id=player;
      end if;
      if size<8 then size:=size+1; else size:=null; end if;
    else size:=null;
    end if;
  elsif command<>'view' then raise exception 'Unknown game action';
  end if;
  if size is not null then
    game.ticket:=gen_random_uuid();
    select jsonb_agg(floor(random()*4)::int order by n) into game.pattern from generate_series(1,size) n;
  end if;
  update recall_state set played_on=today,earned=game.earned,best=game.best,ticket=game.ticket,pattern=game.pattern
    where hunter=player;
  return jsonb_build_object('earned',game.earned,'best',game.best,'ticket',game.ticket,
    'pattern',game.pattern,'success',success,'prize',prize);
end $$;
revoke execute on function public.rune_recall(jsonb) from public,anon;
grant execute on function public.rune_recall(jsonb) to authenticated;

do $verify$
declare missing text;
begin
  with markers(first_phase,last_phase,filename,detected) as (
  values
    (21,21,'20260511_phase21_clan_authority_rpc.sql', to_regprocedure('public.create_clan_with_cost(text,text,text,text)') is not null),
    (22,22,'20261221_phase22_gameplay.sql', to_regprocedure('public.complete_hunter_onboarding(jsonb)') is not null),
    (23,23,'20261222_phase23_social.sql', to_regclass('public.hunter_directory') is not null),
    (24,24,'20261223_phase24_arena.sql', to_regclass('public.arena_runs') is not null),
    (25,25,'20261224_phase25_rivals.sql', to_regclass('public.arena_duels') is not null),
    (26,26,'20261225_phase26_hunter_art.sql', to_regprocedure('public.set_hunter_art(text)') is not null),
    (27,27,'20261226_phase27_showcase.sql', to_regprocedure('public.set_showcase(boolean)') is not null),
    (28,28,'20261227_phase28_integrity.sql', to_regclass('public.community_reports') is not null),
    (29,29,'20261228_phase29_arena.sql', to_regprocedure('public.arena_journal()') is not null),
    (30,30,'20261229_phase30_training_history.sql', to_regprocedure('public.training_month(date)') is not null),
    (31,31,'20261230_phase31_recovery.sql', to_regclass('public.recovery_entries') is not null),
    (32,32,'20261231_phase32_gameplay.sql', to_regclass('public.training_plans') is not null),
    (33,33,'20270101_phase33_arena.sql', to_regclass('public.season_scores') is not null),
    (34,34,'20270102_phase34_gameplay.sql', to_regprocedure('public.raid_steps(integer[])') is not null),
    (35,35,'20270103_phase35_training.sql', to_regclass('public.clan_training_days') is not null),
    (36,36,'20270104_phase36_preparation.sql', to_regclass('public.movement_checks') is not null),
    (37,37,'20270105_phase37_training.sql', to_regclass('public.training_cycles') is not null),
    (38,39,'20270106_phase38_39_arena.sql', to_regclass('public.rival_queue') is not null),
    (40,41,'20270107_phase40_41_rewards.sql', to_regclass('public.trophy_display') is not null),
    (42,42,'20270108_phase42_training.sql', exists (select 1 from pg_proc where oid=to_regprocedure('public.finalize_session_v33(jsonb)') and prosrc like '%Invalid rest measurements%')),
    (43,43,'20270109_phase43_progression.sql', to_regprocedure('public.level_modifiers(integer)') is not null),
    (44,44,'20270110_phase44_economy.sql', to_regclass('public.wallet_events') is not null),
    (45,48,'20270111_phase45_48_forge.sql', to_regprocedure('public.forge_hub(jsonb)') is not null),
    (49,49,'20270112_phase49_rune_recall.sql', to_regprocedure('public.rune_recall(jsonb)') is not null)
)
  select string_agg(filename, ', ' order by first_phase) into missing from markers where detected is not true;
  if missing is not null then raise exception 'SYSFIT incomplete upgrade, rolling back: %',missing; end if;
end $verify$;
notify pgrst, 'reload schema';
commit;
select 'SYSFIT phase 49 verified' as result, 23 as migration_files, 0 as phases_unconfirmed;
