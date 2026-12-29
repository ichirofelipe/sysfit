-- SYSFIT 1.0.8. Apply once after the 1.0.7 portraits migration.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.set_hunter_icon(text)') is null then raise exception 'Apply SYSFIT 1.0.7 first'; end if;
  if to_regprocedure('public.purchase_item_v62(text)') is not null then raise exception 'Cosmetics already installed'; end if;
end $check$;

alter table public.training_preferences drop constraint hunter_art_key, drop constraint hunter_icon_key,
  add constraint hunter_art_key check (hunter_art in ('male','female','silver','ember','auto-male','auto-female')
    or hunter_art ~ '^(rank-(E|D|C|B|A|S|SS|SSS|Monarch)|portrait-(jade|ronin|neon|lion|tide|shade))-(male|female)$'),
  add constraint hunter_icon_key check (hunter_icon in ('badge','male','female','silver','ember','auto-male','auto-female')
    or hunter_icon ~ '^(rank-(E|D|C|B|A|S|SS|SSS|Monarch)|portrait-(jade|ronin|neon|lion|tide|shade))-(male|female)$');

-- One purchase grants both variants in both slots. Use the existing wallet and inventory.
alter function public.purchase_premium_store_item(text) rename to purchase_item_v62;
revoke execute on function public.purchase_item_v62(text) from public,anon,authenticated;
create function public.purchase_premium_store_item(requested_item text)
returns table(purchased_item_id text, remaining_coins integer)
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=auth.uid(); cost int; balance int; title text;
begin
  select price,label into cost,title from (values
    ('frame-solar',480,'Sunforged Frame'),
    ('sigil-solar',540,'Solar Lion'),
    ('name-solar',260,'Daybreak'),
    ('bg-solar',550,'Sunfall Temple'),
    ('portrait-lion',650,'Lionheart'),
    ('frame-frost',420,'Glacier Frame'),
    ('sigil-frost',320,'Polar Star'),
    ('name-frost',220,'Northern Lights'),
    ('bg-aurora',480,'Aurora Lake'),
    ('portrait-tide',550,'Ocean Phantom'),
    ('frame-oni',560,'Shogun Frame'),
    ('sigil-oni',650,'Crimson Oni'),
    ('name-oni',340,'Blood Moon'),
    ('bg-shrine',700,'Midnight Shrine'),
    ('portrait-shade',750,'Nightshade'),
    ('sigil-drake',450,'Azure Drake')
  ) offers(item,price,label) where item=requested_item;
  if not found then return query select * from purchase_item_v62(requested_item); return; end if;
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

create or replace function public.choose_portrait(art text,icon boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=auth.uid(); tier text; needed int;
begin
  select rank into tier from progression_state where user_id=player for update;
  if not found then raise exception 'Sign in first'; end if;
  if art ~ '^rank-(E|D|C|B|A|S|SS|SSS|Monarch)-(male|female)$' then
    needed:=sysfit_rank_index(split_part(art,'-',2));
    if needed<0 or needed>sysfit_rank_index(tier) then raise exception 'Reach this rank first'; end if;
  elsif art ~ '^portrait-(jade|ronin|neon|lion|tide|shade)-(male|female)$' then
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
revoke execute on function public.purchase_premium_store_item(text) from public,anon;
grant execute on function public.purchase_premium_store_item(text) to authenticated;

-- Keep the same season standings and visibility checks when showing the new crests.
create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,s.division,s.place,s.clears,p.id=auth.uid() as me,
      (select target from arena_runs where user_id=p.id and mode='rank' and passed order by finished_at desc limit 1) as rank,
      (select count(*) from arena_runs where user_id=p.id and passed and championship_trial(mode,period,finished_at) and
        finished_at>=date_trunc('week',timezone('Asia/Manila',now())) at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold','sigil-solar','sigil-frost','sigil-oni','sigil-drake') limit 1) as sigil
    from season_places s join profiles p on p.id=s.hunter
    where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM') and s.place<=100
      and arena_visible(p.id) and not social_blocked(p.id)
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

notify pgrst, 'reload schema';
commit;
select 'SYSFIT 1.0.8 cosmetics installed' as result;
