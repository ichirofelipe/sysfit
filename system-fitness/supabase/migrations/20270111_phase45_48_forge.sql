-- Earned identity and collectibles. No loadout table influences movement scoring.
begin;
create table public.forge_catalog(
  item text primary key, label text unique not null, art int not null unique,
  slot text not null, required_rank text not null, gold int not null check(gold>=0),
  tokens int not null check(tokens>=0), iron int not null check(iron>=0),
  mastery text, unique(item,slot)
);
insert into public.forge_catalog values
  ('ember','Ember Wolf',0,'Companion','E',300,0,0,'daily'),
  ('frost','Frost Lynx',1,'Companion','D',600,0,0,'weekly'),
  ('storm','Storm Falcon',2,'Companion','C',1000,0,0,'survival'),
  ('abyss','Abyss Serpent',3,'Companion','B',1500,0,0,'raid'),
  ('shadow','Shadow Dragon',4,'Companion','A',2500,0,0,'survival'),
  ('phoenix','Celestial Phoenix',5,'Companion','S',4000,0,0,'weekly'),
  ('leviathan','Void Leviathan',6,'Companion','SS',6000,0,0,'raid'),
  ('eternal','Eternal Sovereign',7,'Companion','Monarch',10000,0,0,'survival'),
  ('sentinel','Warden Sentinel',8,'Companion','E',0,0,0,'raid'),
  ('arc','Arc Katana',9,'Weapon','E',180,0,0,null),
  ('veil','Veil Armor',10,'Armor','D',450,3,0,null),
  ('solar','Solar Wings',11,'Back','C',900,12,0,null),
  ('helm','Warden Helmet',12,'Head','E',300,0,3,null),
  ('plate','Warden Armor',13,'Armor','E',600,0,5,null),
  ('blade','Warden Greatsword',14,'Weapon','E',1000,0,8,null),
  ('aura','Warden Aura',15,'Aura','E',0,0,0,null);
create table public.forge_inventory(
  hunter uuid references public.profiles(id) on delete cascade,
  item text, slot text not null, worn boolean not null default false,
  acquired timestamptz not null default clock_timestamp(),
  sessions int not null default 0, clears int not null default 0,
  juvenile timestamptz, awakened timestamptz, ascended timestamptz,
  primary key(hunter,item), foreign key(item,slot) references public.forge_catalog(item,slot)
);
create unique index one_per_slot on public.forge_inventory(hunter,slot) where worn;
create index forge_ownership on public.forge_inventory(item);
alter table public.forge_catalog enable row level security;
alter table public.forge_inventory enable row level security;
revoke all on public.forge_catalog,public.forge_inventory from public,anon,authenticated;

-- Exactly one progress update per committed full workout or newly cleared run.
-- The final mastery clear must happen after awakening. Survival overtime never double counts.
create function public.advance_companion() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if tg_table_name='session_runs' then
    if new.blocks_done=new.total_blocks and new.total_blocks>0 and new.mission_id<>'exam' then
      update forge_inventory set sessions=sessions+1,juvenile=case when sessions=9 then now() else juvenile end
        where hunter=new.user_id and worn and slot='Companion' and sessions<10;
    end if;
  elsif new.passed and old.passed is not true and new.finished_at is not null then
    update forge_inventory i set
      clears=least(15,clears+1),
      awakened=case when clears=14 then now() else awakened end,
      ascended=case when awakened is not null and c.mastery=new.mode then now() else ascended end
      from forge_catalog c where i.item=c.item and i.hunter=new.user_id and i.worn and i.slot='Companion'
      and juvenile is not null and ascended is null;
  end if;
  return new;
end $$;
revoke execute on function public.advance_companion() from public,anon,authenticated;
create trigger companion_training after insert on public.session_runs for each row execute function public.advance_companion();
create trigger companion_trials after update of passed on public.arena_runs for each row execute function public.advance_companion();

-- Freeze credit for a cooperative boss win once the contributing player visits the forge.
create table public.forge_victories(
  hunter uuid references public.profiles(id) on delete cascade, monday date, primary key(hunter,monday)
);
alter table public.forge_victories enable row level security;
revoke all on public.forge_victories from public,anon,authenticated;

create function public.forge_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); command text:=coalesce(payload->>'action','view');
  wanted text:=payload->>'item'; p progression_state%rowtype; offer forge_catalog%rowtype;
  wins int; items jsonb; events jsonb; before_id bigint:=(payload->>'before')::bigint;
begin
  if player is null then raise exception 'Sign in to access the forge'; end if;
  if payload ? 'owner' and payload->>'owner' is distinct from player::text then raise exception 'Account changed'; end if;
  select * into strict p from progression_state where user_id=player for update;
  -- Report a coarse adoption rate without exposing any list of owners.
  if command='rarity' then
    return (select jsonb_build_object('percent',
      case when total>=20 then round(100.0*owners/total,1) end)
      from (select count(*) total,count(i.hunter) owners from profiles h
        left join forge_inventory i on i.hunter=h.id and i.item=wanted
        where h.onboarding_completed_at is not null) counts);
  end if;
  if command='history' then
    select coalesce(jsonb_agg(to_jsonb(event) order by event.id desc),'[]') into events from (
      select id,reason,gold,tokens,iron,recorded_at,balance,token_balance,iron_balance
      from wallet_events where hunter=player and (before_id is null or id<before_id) order by id desc limit 21
    ) event;
    return events;
  end if;
  insert into forge_victories(hunter,monday)
    with my_weeks as (
      select distinct raid_clan,date_trunc('week',period::timestamp)::date monday
        from arena_runs where user_id=player and mode='raid' and passed and raid_clan is not null
    )
    select player,w.monday from my_weeks w join arena_runs a on a.raid_clan=w.raid_clan
      and a.mode='raid' and a.passed and a.period between w.monday and w.monday+6
    group by w.raid_clan,w.monday having count(distinct a.user_id)>=2 and raid_steps(array_agg(a.boss_phase))=3
    on conflict do nothing;
  select count(*) into wins from forge_victories where hunter=player;
  if command<>'view' then
    select * into offer from forge_catalog where item=wanted;
    if not found then raise exception 'Unknown item'; end if;
    if command='buy' then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then
        if sysfit_rank_index(p.rank)<sysfit_rank_index(offer.required_rank) then raise exception 'Hunter rank required'; end if;
        if wanted='sentinel' and wins<10 then raise exception 'Win ten weekly clan raids'; end if;
        if wanted='aura' and (select count(*) from forge_inventory where hunter=player and item in ('helm','plate','blade'))<>3
          then raise exception 'Craft all three Warden pieces first'; end if;
        if p.coins<offer.gold or p.hunter_tokens<offer.tokens or p.iron_fragments<offer.iron
          then raise exception 'Insufficient currency or materials'; end if;
        insert into forge_inventory(hunter,item,slot) values(player,offer.item,offer.slot);
        if offer.gold+offer.tokens+offer.iron>0 then
          perform set_config('sysfit.reason',offer.label,true);
          update progression_state set coins=coins-offer.gold,hunter_tokens=hunter_tokens-offer.tokens,
            iron_fragments=iron_fragments-offer.iron where user_id=player returning * into p;
        end if;
      end if;
    elsif command in ('equip','remove') then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then raise exception 'Acquire this item first'; end if;
      if command='equip' then
        update forge_inventory set worn=false where hunter=player and slot=offer.slot and worn;
      end if;
      update forge_inventory set worn=(command='equip') where hunter=player and item=wanted;
    else raise exception 'Unknown forge action'; end if;
  end if;
  select jsonb_agg(to_jsonb(c)||jsonb_build_object('owned',i.item is not null,'worn',coalesce(i.worn,false),
     'acquired',i.acquired,'sessions',coalesce(i.sessions,0),'clears',coalesce(i.clears,0),
     'juvenile',i.juvenile,'awakened',i.awakened,'ascended',i.ascended) order by c.art)
    into items from forge_catalog c left join forge_inventory i on i.hunter=player and i.item=c.item;
  return jsonb_build_object('rank',p.rank,'gold',p.coins,'tokens',p.hunter_tokens,'iron',p.iron_fragments,'wins',wins,'items',items);
end $$;
revoke execute on function public.forge_hub(jsonb) from public,anon;
grant execute on function public.forge_hub(jsonb) to authenticated;

-- Only worn pieces from the existing opt-in view are visible to others.
-- No wallet amounts, purchase history or pending progress leave the owner RPC.
create view public.worn_kit as
  select i.hunter,jsonb_agg(jsonb_build_object('item',c.item,'label',c.label,'art',c.art,'slot',c.slot,
      'acquired',timezone('Asia/Manila',i.acquired)::date,'juvenile',timezone('Asia/Manila',i.juvenile)::date,
      'awakened',timezone('Asia/Manila',i.awakened)::date,'ascended',timezone('Asia/Manila',i.ascended)::date,
      'mastery',c.mastery,'required_rank',c.required_rank,'iron',c.iron,'tokens',c.tokens) order by c.art) as pieces
      from public.forge_inventory i join public.forge_catalog c using(item,slot) where i.worn group by i.hunter;
revoke all on public.worn_kit from public,anon,authenticated;
create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit,coalesce(t.pins,'{}') as pins, coalesce(k.pieces,'[]') as kit
    from public.hunter_directory d join public.training_preferences p on p.user_id=d.id
    left join public.trophy_display t on t.hunter=d.id
    left join public.worn_kit k on k.hunter=d.id
    where p.showcase and not social_blocked(d.id);

create or replace function public.arena_journal() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  select arena_journal_v39()||jsonb_build_object('collection',hunter_collection(),
    'kit',coalesce((select pieces from worn_kit where hunter=auth.uid()),'[]'))
$$;
commit;
