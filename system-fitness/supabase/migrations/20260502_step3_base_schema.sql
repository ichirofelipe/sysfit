-- Sysfit Step 3 - Base Schema + RLS
-- Paste this entire file into the Supabase SQL Editor for your project,
-- or keep it as a CLI migration file if you later adopt the Supabase CLI.

begin;

create extension if not exists "pgcrypto";

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text not null default 'Hunter',
  age integer not null default 0 check (age >= 0 and age <= 120),
  sex text not null default 'other' check (sex in ('male', 'female', 'other')),
  height_cm integer not null default 0 check (height_cm >= 0 and height_cm <= 300),
  weight_kg numeric(6,2) not null default 0 check (weight_kg >= 0 and weight_kg <= 1000),
  fitness_goal text not null default 'general' check (fitness_goal in ('strength', 'endurance', 'weight-loss', 'general')),
  body_profile text not null default 'balanced' check (body_profile in ('light', 'lean', 'balanced', 'heavy', 'strong')),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.progression_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  rank text not null default 'E' check (rank in ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch')),
  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  strength integer not null default 12 check (strength >= 0),
  speed integer not null default 8 check (speed >= 0),
  stamina integer not null default 15 check (stamina >= 0),
  discipline integer not null default 0 check (discipline >= 0),
  streak_days integer not null default 0 check (streak_days >= 0),
  last_session_date timestamptz,
  total_sessions_completed integer not null default 0 check (total_sessions_completed >= 0),
  high_sqs_session_count integer not null default 0 check (high_sqs_session_count >= 0),
  just_right_streak integer not null default 0 check (just_right_streak >= 0),
  night_session_count integer not null default 0 check (night_session_count >= 0),
  recent_session_sqs jsonb not null default '[]'::jsonb,
  sessions_by_type jsonb not null default '{}'::jsonb,
  stat_history jsonb not null default '[]'::jsonb,
  sqs_history jsonb not null default '[]'::jsonb,
  coins integer not null default 0 check (coins >= 0),
  has_interacted_with_clan boolean not null default false,
  has_seen_focus_unlock_notification boolean not null default false,
  last_calibration_date timestamptz,
  unlocked_title_modifiers jsonb not null default '[]'::jsonb,
  equipped_title_modifier text,
  recent_heart_rate jsonb,
  session_locations jsonb not null default '[]'::jsonb,
  claimed_reward_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.fatigue_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  fatigue_value integer not null default 10 check (fatigue_value >= 0 and fatigue_value <= 100),
  fatigue_state text not null default 'fresh' check (fatigue_state in ('fresh', 'active', 'strained', 'overloaded')),
  recovery_speed text not null default 'normal' check (recovery_speed in ('slow', 'normal', 'fast')),
  last_session_at timestamptz,
  last_sleep_hours numeric(4,2),
  last_sleep_quality text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.mission_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  mission_id text not null,
  progress numeric(5,4) not null default 0 check (progress >= 0 and progress <= 1),
  daily_key text,
  weekly_key text,
  completed_at timestamptz,
  claimed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, mission_id)
);

create table if not exists public.equipment_ownership (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  equipment_item_id text not null,
  owned_at timestamptz not null default timezone('utc', now()),
  unique (user_id, equipment_item_id)
);

create table if not exists public.equipment_loadouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  equipment_item_id text not null,
  sort_order integer not null default 0,
  selected_at timestamptz not null default timezone('utc', now()),
  unique (user_id, equipment_item_id)
);

create table if not exists public.skill_equips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill_id text not null,
  equipped_at timestamptz not null default timezone('utc', now()),
  unique (user_id, skill_id)
);

create table if not exists public.adaptation_profile (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  recent_too_easy_count integer not null default 0 check (recent_too_easy_count >= 0),
  recent_too_hard_count integer not null default 0 check (recent_too_hard_count >= 0),
  recent_just_right_count integer not null default 0 check (recent_just_right_count >= 0),
  recent_completion_ratios jsonb not null default '[]'::jsonb,
  last_prescribed_workout_types jsonb not null default '[]'::jsonb,
  next_session_tuning jsonb not null default jsonb_build_object(
    'repMultiplier', 1.0,
    'setReduction', 0,
    'preferSaferAlternatives', false,
    'intensityNote', ''
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.trust_badge_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  tier text not null default 'none' check (tier in ('none', 'bronze', 'silver', 'gold')),
  motion_sensors_enabled boolean not null default false,
  gps_enabled boolean not null default false,
  smartwatch_connected boolean not null default false,
  last_updated timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.movement_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  area text not null check (area in ('upper-body', 'lower-body', 'core-back', 'general-fatigue')),
  description text not null,
  reported_at timestamptz not null default timezone('utc', now()),
  cleared_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_name text not null,
  weight_kg numeric(6,2) not null check (weight_kg >= 0),
  set_count integer not null default 1 check (set_count >= 1),
  logged_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.sleep_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes >= 0),
  source text not null check (source in ('manual', 'healthkit', 'health-connect')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.connected_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  external_device_id text,
  name text not null,
  type text not null check (type in ('apple-watch', 'wear-os', 'garmin', 'fitbit', 'polar', 'whoop', 'other')),
  connected_at timestamptz not null default timezone('utc', now()),
  last_sync_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.external_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('run', 'walk', 'cycle', 'swim', 'other')),
  duration_minutes integer not null check (duration_minutes >= 0),
  distance_meters numeric(10,2),
  calories_burned integer,
  source text not null check (source in ('strava', 'garmin', 'fitbit', 'apple-health', 'google-fit', 'manual')),
  completed_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    name,
    age,
    sex,
    height_cm,
    weight_kg,
    fitness_goal,
    body_profile,
    onboarding_completed_at
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Hunter'), '@', 1), 'Hunter'),
    coalesce(nullif(new.raw_user_meta_data ->> 'age', '')::integer, 0),
    coalesce(nullif(new.raw_user_meta_data ->> 'sex', ''), 'other'),
    coalesce(nullif(new.raw_user_meta_data ->> 'height_cm', '')::integer, 0),
    coalesce(nullif(new.raw_user_meta_data ->> 'weight_kg', '')::numeric, 0),
    coalesce(nullif(new.raw_user_meta_data ->> 'fitness_goal', ''), 'general'),
    coalesce(nullif(new.raw_user_meta_data ->> 'body_profile', ''), 'balanced'),
    case
      when coalesce((new.raw_user_meta_data ->> 'onboarding_complete')::boolean, false)
        then timezone('utc', now())
      else null
    end
  )
  on conflict (id) do update
    set email = excluded.email,
        name = excluded.name,
        age = excluded.age,
        sex = excluded.sex,
        height_cm = excluded.height_cm,
        weight_kg = excluded.weight_kg,
        fitness_goal = excluded.fitness_goal,
        body_profile = excluded.body_profile;

  insert into public.progression_state (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.fatigue_state (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.adaptation_profile (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.trust_badge_state (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.equipment_ownership (user_id, equipment_item_id)
  values (new.id, 'bodyweight')
  on conflict (user_id, equipment_item_id) do nothing;

  insert into public.equipment_loadouts (user_id, equipment_item_id, sort_order)
  values (new.id, 'bodyweight', 0)
  on conflict (user_id, equipment_item_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_progression_state_updated_at on public.progression_state;
create trigger set_progression_state_updated_at
  before update on public.progression_state
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_fatigue_state_updated_at on public.fatigue_state;
create trigger set_fatigue_state_updated_at
  before update on public.fatigue_state
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_mission_progress_updated_at on public.mission_progress;
create trigger set_mission_progress_updated_at
  before update on public.mission_progress
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_adaptation_profile_updated_at on public.adaptation_profile;
create trigger set_adaptation_profile_updated_at
  before update on public.adaptation_profile
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_trust_badge_state_updated_at on public.trust_badge_state;
create trigger set_trust_badge_state_updated_at
  before update on public.trust_badge_state
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_movement_restrictions_updated_at on public.movement_restrictions;
create trigger set_movement_restrictions_updated_at
  before update on public.movement_restrictions
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_weight_logs_updated_at on public.weight_logs;
create trigger set_weight_logs_updated_at
  before update on public.weight_logs
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_sleep_sessions_updated_at on public.sleep_sessions;
create trigger set_sleep_sessions_updated_at
  before update on public.sleep_sessions
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_connected_devices_updated_at on public.connected_devices;
create trigger set_connected_devices_updated_at
  before update on public.connected_devices
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_external_workouts_updated_at on public.external_workouts;
create trigger set_external_workouts_updated_at
  before update on public.external_workouts
  for each row execute procedure public.set_updated_at();

create index if not exists idx_equipment_ownership_user_id on public.equipment_ownership (user_id);
create index if not exists idx_equipment_loadouts_user_id on public.equipment_loadouts (user_id);
create index if not exists idx_skill_equips_user_id on public.skill_equips (user_id);
create index if not exists idx_movement_restrictions_user_id on public.movement_restrictions (user_id);
create index if not exists idx_weight_logs_user_id on public.weight_logs (user_id);
create index if not exists idx_weight_logs_user_exercise on public.weight_logs (user_id, exercise_name);
create index if not exists idx_sleep_sessions_user_id on public.sleep_sessions (user_id);
create index if not exists idx_connected_devices_user_id on public.connected_devices (user_id);
create index if not exists idx_external_workouts_user_id on public.external_workouts (user_id);
create index if not exists idx_mission_progress_user_id on public.mission_progress (user_id);

alter table public.profiles enable row level security;
alter table public.progression_state enable row level security;
alter table public.fatigue_state enable row level security;
alter table public.mission_progress enable row level security;
alter table public.equipment_ownership enable row level security;
alter table public.equipment_loadouts enable row level security;
alter table public.skill_equips enable row level security;
alter table public.adaptation_profile enable row level security;
alter table public.trust_badge_state enable row level security;
alter table public.movement_restrictions enable row level security;
alter table public.weight_logs enable row level security;
alter table public.sleep_sessions enable row level security;
alter table public.connected_devices enable row level security;
alter table public.external_workouts enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "progression_state_select_own" on public.progression_state;
create policy "progression_state_select_own" on public.progression_state
  for select using (auth.uid() = user_id);

drop policy if exists "progression_state_update_own" on public.progression_state;
create policy "progression_state_update_own" on public.progression_state
  for update using (auth.uid() = user_id);

drop policy if exists "fatigue_state_select_own" on public.fatigue_state;
create policy "fatigue_state_select_own" on public.fatigue_state
  for select using (auth.uid() = user_id);

drop policy if exists "fatigue_state_update_own" on public.fatigue_state;
create policy "fatigue_state_update_own" on public.fatigue_state
  for update using (auth.uid() = user_id);

drop policy if exists "mission_progress_all_own" on public.mission_progress;
create policy "mission_progress_all_own" on public.mission_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "equipment_ownership_all_own" on public.equipment_ownership;
create policy "equipment_ownership_all_own" on public.equipment_ownership
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "equipment_loadouts_all_own" on public.equipment_loadouts;
create policy "equipment_loadouts_all_own" on public.equipment_loadouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "skill_equips_all_own" on public.skill_equips;
create policy "skill_equips_all_own" on public.skill_equips
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "adaptation_profile_select_own" on public.adaptation_profile;
create policy "adaptation_profile_select_own" on public.adaptation_profile
  for select using (auth.uid() = user_id);

drop policy if exists "adaptation_profile_update_own" on public.adaptation_profile;
create policy "adaptation_profile_update_own" on public.adaptation_profile
  for update using (auth.uid() = user_id);

drop policy if exists "trust_badge_state_select_own" on public.trust_badge_state;
create policy "trust_badge_state_select_own" on public.trust_badge_state
  for select using (auth.uid() = user_id);

drop policy if exists "trust_badge_state_update_own" on public.trust_badge_state;
create policy "trust_badge_state_update_own" on public.trust_badge_state
  for update using (auth.uid() = user_id);

drop policy if exists "movement_restrictions_all_own" on public.movement_restrictions;
create policy "movement_restrictions_all_own" on public.movement_restrictions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "weight_logs_all_own" on public.weight_logs;
create policy "weight_logs_all_own" on public.weight_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "sleep_sessions_all_own" on public.sleep_sessions;
create policy "sleep_sessions_all_own" on public.sleep_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "connected_devices_all_own" on public.connected_devices;
create policy "connected_devices_all_own" on public.connected_devices
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "external_workouts_all_own" on public.external_workouts;
create policy "external_workouts_all_own" on public.external_workouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

commit;
