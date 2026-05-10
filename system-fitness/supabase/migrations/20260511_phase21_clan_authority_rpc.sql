-- SysFit Phase 21 - Authoritative clan create/join/leave RPCs

begin;

create or replace function public.create_clan_with_cost(
  p_name text,
  p_tag text,
  p_description text default '',
  p_membership text default 'open'
)
returns table (
  clan_id text,
  remaining_coins integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_tag text := upper(btrim(coalesce(p_tag, '')));
  v_description text := btrim(coalesce(p_description, ''));
  v_membership text := coalesce(nullif(btrim(p_membership), ''), 'open');
  v_rank text;
  v_coins integer;
  v_display_name text;
  v_clan_id text;
  v_cost integer := 500;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if v_name = '' then
    raise exception 'Clan name is required.';
  end if;

  if length(v_tag) < 2 or length(v_tag) > 4 then
    raise exception 'Clan tag must be 2 to 4 characters.';
  end if;

  if v_membership not in ('open', 'invite-only') then
    raise exception 'Invalid membership type.';
  end if;

  select p.name, ps.rank, ps.coins
  into v_display_name, v_rank, v_coins
  from public.profiles p
  join public.progression_state ps on ps.user_id = p.id
  where p.id = v_user_id
  for update of ps;

  if v_rank is null then
    raise exception 'Progression state not found for the current user.';
  end if;

  if public.sysfit_rank_index(v_rank) < public.sysfit_rank_index('A') then
    raise exception 'Rank A required to create a clan. Your current rank is %.', v_rank;
  end if;

  if v_coins < v_cost then
    raise exception 'Insufficient coins. Clan creation costs % coins.', v_cost;
  end if;

  if exists (select 1 from public.clan_members cm where cm.user_id = v_user_id) then
    raise exception 'You are already in a clan.';
  end if;

  if exists (select 1 from public.clans c where upper(c.tag) = v_tag) then
    raise exception 'Clan tag is already taken.';
  end if;

  v_clan_id := 'clan-' || lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  if v_description = '' then
    v_description := 'A newly founded clan.';
  end if;

  insert into public.clans (
    id,
    name,
    tag,
    description,
    focus,
    membership,
    accent_color,
    leader_user_id,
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
  values (
    v_clan_id,
    v_name,
    v_tag,
    v_description,
    'General',
    v_membership,
    '#ff3a5c',
    v_user_id,
    coalesce(nullif(btrim(v_display_name), ''), 'Hunter'),
    v_rank,
    0,
    'Complete 10 sessions',
    0,
    10,
    'Patrol',
    0,
    500,
    jsonb_build_array('Clan chat room', 'Weekly clan goal tracker')
  );

  insert into public.clan_members (
    clan_id,
    user_id,
    display_name,
    hunter_rank,
    sessions,
    is_leader
  )
  values (
    v_clan_id,
    v_user_id,
    coalesce(nullif(btrim(v_display_name), ''), 'Hunter'),
    v_rank,
    0,
    true
  );

  update public.progression_state ps
  set
    coins = ps.coins - v_cost,
    has_interacted_with_clan = true
  where ps.user_id = v_user_id;

  return query select v_clan_id, v_coins - v_cost;
end;
$$;

create or replace function public.join_clan_checked(p_clan_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_rank text;
  v_display_name text;
  v_membership text;
  v_member_count integer;
  v_member_cap integer := 30;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_clan_id is null or btrim(p_clan_id) = '' then
    raise exception 'Clan id is required.';
  end if;

  select p.name, ps.rank
  into v_display_name, v_rank
  from public.profiles p
  join public.progression_state ps on ps.user_id = p.id
  where p.id = v_user_id;

  if v_rank is null then
    raise exception 'Progression state not found for the current user.';
  end if;

  if public.sysfit_rank_index(v_rank) < public.sysfit_rank_index('D') then
    raise exception 'Rank D required to join a clan. Your current rank is %.', v_rank;
  end if;

  if exists (select 1 from public.clan_members cm where cm.user_id = v_user_id) then
    raise exception 'You are already in a clan.';
  end if;

  select c.membership
  into v_membership
  from public.clans c
  where c.id = p_clan_id;

  if v_membership is null then
    raise exception 'Clan not found.';
  end if;

  if v_membership <> 'open' then
    raise exception 'This clan is invite-only.';
  end if;

  select count(*)
  into v_member_count
  from public.clan_members cm
  where cm.clan_id = p_clan_id;

  if v_member_count >= v_member_cap then
    raise exception 'Clan is full.';
  end if;

  insert into public.clan_members (
    clan_id,
    user_id,
    display_name,
    hunter_rank,
    sessions,
    is_leader
  )
  values (
    p_clan_id,
    v_user_id,
    coalesce(nullif(btrim(v_display_name), ''), 'Hunter'),
    v_rank,
    0,
    false
  );

  update public.progression_state ps
  set has_interacted_with_clan = true
  where ps.user_id = v_user_id;
end;
$$;

create or replace function public.leave_clan_checked()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clan_id text;
  v_is_leader boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  select cm.clan_id, cm.is_leader
  into v_clan_id, v_is_leader
  from public.clan_members cm
  where cm.user_id = v_user_id;

  if v_clan_id is null then
    raise exception 'You are not currently in a clan.';
  end if;

  if v_is_leader then
    raise exception 'Clan leaders must transfer leadership or disband the clan before leaving.';
  end if;

  delete from public.clan_members cm
  where cm.user_id = v_user_id;
end;
$$;

grant execute on function public.create_clan_with_cost(text, text, text, text) to authenticated;
grant execute on function public.join_clan_checked(text) to authenticated;
grant execute on function public.leave_clan_checked() to authenticated;

commit;
