-- SYSFIT 1.0.7. Apply once after the 1.0.6 integrity migration.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regclass('public.duel_credits') is null then raise exception 'Apply SYSFIT 1.0.6 first'; end if;
  if to_regprocedure('public.set_hunter_icon(text)') is not null then raise exception 'Portraits already installed'; end if;
end $check$;

-- No manual selection means follow rank. Existing hunter artwork stays pinned.
alter table public.training_preferences drop constraint training_preferences_hunter_art_check,
  add column hunter_icon text,
  add constraint hunter_art_key check (hunter_art in ('male','female','silver','ember','auto-male','auto-female')
    or hunter_art ~ '^(rank-(E|D|C|B|A|S|SS|SSS|Monarch)|portrait-(jade|ronin|neon))-(male|female)$'),
  add constraint hunter_icon_key check (hunter_icon in ('badge','male','female','silver','ember','auto-male','auto-female')
    or hunter_icon ~ '^(rank-(E|D|C|B|A|S|SS|SSS|Monarch)|portrait-(jade|ronin|neon))-(male|female)$');

-- One purchase grants both variants in both slots. Use the existing wallet and inventory.
alter function public.purchase_premium_store_item(text) rename to purchase_item_v61;
revoke execute on function public.purchase_item_v61(text) from public,anon,authenticated;
create function public.purchase_premium_store_item(requested_item text)
returns table(purchased_item_id text, remaining_coins integer)
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=auth.uid(); cost int; balance int; title text;
begin
  select price,label into cost,title from (values
    ('portrait-jade',450,'Jade Serpent'),('portrait-ronin',600,'Moonlit Ronin'),('portrait-neon',750,'Neon Rush')
  ) offers(item,price,label) where item=requested_item;
  if not found then return query select * from purchase_item_v61(requested_item); return; end if;
  select coins into balance from progression_state where user_id=player for update;
  if not found then raise exception 'Sign in first'; end if;
  if not exists(select from premium_item_ownership where user_id=player and item_id=requested_item) then
    if balance<cost then raise exception 'Not enough Gold'; end if;
    insert into premium_item_ownership(user_id,item_id) values(player,requested_item);
    perform set_config('sysfit.reason',title,true);
    update progression_state set coins=coins-cost where user_id=player returning coins into balance;
  end if;
  return query select requested_item,balance;
end $$;

create function public.choose_portrait(art text,icon boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=auth.uid(); tier text; needed int;
begin
  select rank into tier from progression_state where user_id=player for update;
  if not found then raise exception 'Sign in first'; end if;
  if art ~ '^rank-(E|D|C|B|A|S|SS|SSS|Monarch)-(male|female)$' then
    needed:=sysfit_rank_index(split_part(art,'-',2));
    if needed<0 or needed>sysfit_rank_index(tier) then raise exception 'Reach this rank first'; end if;
  elsif art ~ '^portrait-(jade|ronin|neon)-(male|female)$' then
    if not exists(select from premium_item_ownership where user_id=player and item_id=split_part(art,'-',1)||'-'||split_part(art,'-',2))
      then raise exception 'Unlock this portrait in the store first'; end if;
  elsif art is null or (art not in ('male','female','silver','ember','auto-male','auto-female') and not (icon and art='badge')) then
    raise exception 'Unknown hunter artwork';
  end if;
  if icon then
    insert into training_preferences(user_id,hunter_icon) values(player,art)
      on conflict(user_id) do update set hunter_icon=excluded.hunter_icon;
    -- Retain the uploaded file so it can still be reselected in Edit profile.
    update profiles set display_mode='rank' where id=player and display_mode='avatar';
  else
    insert into training_preferences(user_id,hunter_art) values(player,art)
      on conflict(user_id) do update set hunter_art=excluded.hunter_art;
  end if;
end $$;
revoke execute on function public.choose_portrait(text,boolean) from public,anon,authenticated;
create or replace function public.set_hunter_art(art text) returns void language sql security definer
set search_path=public,pg_temp as $$ select choose_portrait(art,false) $$;
create function public.set_hunter_icon(art text) returns void language sql security definer
set search_path=public,pg_temp as $$ select choose_portrait(art,true) $$;
revoke execute on function public.set_hunter_icon(text),public.purchase_premium_store_item(text) from public,anon;
grant execute on function public.set_hunter_icon(text),public.purchase_premium_store_item(text) to authenticated;

create function public.resolved_portrait(choice text,tier text,variant text) returns text
language sql immutable set search_path=public,pg_temp as $$
  select case when choice is null or choice in ('auto-male','auto-female')
    or (choice like 'rank-%' and sysfit_rank_index(split_part(choice,'-',2))>sysfit_rank_index(tier))
    then 'rank-'||tier||'-'||case when choice is not null then split_part(choice,'-',-1)
      when variant='female' then 'female' else 'male' end
    else choice end
$$;

-- Show a generated icon to others only on shared cards. Do not return the profile's sex.
create or replace view public.hunter_directory with (security_barrier=true) as
  select p.id,p.id as user_id,p.name,
    case when look.picture then '/hunters/icons/'||public.resolved_portrait(pref.hunter_icon,ps.rank,p.sex)||'.webp'
      else p.avatar_url end as avatar_url,
    case when look.picture then 'avatar' else p.display_mode end as display_mode,
    ps.rank,ps.level,ps.xp,ps.strength,ps.speed,ps.stamina,ps.discipline,ps.streak_days,t.tier
  from public.profiles p join public.progression_state ps on ps.user_id=p.id
    join public.trust_badge_state t on t.user_id=p.id
    left join public.training_preferences pref on pref.user_id=p.id
    cross join lateral (select (pref.showcase or p.id=auth.uid()) and pref.hunter_icon is distinct from 'badge'
      and (p.display_mode<>'avatar' or p.avatar_url is null) as picture) look
  where p.id=auth.uid() or (
    p.share_game_stats and ps.rank <> 'E' and p.onboarding_completed_at is not null
    and exists (select from public.progression_state viewer where viewer.user_id=auth.uid() and viewer.rank <> 'E')
    and not public.social_blocked(p.id)
    and not exists (select from public.skill_equips where user_id=p.id and skill_id='stealth'));

create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,public.resolved_portrait(p.hunter_art,d.rank,u.sex) as hunter_art,p.outfit,
    coalesce(t.pins,'{}') as pins,coalesce(k.pieces,'[]') as kit,
    (select max(badge) from public.hunter_milestones where hunter=d.id and badge like 'season-%') as crest
    from public.hunter_directory d join public.training_preferences p on p.user_id=d.id
    join public.profiles u on u.id=d.id
    left join public.trophy_display t on t.hunter=d.id
    left join public.worn_kit k on k.hunter=d.id
    where p.showcase and not public.social_blocked(d.id);

-- An administrative rank reset must not leave a locked portrait equipped.
create function public.reset_rank_portraits() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  update training_preferences set
    hunter_art=case when hunter_art like 'rank-%' and sysfit_rank_index(split_part(hunter_art,'-',2))>sysfit_rank_index(new.rank)
      then 'auto-'||split_part(hunter_art,'-',-1) else hunter_art end,
    hunter_icon=case when hunter_icon like 'rank-%' and sysfit_rank_index(split_part(hunter_icon,'-',2))>sysfit_rank_index(new.rank)
      then 'auto-'||split_part(hunter_icon,'-',-1) else hunter_icon end
    where user_id=new.user_id;
  return new;
end $$;
revoke execute on function public.reset_rank_portraits() from public,anon,authenticated;
create trigger reset_rank_portraits after update of rank on public.progression_state for each row
  when (public.sysfit_rank_index(new.rank)<public.sysfit_rank_index(old.rank)) execute function public.reset_rank_portraits();
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.7 portraits installed' as result;
