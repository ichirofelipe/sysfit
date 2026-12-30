-- Each equipped skill contributes to the next solo dungeon. Active fights
-- retain their snapshot. Assessment, PvP and championship stats are untouched.
begin;
set local lock_timeout='5s';

create function public.dungeon_skills(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select jsonb_build_object('attack',coalesce(sum(attack),0),'hp',coalesce(sum(hp),0),
    'agility',coalesce(sum(agility),0),'speed',coalesce(sum(speed),0),'guard',coalesce(sum(guard),0))
  from skill_equips join (values
    ('iron-body',2,0,0,0,0),
    ('steel-body',0,0,0,0,5),
    ('titan-body',4,0,0,0,0),
    ('quick-step',0,0,0,4,0),
    ('velocity-boost',0,0,8,0,0),
    ('ghost-step',0,0,0,8,0),
    ('endurance-core',0,15,0,0,0),
    ('second-wind',0,10,0,0,3),
    ('iron-lungs',0,30,0,0,0),
    ('streak-guard',0,0,0,0,4),
    ('unbroken-will',3,0,0,0,0),
    ('system-devotion',0,20,0,6,0),
    ('stealth',0,0,5,0,0),
    ('analyst',0,0,10,0,0),
    ('iron-specialist',3,0,0,0,2),
    ('endurance-monk',0,20,0,0,3),
    ('wanderer',0,8,0,3,0),
    ('phantom',0,0,5,5,0)
  ) perks(skill_id,attack,hp,agility,speed,guard) using(skill_id)
  where user_id=player
$$;
revoke execute on function public.dungeon_skills(uuid) from public,anon,authenticated;

-- Use the phase 83 gear integration points to keep equipment and skills separate.
do $patch$
declare
  gate text:=pg_get_functiondef('public.dungeon_gate(jsonb)'::regprocedure);
  training text:=replace(pg_get_functiondef('public.finalize_training_v23(jsonb)'::regprocedure),chr(13),'');
  equip text:=pg_get_functiondef('public.set_skill_equipped(text,boolean)'::regprocedure);
  old text;
begin
  if strpos(gate,'gear jsonb; assessed jsonb;')=0 or strpos(gate,'gear:=public.combat_gear(me);')=0
     or strpos(gate,'higher:=tier>sysfit_rank_index(p.rank);')=0
    then raise exception 'Expected the phase 83 dungeon'; end if;
  gate:=replace(gate,'gear jsonb; assessed jsonb;','skills jsonb; gear jsonb; assessed jsonb;');
  gate:=replace(gate,'gear:=public.combat_gear(me);',$expr$gear:=public.combat_gear(me);
  skills:=public.dungeon_skills(me);
  p.speed:=p.speed+(skills->>'speed')::int;
  agility:=agility+(skills->>'agility')::int;$expr$);
  old:='higher:=tier>sysfit_rank_index(p.rank);';
  gate:=replace(gate,old,$expr$hp:=hp+(skills->>'hp')::int;
    attack:=attack+(skills->>'attack')::int;
    resistance:=resistance+(skills->>'guard')::numeric/100;
    $expr$||old);
  old:=$expr$'gear',gear,'boost',boost.kind$expr$;
  if array_length(string_to_array(gate,old),1)<>3 then raise exception 'Unexpected dungeon response'; end if;
  gate:=replace(gate,old,$expr$'skills',skills,$expr$||old);
  execute gate;

  -- A verifiable unlock based on training variety. Existing equips stay in place.
  old:='if player.level < required_level';
  if strpos(equip,old)=0 then raise exception 'Unexpected skill unlock rules'; end if;
  equip:=replace(equip,old,old||$expr$
      or (skill='wanderer' and (select count(*) from jsonb_each_text(player.sessions_by_type)
        where value::int>0)<5)$expr$);
  execute equip;

  -- The strongest matching rate replaces the 5% off-focus rate for each
  -- skill. Add rates before rounding. The existing paid-day gate still
  -- zeroes the XP base for repeat, incomplete and ineligible workouts.
  old:=$expr$  select round(v_adjusted * coalesce(sum(case
    when skill_id='unbroken-will' and v_prev.streak_days >= 30 then 0.15
    when skill_id='system-devotion' and v_prev.streak_days >= 60 then 0.20
    when v_primary='strength' then case skill_id when 'iron-body' then 0.12 when 'steel-body' then 0.18 when 'titan-body' then 0.25 end
    when v_primary='stamina' then case skill_id when 'endurance-core' then 0.12 when 'second-wind' then 0.18 when 'iron-lungs' then 0.25 end
    when v_primary='speed' then case skill_id when 'quick-step' then 0.12 when 'velocity-boost' then 0.18 when 'ghost-step' then 0.25 end
  end),0)) into v_skill_xp from skill_equips where user_id = v_user_id;$expr$;
  old:=replace(old,chr(13),'');
  if strpos(training,old)=0 then raise exception 'Unexpected workout XP rules'; end if;
  training:=replace(training,old,$expr$  select round(v_adjusted * coalesce(sum(case
    when skill_id='unbroken-will' and v_prev.streak_days >= 30 then 0.15
    when skill_id='system-devotion' and v_prev.streak_days >= 60 then 0.20
    when focus=v_primary then rate
    when focus is not null then 0.05
    else 0 end),0)) into v_skill_xp
  from skill_equips left join (values
    ('iron-body','strength',0.12),('steel-body','strength',0.18),('titan-body','strength',0.25),
    ('endurance-core','stamina',0.12),('second-wind','stamina',0.18),('iron-lungs','stamina',0.25),
    ('quick-step','speed',0.12),('velocity-boost','speed',0.18),('ghost-step','speed',0.25)
  ) bonuses(skill_id,focus,rate) using(skill_id) where user_id=v_user_id;$expr$);
  execute training;
end $patch$;
notify pgrst,'reload schema';
commit;
