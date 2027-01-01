-- Phase 96. Temporary beta start, only for accounts created after installation.
-- End the offer for future signups with:
-- alter table public.progression_state disable trigger sysfit_beta_signup;
-- Keep the per-account marker so earlier beta hunters retain unmeasured stats.
begin;
set local lock_timeout='5s';

alter table public.progression_state add column if not exists beta_starter boolean not null default false;
revoke update(beta_starter) on public.progression_state from public,anon,authenticated;

-- handle_new_user inserts a progression row in the signup transaction.
-- Updating its wallet here records the grant once through record_wallet_change.
create or replace function public.beta_signup() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform set_config('sysfit.reason','Beta starting Gold',true);
  update public.progression_state
    set beta_starter=true,rank='D',strength=15,speed=15,stamina=15,coins=1500
    where user_id=new.user_id and not beta_starter;
  if not found then raise exception 'Missing initial hunter progression'; end if;
  return new;
end $$;
revoke execute on function public.beta_signup() from public,anon,authenticated;

-- The same initial values feed assessments, matchmaking and combat. No
-- assessment, exam receipt, activity history or daily attempt is created.
create or replace function public.starter_ratings(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select case when exists(select from progression_state where user_id=player and beta_starter)
    then '{"strength":15,"speed":15,"stamina":15,"agility":15,"endurance":15}'::jsonb
    else '{"strength":5,"speed":5,"stamina":5,"agility":5,"endurance":5}'::jsonb end
$$;
create or replace function public.starter_ratings() returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select public.starter_ratings(auth.uid())
$$;
revoke execute on function public.starter_ratings(uuid),public.starter_ratings() from public,anon,authenticated;

-- Finish the same profile and restriction setup as phases 24 and 81.
-- Progression and wallet are already initialized by the account creation
-- transaction. Ignore all client-supplied ranks, scores, balances and badges.
create or replace function public.complete_hunter_onboarding(payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  completed timestamptz;
begin
  if hunter is null then raise exception 'Sign in again'; end if;
  select onboarding_completed_at into completed from profiles where id=hunter for update;
  if not found then raise exception 'Hunter profile unavailable'; end if;
  if completed is not null then return; end if;
  if not exists(select from progression_state where user_id=hunter) then raise exception 'Missing progression'; end if;
  update profiles set name=payload->>'name',age=(payload->>'age')::int,sex=payload->>'sex',
    height_cm=(payload->>'heightCm')::int,weight_kg=(payload->>'weightKg')::numeric,
    fitness_goal=payload->>'fitnessGoal',body_profile='light',onboarding_completed_at=now(),
    has_seen_s_rank_preview=true where id=hunter;
  update trust_badge_state set tier='none',motion_sensors_enabled=false,gps_enabled=false,
    smartwatch_connected=false,last_updated=now() where user_id=hunter;
  delete from movement_restrictions where user_id=hunter;
  insert into movement_restrictions(user_id,area,description,reported_at)
    select hunter,r->>'area',r->>'description',coalesce((r->>'reportedAt')::timestamptz,now())
    from jsonb_array_elements(payload->'restrictions') r;
end $$;
revoke execute on function public.complete_hunter_onboarding(jsonb) from public,anon;
grant execute on function public.complete_hunter_onboarding(jsonb) to authenticated;

-- A match can contain both cohorts. Resolve ratings for the actual hunter,
-- not the caller who marked the last seat ready. Preserve the installed
-- settlement, AI, equal-stats and entry-fee logic, including live snapshots.
do $upgrade$
declare
  change record;
  definition text;
  revised text;
begin
  for change in select * from (values
    ('public.pvp_rank(uuid)'::regprocedure, 'public.starter_ratings(player)'),
    ('public.pvp_room(jsonb)'::regprocedure,
      'public.starter_ratings((select ps.hunter from public.pvp_seats ps where ps.room=r.id and ps.seat=i))')
  ) as patches(fn,expr) loop
    definition:=pg_get_functiondef(change.fn);
    if strpos(definition,change.expr)>0 then continue; end if;
    revised:=regexp_replace(definition,'\m(public\.)?starter_ratings\s*\(\s*\)',change.expr,'gi');
    if revised=definition then raise exception 'Apply phase 92 before phase 96. Check %',change.fn; end if;
    execute revised;
  end loop;
end $upgrade$;

-- Only the nested signup insert should grant the package. Skip direct
-- inserts (imports or repairs). Keep an explicitly disabled trigger disabled.
do $$ begin
  if not exists(select from pg_trigger where tgrelid='public.progression_state'::regclass and tgname='sysfit_beta_signup') then
    create trigger sysfit_beta_signup after insert on public.progression_state
      for each row when (pg_trigger_depth()>0) execute function public.beta_signup();
  end if;
end $$;
notify pgrst,'reload schema';
commit;
