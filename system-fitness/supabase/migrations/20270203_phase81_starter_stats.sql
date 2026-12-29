-- SYSFIT 1.0.45. Apply once after phase 80. Starter values are never test results.
begin;
set local lock_timeout='5s';
do $$ begin
  if not exists(select from information_schema.columns where table_schema='public'
    and table_name='hunter_assessments' and column_name='rating_version')
    then raise exception 'Apply SYSFIT phase 80 first'; end if;
end $$;

create function public.starter_ratings() returns jsonb
language sql immutable set search_path=public,pg_temp as $$
  select '{"strength":5,"speed":5,"stamina":5,"agility":5,"endurance":5}'::jsonb
$$;
revoke execute on function public.starter_ratings() from public,anon,authenticated;

-- Agility and Endurance have no compatibility columns. Their authoritative
-- values come from the same starter kit plus any completed measurements.
alter table public.progression_state
  alter column strength set default 5,
  alter column speed set default 5,
  alter column stamina set default 5;

create or replace function public.complete_hunter_onboarding(payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in again'; end if;
  if exists(select from profiles where id=auth.uid() and onboarding_completed_at is not null for update) then return; end if;
  perform onboarding_before_69(payload||jsonb_build_object('stats',starter_ratings(),'badge','{}'::jsonb,'bodyProfile','light'));
  update progression_state set last_calibration_date=null,pending_calibration=false where user_id=auth.uid();
end $$;

-- Repair only old starter values. A recorded zero is a real result.
with beginners as (
  select p.user_id,(p.strength,p.speed,p.stamina)=(12,8,15) and p.last_calibration_date is null as legacy,
    (select scores from public.hunter_assessments h where h.hunter=p.user_id
    and h.finished is not null order by h.finished desc limit 1) as scores
  from public.progression_state p where p.rank='E'
)
update public.progression_state p set
  strength=case when (p.strength=0 or b.legacy) and b.scores->>'strength' is null then 5 else p.strength end,
  speed=case when (p.speed=0 or b.legacy) and b.scores->>'speed' is null then 5 else p.speed end,
  stamina=case when (p.stamina=0 or b.legacy) and b.scores->>'stamina' is null then 5 else p.stamina end
from beginners b where b.user_id=p.user_id and
  (p.last_calibration_date is null or b.scores is not null) and
  (p.strength=0 or p.speed=0 or p.stamina=0 or b.legacy);

-- Keep the starter kit separate from history, daily attempts, and rank eligibility.
create or replace function public.hunter_assessment(payload jsonb) returns jsonb
language sql security definer set search_path=public,pg_temp as $$
  select public.hunter_assessment_78(payload) ||
    case when payload->>'action'='checkpoint' then '{}'::jsonb
      else jsonb_build_object('boxingMotion',true,'baseStats',public.starter_ratings()) end
$$;

-- Update only the phase 73 fallback expressions. Keep combat, rewards, and
-- snapshots of fights in progress intact. Abort on unexpected function drift.
do $patch$
declare
  src text:=pg_get_functiondef('public.dungeon_gate(jsonb)'::regprocedure);
  k text; original text;
begin
  for k in select jsonb_object_keys(public.starter_ratings()) loop
    original:=format('coalesce((assessed->>%L)::int,10)',k);
    if strpos(src,original)=0 then raise exception 'Unexpected Dungeon Gates fallback for %',k; end if;
    src:=replace(src,original,format('coalesce((assessed->>%L)::int,(public.starter_ratings()->>%L)::int)',k,k));
  end loop;
  original:='''provisional'',assessed is null';
  if strpos(src,original)=0 then raise exception 'Unexpected Dungeon Gates status'; end if;
  src:=replace(src,original,$expr$'provisional',not (coalesce(assessed,'{}'::jsonb) ?&
    array['strength','speed','stamina','agility','endurance'])$expr$);
  execute src;
end $patch$;

notify pgrst,'reload schema';
commit;
