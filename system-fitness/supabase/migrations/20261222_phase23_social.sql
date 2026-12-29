-- Channel access and weekly clan contributions. Requires phase 22.
begin;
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
commit;
