-- Sysfit Phase 18 - Social graph, feed reactions, and fatigue recovery helpers

begin;

create table if not exists public.social_follows (
  follower_user_id uuid not null references public.profiles (id) on delete cascade,
  following_user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (follower_user_id, following_user_id),
  constraint social_follows_no_self_follow check (follower_user_id <> following_user_id)
);

create table if not exists public.feed_reactions (
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction_type text not null default 'like' check (reaction_type = 'like'),
  created_at timestamptz not null default timezone('utc', now()),
  primary key (post_id, user_id)
);

create index if not exists idx_social_follows_follower on public.social_follows (follower_user_id, created_at desc);
create index if not exists idx_social_follows_following on public.social_follows (following_user_id, created_at desc);
create index if not exists idx_feed_reactions_post on public.feed_reactions (post_id, created_at desc);
create index if not exists idx_feed_reactions_user on public.feed_reactions (user_id, created_at desc);

alter table public.social_follows enable row level security;
alter table public.feed_reactions enable row level security;

drop policy if exists "social_follows_select_authenticated" on public.social_follows;
create policy "social_follows_select_authenticated" on public.social_follows
  for select using (auth.role() = 'authenticated');

drop policy if exists "social_follows_insert_own" on public.social_follows;
create policy "social_follows_insert_own" on public.social_follows
  for insert with check (auth.uid() = follower_user_id);

drop policy if exists "social_follows_delete_own" on public.social_follows;
create policy "social_follows_delete_own" on public.social_follows
  for delete using (auth.uid() = follower_user_id);

drop policy if exists "feed_reactions_select_authenticated" on public.feed_reactions;
create policy "feed_reactions_select_authenticated" on public.feed_reactions
  for select using (auth.role() = 'authenticated');

drop policy if exists "feed_reactions_insert_own" on public.feed_reactions;
create policy "feed_reactions_insert_own" on public.feed_reactions
  for insert with check (auth.uid() = user_id);

drop policy if exists "feed_reactions_delete_own" on public.feed_reactions;
create policy "feed_reactions_delete_own" on public.feed_reactions
  for delete using (auth.uid() = user_id);

create or replace function public.sync_feed_reaction_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_id uuid;
begin
  v_post_id := coalesce(new.post_id, old.post_id);

  update public.feed_posts
  set likes_count = (
    select count(*)::integer
    from public.feed_reactions
    where post_id = v_post_id
  )
  where id = v_post_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists sync_feed_reaction_count_insert on public.feed_reactions;
create trigger sync_feed_reaction_count_insert
  after insert on public.feed_reactions
  for each row execute procedure public.sync_feed_reaction_count();

drop trigger if exists sync_feed_reaction_count_delete on public.feed_reactions;
create trigger sync_feed_reaction_count_delete
  after delete on public.feed_reactions
  for each row execute procedure public.sync_feed_reaction_count();

create or replace function public.sync_feed_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_id uuid;
begin
  v_post_id := coalesce(new.post_id, old.post_id)::uuid;

  update public.feed_posts
  set comments_count = (
    select count(*)::integer
    from public.feed_comments
    where post_id = v_post_id::text
  )
  where id = v_post_id;

  return coalesce(new, old);
exception
  when invalid_text_representation then
    return coalesce(new, old);
end;
$$;

drop trigger if exists sync_feed_comment_count_insert on public.feed_comments;
create trigger sync_feed_comment_count_insert
  after insert on public.feed_comments
  for each row execute procedure public.sync_feed_comment_count();

drop trigger if exists sync_feed_comment_count_delete on public.feed_comments;
create trigger sync_feed_comment_count_delete
  after delete on public.feed_comments
  for each row execute procedure public.sync_feed_comment_count();

create or replace function public.toggle_feed_like(requested_post_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_liked boolean;
  v_likes integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if exists (
    select 1 from public.feed_reactions
    where post_id = requested_post_id
      and user_id = v_user_id
  ) then
    delete from public.feed_reactions
    where post_id = requested_post_id
      and user_id = v_user_id;
    v_liked := false;
  else
    insert into public.feed_reactions (post_id, user_id, reaction_type)
    values (requested_post_id, v_user_id, 'like')
    on conflict (post_id, user_id) do nothing;
    v_liked := true;
  end if;

  select likes_count
  into v_likes
  from public.feed_posts
  where id = requested_post_id;

  return jsonb_build_object(
    'postId', requested_post_id,
    'liked', v_liked,
    'likes', coalesce(v_likes, 0)
  );
end;
$$;

grant execute on function public.toggle_feed_like(uuid) to authenticated;

create or replace function public.sysfit_fatigue_state_for_value(fatigue_value integer)
returns text
language sql
immutable
as $$
  select case
    when fatigue_value <= 25 then 'fresh'
    when fatigue_value <= 50 then 'active'
    when fatigue_value <= 75 then 'strained'
    else 'overloaded'
  end;
$$;

create or replace function public.sysfit_fatigue_recovery_for_value(fatigue_value integer)
returns text
language sql
immutable
as $$
  select case
    when fatigue_value <= 25 then 'fast'
    when fatigue_value <= 50 then 'normal'
    else 'slow'
  end;
$$;

create or replace function public.recover_fatigue_state()
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_row record;
  v_elapsed_hours numeric;
  v_rate numeric;
  v_next_value integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select fatigue_value, fatigue_state, recovery_speed, updated_at
  into v_row
  from public.fatigue_state
  where user_id = v_user_id
  for update;

  if v_row is null then
    raise exception 'Fatigue state not found for user %', v_user_id;
  end if;

  v_elapsed_hours := greatest(0, extract(epoch from (now() - v_row.updated_at)) / 3600.0);
  v_rate := case v_row.recovery_speed
    when 'fast' then 2.4
    when 'slow' then 1.0
    else 1.6
  end;
  v_next_value := greatest(0, least(100, round(v_row.fatigue_value - (v_elapsed_hours * v_rate))::integer));

  if v_next_value <> v_row.fatigue_value then
    update public.fatigue_state
    set
      fatigue_value = v_next_value,
      fatigue_state = public.sysfit_fatigue_state_for_value(v_next_value),
      recovery_speed = public.sysfit_fatigue_recovery_for_value(v_next_value)
    where user_id = v_user_id;
  end if;

  return jsonb_build_object(
    'fatigueValue', v_next_value,
    'fatigueState', public.sysfit_fatigue_state_for_value(v_next_value),
    'recoverySpeed', public.sysfit_fatigue_recovery_for_value(v_next_value)
  );
end;
$$;

grant execute on function public.recover_fatigue_state() to authenticated;

commit;
