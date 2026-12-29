-- SYSFIT 1.0.9 | Apply after phase 63. No balances or existing equipment are changed.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.purchase_item_v62(text)') is null then raise exception 'Apply SYSFIT 1.0.8 first'; end if;
end $check$;

-- Lifetime distinct winning weeks, never spent. The existing ledger has one row per hunter and Monday.
alter table public.forge_catalog add column required_wins integer not null default 0 check(required_wins>=0);
update public.forge_catalog set required_wins=case item
  when 'helm' then 1 when 'plate' then 2 when 'blade' then 3 when 'sentinel' then 10 end
where item in ('helm','plate','blade','sentinel');

-- Populate past victories with the existing team_raid checks. Gate only new crafts,
-- after the player lock and before any inventory or wallet mutation.
create or replace function public.forge_hub(payload jsonb) returns jsonb language plpgsql security definer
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
    select player,w.monday from my_weeks w cross join lateral team_raid(w.raid_clan,w.monday) totals
    where totals.participants>=2 and totals.steps=3
    on conflict do nothing;
  select count(*) into wins from forge_victories where hunter=player;
  if command<>'view' then
    select * into offer from forge_catalog where item=wanted;
    if not found then raise exception 'Unknown item'; end if;
    if command='buy' then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then
        if sysfit_rank_index(p.rank)<sysfit_rank_index(offer.required_rank) then raise exception 'Hunter rank required'; end if;
        if wins<offer.required_wins then
          if wanted='sentinel' then raise exception 'Win ten weekly clan raids'; end if;
          raise exception 'Contribute to % weekly clan raid wins to craft %',offer.required_wins,offer.label;
        end if;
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
notify pgrst, 'reload schema';
commit;
select 'SYSFIT 1.0.9 Warden progression installed' as result;
