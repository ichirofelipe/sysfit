-- Level rewards belong to the transaction that earns them. A skipped screen,
-- a multi-level gain or a lost response must not lose an unlock.
begin;
revoke update(strength,speed,stamina,discipline,pending_calibration,last_calibration_date,
  unlocked_title_modifiers) on public.progression_state from public,anon,authenticated;

create function public.level_modifiers(lvl int) returns jsonb language sql immutable
set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(name order by threshold),'[]'::jsonb)
  from (values (5,'Focused'),(15,'Resolute'),(20,'Relentless'),(25,'Fearless'),(40,'Legendary')) t(threshold,name)
  where threshold<=lvl
$$;

create function public.apply_level_modifiers() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare item text;
begin
  if tg_op='INSERT' or new.level is distinct from old.level then
    for item in select jsonb_array_elements_text(level_modifiers(new.level)) loop
      if not new.unlocked_title_modifiers ? item then
        new.unlocked_title_modifiers:=new.unlocked_title_modifiers||jsonb_build_array(item);
      end if;
    end loop;
  end if;
  if new.equipped_title_modifier is not null and
     (tg_op='INSERT' or new.equipped_title_modifier is distinct from old.equipped_title_modifier)
     and not new.unlocked_title_modifiers ? new.equipped_title_modifier then
    raise exception 'Earn this title before equipping it';
  end if;
  return new;
end $$;
create trigger level_modifiers_on_progress before insert or update of level,equipped_title_modifier
on public.progression_state for each row execute function public.apply_level_modifiers();

-- Preserve previous unlocks and fill in missing milestones for existing hunters.
update public.progression_state p set unlocked_title_modifiers=p.unlocked_title_modifiers||
  (select jsonb_agg(item order by n) from jsonb_array_elements_text(level_modifiers(p.level))
   with ordinality as earned(item,n) where not p.unlocked_title_modifiers ? item)
where not p.unlocked_title_modifiers @> level_modifiers(p.level);

-- Calibration is self-reported. It can raise a baseline to at most 100,
-- never change discipline, rank, earned rewards, or lower trained stats.
create or replace function public.complete_stat_calibration(stat_payload jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p progression_state%rowtype;
begin
  if auth.uid() is null or not exists(select from profiles where id=auth.uid() and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  if jsonb_typeof(stat_payload) is distinct from 'object'
    or not (stat_payload ?| array['strength','speed','stamina'])
    or exists(select from jsonb_each(stat_payload) entry where entry.key not in ('strength','speed','stamina','discipline')
      or jsonb_typeof(entry.value)<>'number' or entry.value::text !~ '^[0-9]{1,3}$'
      or entry.value::numeric>100 or (entry.key='discipline' and entry.value<>'0'::jsonb))
    then raise exception 'Invalid calibration scores'; end if;
  update progression_state set
    strength=greatest(strength,(stat_payload->>'strength')::int),
    speed=greatest(speed,(stat_payload->>'speed')::int),
    stamina=greatest(stamina,(stat_payload->>'stamina')::int),
    last_calibration_date=now(),pending_calibration=false
  where user_id=auth.uid() returning * into strict p;
  return jsonb_build_object('strength',p.strength,'speed',p.speed,'stamina',p.stamina,
    'discipline',p.discipline,'lastCalibrationDate',p.last_calibration_date,'pendingCalibration',p.pending_calibration);
end $$;
revoke execute on function public.apply_level_modifiers(),public.complete_stat_calibration(jsonb) from public,anon;
grant execute on function public.complete_stat_calibration(jsonb) to authenticated;
commit;
