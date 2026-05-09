-- Sysfit Phase 11 - System Overlay Notifications + Achievements
-- Run this in Supabase SQL Editor after Step 8/Phase 10 migrations.

begin;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('system', 'mission', 'fatigue', 'streak', 'clan', 'achievement', 'skill', 'rank', 'badge')),
  title text,
  sub text,
  message text not null,
  icon text,
  accent_color text not null default '#00b8ff',
  detail_body text,
  detail_stats jsonb not null default '[]'::jsonb,
  read boolean not null default false,
  dismissed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.achievement_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill_name text not null,
  description text not null,
  effect text not null,
  effect_value text not null,
  acknowledged_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists set_notifications_updated_at on public.notifications;
create trigger set_notifications_updated_at
  before update on public.notifications
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_achievement_unlocks_updated_at on public.achievement_unlocks;
create trigger set_achievement_unlocks_updated_at
  before update on public.achievement_unlocks
  for each row execute procedure public.set_updated_at();

create index if not exists idx_notifications_user_id on public.notifications (user_id);
create index if not exists idx_notifications_user_dismissed_at on public.notifications (user_id, dismissed_at);
create index if not exists idx_notifications_user_created_at on public.notifications (user_id, created_at desc);
create index if not exists idx_achievement_unlocks_user_id on public.achievement_unlocks (user_id);
create index if not exists idx_achievement_unlocks_user_created_at on public.achievement_unlocks (user_id, created_at desc);

alter table public.notifications enable row level security;
alter table public.achievement_unlocks enable row level security;

drop policy if exists "notifications_all_own" on public.notifications;
create policy "notifications_all_own" on public.notifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "achievement_unlocks_all_own" on public.achievement_unlocks;
create policy "achievement_unlocks_all_own" on public.achievement_unlocks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

commit;
