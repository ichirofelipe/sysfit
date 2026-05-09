-- Sysfit shop RPC output-scope hotfix
-- Fixes remaining PL/pgSQL output-variable collisions by renaming RPC return fields.

begin;

drop function if exists public.purchase_equipment_item(text);
drop function if exists public.purchase_premium_store_item(text);

create or replace function public.purchase_equipment_item(requested_item text)
returns table (
  purchased_item_id text,
  remaining_coins integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_price integer;
  v_current_coins integer;
  v_already_owned boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if requested_item is null or btrim(requested_item) = '' then
    raise exception 'Equipment item is required.';
  end if;

  if requested_item = 'bodyweight' then
    raise exception 'Bodyweight is always available.';
  end if;

  v_price := case requested_item
    when 'resistance-bands' then 100
    when 'dumbbells' then 180
    when 'pull-up-bar' then 220
    when 'bench' then 280
    when 'barbell' then 450
    when 'cable-machine' then 900
    when 'treadmill' then 850
    when 'stationary-bike' then 780
    when 'kettlebell' then 320
    when 'squat-rack' then 980
    when 'leg-press' then 1000
    else null
  end;

  if v_price is null then
    raise exception 'Unknown equipment item: %', requested_item;
  end if;

  select exists (
    select 1
    from public.equipment_ownership eo
    where eo.user_id = v_user_id
      and eo.equipment_item_id = requested_item
  ) into v_already_owned;

  select ps.coins
  into v_current_coins
  from public.progression_state ps
  where ps.user_id = v_user_id
  for update;

  if v_current_coins is null then
    raise exception 'Progression state not found for the current user.';
  end if;

  if v_already_owned then
    return query
    select requested_item, v_current_coins;
    return;
  end if;

  if v_current_coins < v_price then
    raise exception 'Not enough coins.';
  end if;

  update public.progression_state ps
  set coins = ps.coins - v_price
  where ps.user_id = v_user_id;

  insert into public.equipment_ownership (user_id, equipment_item_id)
  values (v_user_id, requested_item)
  on conflict (user_id, equipment_item_id) do nothing;

  return query
  select requested_item, v_current_coins - v_price;
end;
$$;

create or replace function public.purchase_premium_store_item(requested_item text)
returns table (
  purchased_item_id text,
  remaining_coins integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_price integer;
  v_current_coins integer;
  v_already_owned boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if requested_item is null or btrim(requested_item) = '' then
    raise exception 'Premium store item is required.';
  end if;

  v_price := case requested_item
    when 'frame-carbon' then 180
    when 'name-glow' then 150
    when 'sigil-gold' then 250
    when 'frame-neon' then 320
    when 'name-glitch' then 350
    when 'bg-matrix' then 400
    when 'sigil-void' then 800
    when 'bg-void' then 900
    when 'em-ack' then 80
    when 'em-grind' then 80
    when 'em-silent' then 100
    when 'em-ranked' then 200
    when 'em-streak' then 200
    when 'em-iron' then 220
    when 'em-void' then 600
    when 'em-monarch' then 999
    else null
  end;

  if v_price is null then
    raise exception 'Unknown premium store item: %', requested_item;
  end if;

  select exists (
    select 1
    from public.premium_item_ownership pio
    where pio.user_id = v_user_id
      and pio.item_id = requested_item
  ) into v_already_owned;

  select ps.coins
  into v_current_coins
  from public.progression_state ps
  where ps.user_id = v_user_id
  for update;

  if v_current_coins is null then
    raise exception 'Progression state not found for the current user.';
  end if;

  if v_already_owned then
    return query
    select requested_item, v_current_coins;
    return;
  end if;

  if v_current_coins < v_price then
    raise exception 'Not enough coins.';
  end if;

  update public.progression_state ps
  set coins = ps.coins - v_price
  where ps.user_id = v_user_id;

  insert into public.premium_item_ownership (user_id, item_id)
  values (v_user_id, requested_item)
  on conflict (user_id, item_id) do nothing;

  return query
  select requested_item, v_current_coins - v_price;
end;
$$;

grant execute on function public.purchase_equipment_item(text) to authenticated;
grant execute on function public.purchase_premium_store_item(text) to authenticated;

commit;
