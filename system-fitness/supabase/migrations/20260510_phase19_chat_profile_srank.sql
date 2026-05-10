-- Sysfit Phase 19 - Chat messages, S-rank preview flag, extended profile fields

begin;

-- =============================================================
-- 1. profiles: add has_seen_s_rank_preview flag
-- =============================================================
alter table public.profiles
  add column if not exists has_seen_s_rank_preview boolean not null default false;

-- Mark existing users who have completed onboarding as having already seen it
-- to avoid showing the S-rank preview to returning users.
update public.profiles
set has_seen_s_rank_preview = true
where onboarding_completed_at is not null;

-- =============================================================
-- 2. profiles: add extended profile fields
-- =============================================================
alter table public.profiles
  add column if not exists bio text not null default '';

alter table public.profiles
  add column if not exists pronoun text not null default 'he/him'
    check (pronoun in ('he/him', 'she/her', 'they/them', 'custom'));

alter table public.profiles
  add column if not exists preferred_focus text not null default 'general'
    check (preferred_focus in ('strength', 'endurance', 'weight-loss', 'general'));

-- =============================================================
-- 3. chat_messages table
-- =============================================================
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_type text not null check (channel_type in ('clan', 'friends', 'public')),
  channel_id text not null,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_name text not null,
  sender_rank text not null default 'E',
  message text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_chat_channel
  on public.chat_messages (channel_type, channel_id, created_at desc);

alter table public.chat_messages enable row level security;

-- Anyone authenticated can read chat messages.
drop policy if exists "chat_messages_select_authenticated" on public.chat_messages;
create policy "chat_messages_select_authenticated"
  on public.chat_messages for select
  using (auth.role() = 'authenticated');

-- Users can only insert their own messages.
drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
  on public.chat_messages for insert
  with check (auth.uid() = sender_id);

-- Users can delete their own messages.
drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
  on public.chat_messages for delete
  using (auth.uid() = sender_id);

-- =============================================================
-- 4. Enable realtime for chat_messages
-- =============================================================
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end;
$$;

commit;
