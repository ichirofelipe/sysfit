-- Phase 83 · Combat relics and matching cosmetics. Apply once after multiplayer.
begin;
set local lock_timeout='5s';
do $$ begin
  if to_regprocedure('public.pvp_room(jsonb)') is null then raise exception 'Apply phase 82 first'; end if;
end $$;

alter table public.forge_catalog
  add column rarity text,
  add column bonus integer not null default 0,
  add constraint relic_tier check (
    (rarity is null and bonus=0) or
    (rarity is not null and slot in ('Head','Back','Armor','Weapon','Aura') and
      (rarity,bonus) in (('Uncommon',1),('Rare',2),('Epic',3),('Legendary',4)))
  );
insert into public.forge_catalog(item,label,art,slot,required_rank,gold,tokens,iron,rarity,bonus) values
    ('brass-head','Brass Visor',16,'Head','E',120,0,0,'Uncommon',1),
    ('brass-armor','Rover Vest',17,'Armor','E',150,0,0,'Uncommon',1),
    ('brass-weapon','Rover Shortsword',18,'Weapon','E',180,0,0,'Uncommon',1),
    ('brass-back','Rover Mantle',19,'Back','E',140,0,0,'Uncommon',1),
    ('brass-aura','Clockwork Halo',32,'Aura','E',130,0,0,'Uncommon',1),
    ('grove-head','Briar Hood',20,'Head','D',420,2,0,'Rare',2),
    ('grove-armor','Briar Guard',21,'Armor','D',450,2,0,'Rare',2),
    ('grove-weapon','Thorn Sickle',22,'Weapon','D',480,2,0,'Rare',2),
    ('grove-back','Canopy Wings',23,'Back','D',440,2,0,'Rare',2),
    ('grove-aura','Verdant Halo',33,'Aura','D',430,2,0,'Rare',2),
    ('tempest-head','Tempest Helm',24,'Head','B',1050,6,0,'Epic',3),
    ('tempest-armor','Tempest Plate',25,'Armor','B',1080,6,0,'Epic',3),
    ('tempest-weapon','Thunder Lance',26,'Weapon','B',1110,6,0,'Epic',3),
    ('tempest-back','Storm Wings',27,'Back','B',1070,6,0,'Epic',3),
    ('tempest-aura','Thunder Halo',34,'Aura','B',1060,6,0,'Epic',3),
    ('regent-head','Regent Crown',28,'Head','S',2400,16,0,'Legendary',4),
    ('regent-armor','Regent Plate',29,'Armor','S',2430,16,0,'Legendary',4),
    ('regent-weapon','Dragon Axe',30,'Weapon','S',2460,16,0,'Legendary',4),
    ('regent-back','Phoenix Wings',31,'Back','S',2420,16,0,'Legendary',4),
    ('regent-aura','Dragon Halo',35,'Aura','S',2410,16,0,'Legendary',4);

-- One worn item per slot is enforced by one_per_slot. Guard is in percentage points.
create function public.combat_gear(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'attack',coalesce(max(c.bonus) filter(where c.slot='Weapon'),0),
    'hp',coalesce(max(c.bonus) filter(where c.slot='Armor'),0),
    'speed',coalesce(max(c.bonus) filter(where c.slot='Back'),0),
    'agility',coalesce(max(c.bonus) filter(where c.slot='Head'),0),
    'guard',coalesce(max(c.bonus) filter(where c.slot='Aura'),0))
  from forge_inventory i join forge_catalog c using(item,slot)
  where i.hunter=player and i.worn
$$;
revoke execute on function public.combat_gear(uuid) from public,anon,authenticated;
alter table public.pvp_seats add column gear jsonb;

-- Patch only the entry snapshots and previews. Fail atomically on drift in
-- the phase 81 and 82 functions. Live fights and existing wallets stay intact.
do $patch$
declare
  gate text:=pg_get_functiondef('public.dungeon_gate(jsonb)'::regprocedure);
  room text:=pg_get_functiondef('public.pvp_room(jsonb)'::regprocedure);
  old text;
begin
  old:='assessed jsonb;';
  if strpos(gate,old)=0 then raise exception 'Unexpected gate declarations'; end if;
  gate:=replace(gate,old,'gear jsonb; assessed jsonb;');
  old:='select * into boost from training_days_69';
  if strpos(gate,old)=0 then raise exception 'Unexpected gate scouting'; end if;
  gate:=replace(gate,old,$expr$gear:=public.combat_gear(me);
  p.speed:=p.speed+(gear->>'speed')::int;
  agility:=agility+(gear->>'agility')::int;
  $expr$||old);
  old:='higher:=tier>sysfit_rank_index(p.rank);';
  if strpos(gate,old)=0 then raise exception 'Unexpected gate snapshot'; end if;
  gate:=replace(gate,old,$expr$hp:=hp+(gear->>'hp')::int;
    attack:=attack+(gear->>'attack')::int;
    resistance:=resistance+(gear->>'guard')::numeric/100;
    $expr$||old);
  old:=$expr$'boost',boost.kind$expr$;
  if array_length(string_to_array(gate,old),1)<>3 then raise exception 'Unexpected gate response'; end if;
  gate:=replace(gate,old,$expr$'gear',gear,$expr$||old);
  execute gate;

  old:=$expr$agility=(st->>'agility')::int where room=r.id and seat=i;$expr$;
  if strpos(room,old)=0 then raise exception 'Unexpected PvP snapshot'; end if;
  room:=replace(room,old,old||$expr$
        if r.rules='hunter' then
          select public.combat_gear(s.hunter) into st from pvp_seats s where s.room=r.id and s.seat=i;
          update pvp_seats set gear=st, hp=hp+(st->>'hp')::int,maximum=maximum+(st->>'hp')::int,
            power=power+(st->>'attack')::int,resistance=resistance+(st->>'guard')::numeric/100,
            agility=agility+(st->>'agility')::int,speed=speed+(st->>'speed')::int
            where room=r.id and seat=i;
        end if;$expr$);
  old:=$expr$'credit',a.credit$expr$;
  if strpos(room,old)=0 then raise exception 'Unexpected PvP response'; end if;
  room:=replace(room,old,old||$expr$,'gear',case when r.status='waiting' and r.rules='hunter'
      then public.combat_gear(me) else a.gear end$expr$);
  room:=replace(room,$expr$jsonb_build_object('balance',$expr$,$expr$jsonb_build_object('relics',true,'balance',$expr$);
  execute room;
end $patch$;

alter function public.purchase_premium_store_item(text) rename to purchase_item_v82;
revoke execute on function public.purchase_item_v82(text) from public,anon,authenticated;
create function public.purchase_premium_store_item(requested_item text)
returns table(purchased_item_id text, remaining_coins integer)
language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=auth.uid(); cost int; balance int; title text;
begin
  select price,label into cost,title from (values
    ('bg-brass',240,'Clocktower Harbor'),
    ('name-brass',130,'Copper Sunset'),
    ('sigil-brass',180,'Hourglass'),
    ('em-brass',100,'Last Laugh'),
    ('bg-grove',430,'Evergreen Falls'),
    ('name-grove',230,'Springwater'),
    ('sigil-grove',350,'Forest Guardian'),
    ('em-grove',210,'Forest Heart'),
    ('bg-tempest',680,'Storm Spire'),
    ('name-tempest',350,'Arc Light'),
    ('sigil-tempest',560,'Skybreaker'),
    ('em-tempest',620,'Thunderstruck'),
    ('bg-regent',950,'Dragon Eclipse'),
    ('name-regent',490,'Imperial Flame'),
    ('sigil-regent',800,'Dragon Regent'),
    ('em-regent',890,'Royal Smirk')
  ) offers(item,price,label) where item=requested_item;
  if not found then return query select * from purchase_item_v82(requested_item); return; end if;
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

revoke execute on function public.purchase_premium_store_item(text) from public,anon;
grant execute on function public.purchase_premium_store_item(text) to authenticated;
notify pgrst,'reload schema';
commit;
