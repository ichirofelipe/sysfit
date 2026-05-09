-- Sysfit Phase 12 - Premium subscriptions and cosmetic/emote ownership

begin;

create table if not exists public.premium_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  plan_id text not null check (plan_id in ('monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'canceled', 'expired')),
  started_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.premium_item_ownership (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null,
  owned_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, item_id)
);

drop trigger if exists set_premium_subscriptions_updated_at on public.premium_subscriptions;
create trigger set_premium_subscriptions_updated_at
  before update on public.premium_subscriptions
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_premium_item_ownership_updated_at on public.premium_item_ownership;
create trigger set_premium_item_ownership_updated_at
  before update on public.premium_item_ownership
  for each row execute procedure public.set_updated_at();

create index if not exists idx_premium_subscriptions_user_id on public.premium_subscriptions (user_id);
create index if not exists idx_premium_item_ownership_user_id on public.premium_item_ownership (user_id);

alter table public.premium_subscriptions enable row level security;
alter table public.premium_item_ownership enable row level security;

drop policy if exists "premium_subscriptions_all_own" on public.premium_subscriptions;
create policy "premium_subscriptions_all_own" on public.premium_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "premium_item_ownership_all_own" on public.premium_item_ownership;
create policy "premium_item_ownership_all_own" on public.premium_item_ownership
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.activate_premium_plan(requested_plan text)
returns table (
  active_plan_id text,
  status text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_expires_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if requested_plan is null or btrim(requested_plan) = '' then
    raise exception 'Premium plan is required.';
  end if;

  if requested_plan not in ('monthly', 'yearly') then
    raise exception 'Unknown premium plan: %', requested_plan;
  end if;

  v_expires_at := case requested_plan
    when 'monthly' then timezone('utc', now()) + interval '1 month'
    when 'yearly' then timezone('utc', now()) + interval '1 year'
    else null
  end;

  insert into public.premium_subscriptions (
    user_id,
    plan_id,
    status,
    started_at,
    expires_at
  )
  values (
    v_user_id,
    requested_plan,
    'active',
    timezone('utc', now()),
    v_expires_at
  )
  on conflict (user_id) do update
    set plan_id = excluded.plan_id,
        status = 'active',
        started_at = excluded.started_at,
        expires_at = excluded.expires_at;

  return query
  select requested_plan, 'active'::text, v_expires_at;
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

  select coins
  into v_current_coins
  from public.progression_state
  where user_id = v_user_id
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

  update public.progression_state
  set coins = coins - v_price
  where user_id = v_user_id;

  insert into public.premium_item_ownership (user_id, item_id)
  values (v_user_id, requested_item)
  on conflict (user_id, item_id) do nothing;

  return query
  select requested_item, v_current_coins - v_price;
end;
$$;

grant execute on function public.activate_premium_plan(text) to authenticated;
grant execute on function public.purchase_premium_store_item(text) to authenticated;

commit;
