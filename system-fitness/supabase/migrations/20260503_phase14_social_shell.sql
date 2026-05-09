create table if not exists public.clans (
  id text primary key,
  name text not null,
  tag text not null unique,
  description text not null default '',
  focus text not null default 'General',
  membership text not null check (membership in ('open', 'invite-only')),
  accent_color text not null default '#00b8ff',
  leader_user_id uuid references public.profiles (id) on delete set null,
  leader_name text not null,
  leader_rank text not null check (leader_rank in ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch')),
  week_rank integer not null default 0,
  weekly_goal_label text not null default 'Complete 10 sessions',
  weekly_goal_current integer not null default 0 check (weekly_goal_current >= 0),
  weekly_goal_target integer not null default 10 check (weekly_goal_target >= 1),
  clan_rank_tier text check (clan_rank_tier in ('Patrol', 'Squad', 'Company', 'Battalion', 'Legion')),
  clan_rank_xp integer check (clan_rank_xp >= 0),
  clan_rank_xp_to_next integer check (clan_rank_xp_to_next >= 0),
  clan_rank_perks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.clan_members (
  id uuid primary key default gen_random_uuid(),
  clan_id text not null references public.clans (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null,
  hunter_rank text not null check (hunter_rank in ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch')),
  sessions integer not null default 0 check (sessions >= 0),
  is_leader boolean not null default false,
  joined_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_clan_members_user_unique
  on public.clan_members (user_id)
  where user_id is not null;

create unique index if not exists idx_clan_members_display_unique
  on public.clan_members (clan_id, display_name);

create index if not exists idx_clans_membership on public.clans (membership);
create index if not exists idx_clan_members_clan_id on public.clan_members (clan_id);
create index if not exists idx_clan_members_user_id on public.clan_members (user_id);

drop trigger if exists set_clans_updated_at on public.clans;
create trigger set_clans_updated_at
  before update on public.clans
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_clan_members_updated_at on public.clan_members;
create trigger set_clan_members_updated_at
  before update on public.clan_members
  for each row execute procedure public.set_updated_at();

alter table public.clans enable row level security;
alter table public.clan_members enable row level security;

drop policy if exists "clans_select_authenticated" on public.clans;
create policy "clans_select_authenticated" on public.clans
  for select using (auth.role() = 'authenticated');

drop policy if exists "clans_insert_leader" on public.clans;
create policy "clans_insert_leader" on public.clans
  for insert with check (auth.uid() = leader_user_id);

drop policy if exists "clans_update_leader" on public.clans;
create policy "clans_update_leader" on public.clans
  for update using (auth.uid() = leader_user_id) with check (auth.uid() = leader_user_id);

drop policy if exists "clan_members_select_authenticated" on public.clan_members;
create policy "clan_members_select_authenticated" on public.clan_members
  for select using (auth.role() = 'authenticated');

drop policy if exists "clan_members_insert_self" on public.clan_members;
create policy "clan_members_insert_self" on public.clan_members
  for insert with check (user_id is null or auth.uid() = user_id);

drop policy if exists "clan_members_update_self" on public.clan_members;
create policy "clan_members_update_self" on public.clan_members
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "clan_members_delete_self" on public.clan_members;
create policy "clan_members_delete_self" on public.clan_members
  for delete using (auth.uid() = user_id);

insert into public.clans (
  id,
  name,
  tag,
  description,
  focus,
  membership,
  accent_color,
  leader_name,
  leader_rank,
  week_rank,
  weekly_goal_label,
  weekly_goal_current,
  weekly_goal_target,
  clan_rank_tier,
  clan_rank_xp,
  clan_rank_xp_to_next,
  clan_rank_perks
)
values
  (
    'c1',
    'Iron Republic',
    'IR',
    'Dedicated strength hunters focused on relentless execution and steady rank growth.',
    'Strength focus',
    'open',
    '#00b8ff',
    'Vex',
    'A',
    8,
    'Collective 200 strength sessions',
    43,
    200,
    'Company',
    3200,
    3500,
    '[" +5% clan XP bonus ", " Custom clan tag color ", " Priority matchmaking "]'::jsonb
  ),
  (
    'c2',
    'Endurance Pack',
    'EP',
    'Cardio-first hunters pushing recovery, pacing, and consistency every week.',
    'Stamina focus',
    'open',
    '#00ff88',
    'Mira',
    'B',
    14,
    'Collective 160 endurance sessions',
    31,
    160,
    'Squad',
    1180,
    1500,
    '[" Shared route library ", " Recovery room access "]'::jsonb
  ),
  (
    'c3',
    'Apex Seekers',
    'AS',
    'Invite-only clan for elite hunters building toward S-rank performance and clan war dominance.',
    'Elite only',
    'invite-only',
    '#ffc040',
    'Kael',
    'S',
    3,
    'Collective 120 elite sessions',
    57,
    120,
    'Battalion',
    5220,
    7000,
    '[" Advanced war room ", " Elite badge banner ", " Premium recruitment filter "]'::jsonb
  )
on conflict (id) do nothing;

insert into public.clan_members (clan_id, user_id, display_name, hunter_rank, sessions, is_leader)
values
  ('c1', null, 'Vex', 'A', 18, true),
  ('c1', null, 'Kael', 'B', 14, false),
  ('c1', null, 'Mira', 'B', 11, false),
  ('c1', null, 'Rook', 'C', 9, false),
  ('c1', null, 'Ember', 'C', 8, false),
  ('c2', null, 'Mira', 'B', 17, true),
  ('c2', null, 'Sola', 'B', 13, false),
  ('c2', null, 'Nova', 'C', 11, false),
  ('c2', null, 'Lune', 'C', 7, false),
  ('c3', null, 'Kael', 'S', 21, true),
  ('c3', null, 'Vex', 'A', 18, false),
  ('c3', null, 'Kestrel', 'A', 16, false),
  ('c3', null, 'Taro', 'B', 14, false)
on conflict (clan_id, display_name) do nothing;
