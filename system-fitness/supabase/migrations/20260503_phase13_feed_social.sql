-- Sysfit Phase 13 - Feed posts and comments

begin;

create table if not exists public.feed_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  hunter_name text not null,
  rank_key text not null check (rank_key in ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch')),
  content text not null,
  likes_count integer not null default 0 check (likes_count >= 0),
  comments_count integer not null default 0 check (comments_count >= 0),
  is_clan boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id text not null,
  hunter_name text not null,
  rank_key text not null check (rank_key in ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch')),
  text text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists set_feed_posts_updated_at on public.feed_posts;
create trigger set_feed_posts_updated_at
  before update on public.feed_posts
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_feed_comments_updated_at on public.feed_comments;
create trigger set_feed_comments_updated_at
  before update on public.feed_comments
  for each row execute procedure public.set_updated_at();

create index if not exists idx_feed_posts_created_at on public.feed_posts (created_at desc);
create index if not exists idx_feed_posts_user_id on public.feed_posts (user_id);
create index if not exists idx_feed_comments_post_id on public.feed_comments (post_id);
create index if not exists idx_feed_comments_created_at on public.feed_comments (created_at asc);
create index if not exists idx_feed_comments_user_id on public.feed_comments (user_id);

alter table public.feed_posts enable row level security;
alter table public.feed_comments enable row level security;

drop policy if exists "feed_posts_select_authenticated" on public.feed_posts;
create policy "feed_posts_select_authenticated" on public.feed_posts
  for select using (auth.role() = 'authenticated');

drop policy if exists "feed_posts_insert_own" on public.feed_posts;
create policy "feed_posts_insert_own" on public.feed_posts
  for insert with check (auth.uid() = user_id);

drop policy if exists "feed_comments_select_authenticated" on public.feed_comments;
create policy "feed_comments_select_authenticated" on public.feed_comments
  for select using (auth.role() = 'authenticated');

drop policy if exists "feed_comments_insert_own" on public.feed_comments;
create policy "feed_comments_insert_own" on public.feed_comments
  for insert with check (auth.uid() = user_id);

commit;
