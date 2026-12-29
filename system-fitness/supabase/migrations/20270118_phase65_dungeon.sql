-- SYSFIT 1.0.11. Apply once after phase 64.
begin;
set local lock_timeout='5s';
do $check$
begin
  if not exists(select from information_schema.columns where table_schema='public' and table_name='forge_catalog' and column_name='required_wins')
    then raise exception 'Apply phase 64 first'; end if;
end $check$;

-- Settle gear only after the normal full-workout and daily/weekly reward checks.
alter function public.finalize_session_v27(jsonb) rename to settle_before_gear;
revoke execute on function public.settle_before_gear(jsonb) from public,anon,authenticated;
create function public.finalize_session_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); r jsonb; extra_xp integer; extra_gold integer; lvl integer; points integer;
  equipped text[];
begin
  perform 1 from progression_state where user_id=me for update;
  select receipt into r from session_runs where user_id=me and client_run_id=payload#>>'{session,clientRunId}';
  if found then return r; end if;
  r:=settle_before_gear(payload);
  if (r->>'completionRatio')::numeric<>1 then return r; end if;
  select array_agg(item) into equipped from forge_inventory where hunter=me and worn;
  extra_xp:=round(greatest(0,(r->>'awardedXp')::int-(r->>'skillXp')::int-(r->>'missionXp')::int)*
    ((case when 'blade'=any(equipped) then .10 when 'arc'=any(equipped) then .05 else 0 end)
     +case when 'helm'=any(equipped) then .05 else 0 end));
  extra_gold:=round((r->>'awardedCoins')::int*
    case when 'plate'=any(equipped) then .10 when 'veil'=any(equipped) then .05 else 0 end);
  if extra_xp+extra_gold=0 then return r; end if;
  select level,xp+extra_xp into lvl,points from progression_state where user_id=me;
  while points>=sysfit_xp_for_level(lvl) loop
    points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
  end loop;
  if extra_gold>0 then perform set_config('sysfit.reason','Gear bonus',true); end if;
  update progression_state set xp=points,level=lvl,coins=coins+extra_gold where user_id=me;
  r:=r||jsonb_build_object('gearXp',extra_xp,'gearGold',extra_gold,
    'awardedXp',(r->>'awardedXp')::int+extra_xp,'awardedCoins',(r->>'awardedCoins')::int+extra_gold,
    'newLevel',lvl,'leveledUp',lvl>(r->>'prevLevel')::int);
  update session_runs set receipt=r,awarded_xp=(r->>'awardedXp')::int where user_id=me and id=(r->>'sessionRunId')::uuid;
  return r;
end $$;
revoke execute on function public.finalize_session_v27(jsonb) from public,anon,authenticated;

-- Solar Wings bank tenths on each eligible event. Carry across evolution stages,
-- never bypass the final mastery requirement or count an unrelated event.
alter table public.forge_inventory add column wing_charge int not null default 0 check(wing_charge between 0 and 10);
create or replace function public.advance_companion() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare boost int;
begin
  select count(*)::int into boost from forge_inventory where hunter=new.user_id and item='solar' and worn;
  if tg_table_name='session_runs' then
    if new.blocks_done=new.total_blocks and new.total_blocks>0 and new.mission_id<>'exam' then
      update forge_inventory set sessions=sessions+1,juvenile=case when sessions=9 then now() else juvenile end,
        wing_charge=wing_charge+boost
        where hunter=new.user_id and worn and slot='Companion' and sessions<10;
    end if;
  elsif new.passed and old.passed is not true and new.finished_at is not null then
    update forge_inventory i set
      clears=least(15,clears+1+(wing_charge+boost)/10),
      wing_charge=case when clears+1+(wing_charge+boost)/10>=15 then 0 else (wing_charge+boost)%10 end,
      awakened=coalesce(awakened,case when clears+1+(wing_charge+boost)/10>=15 then now() end),
      ascended=case when awakened is not null and c.mastery=new.mode then now() end
      from forge_catalog c where i.item=c.item and i.hunter=new.user_id and i.worn and i.slot='Companion'
      and juvenile is not null and ascended is null;
  end if;
  return new;
end $$;

-- Exactly one resumable duel per hunter. Inventory and training stats are captured at entry.
create table public.dungeon_state(
  hunter uuid primary key references public.profiles(id) on delete cascade,
  stamp date not null, spent int not null default 0 check(spent between 0 and 2),
  records jsonb not null default '{}', fight jsonb, started timestamptz
);
alter table public.dungeon_state enable row level security;
revoke all on public.dungeon_state from public,anon,authenticated;

-- Only the server decides timing, damage, snapshots, rewards and next turn.
create function public.dungeon_gate(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; energy int; turn_no int;
  charge int; familiar int; elapsed bigint; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  events text:=''; poison int; ready boolean; countered boolean; crit boolean:=false;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0
    and mission_id<>'exam' and created_at>=today::timestamp at time zone 'Asia/Manila');
  quota:=1+trained::int;
  f:=state.fight;
  if cmd='start' then
    if f->>'status'='active' then raise exception 'Resume your active gate'; end if;
    tier:=(payload->>'tier')::int;
    if tier is null or tier not between 0 and least(8,sysfit_rank_index(p.rank)) then raise exception 'Rank required'; end if;
    select coalesce(array_agg(item),'{}') into kit from forge_inventory where hunter=me and worn;
    select item,case when ascended is not null then 4 when awakened is not null then 3 when juvenile is not null then 2 else 1 end
      into buddy,power from forge_inventory where hunter=me and worn and slot='Companion';
    hp:=100+least(50,p.stamina/2);
    attack:=15+least(10,p.strength/10);
    boss:=155+22*tier;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'boss',boss,'maxBoss',boss,
      'attack',attack,'crit',least(25,5+p.speed/5),'recovery',least(10,p.discipline/10),
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'energy',0,'skillCd',0,'petCd',0,
      'poison',0,'counter',false,'revive',buddy is not distinct from 'phoenix',
      'warden',kit @> array['helm','plate','blade'],'rewarded',state.spent<quota,
      'span',1450-50*tier,'hit',10+tier,'intent','Strike');
  elsif cmd='leave' or cmd='move' then
    if f is null or payload->>'nonce' is distinct from f->>'nonce' or f->>'status'<>'active'
      then raise exception 'Turn changed. Reload the fight.'; end if;
    if cmd='leave' then f:=null;
    else
      if move is null or move not in ('attack','guard','skill','pet','ult') then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int; energy:=(f->>'energy')::int;
      turn_no:=(f->>'turn')::int; charge:=(f->>'skillCd')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      ready:=(f->>'revive')::boolean; pair:=(f->>'warden')::boolean;
      if (move='skill' and charge>0) or (move='pet' and (buddy is null or familiar>0))
        or (move='ult' and energy<100) then raise exception 'Ability unavailable'; end if;
      elapsed:=floor(extract(epoch from clock_timestamp()-state.started)*1000);
      if elapsed<150 then raise exception 'Wait for the timing bar'; end if;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::int,200));
      diff:=abs(cursor_pos-(f->>'target')::int);
      grade:=case when diff<=6 then 2 when diff<=17 then 1 else 0 end;
      charge:=greatest(0,charge-1); familiar:=greatest(0,familiar-1);
      damage:=attack; countered:=move='guard' and grade>0;
      if move='guard' then
        guard:=case grade when 2 then incoming when 1 then incoming*4/5 else incoming/2 end;
        damage:=attack/2;
      elsif move='skill' then
        charge:=2;
        damage:=attack+case when f->'kit' ? 'blade' then 21 when f->'kit' ? 'arc' then 15 else 10 end;
      elsif move='ult' then
        damage:=attack*3+case when pair then 36 else 0 end;
        if pair then guard:=incoming; events:='Warden burst. '; end if;
        energy:=0;
      elsif move='pet' then
        familiar:=3;
        damage:=attack+4+power*2;
        case buddy
          when 'ember' then damage:=damage+6+3*power;
          when 'frost' then chill:=2; guard:=incoming*(55+power*10)/100;
          when 'storm' then crit:=true;
          when 'abyss' then poison:=3;
          when 'shadow' then damage:=damage+8+power*3; guard:=6;
          when 'phoenix' then hp:=least((f->>'maxHp')::int,hp+10+power*3);
          when 'leviathan' then guard:=incoming;
          when 'eternal' then energy:=energy+40+power*5;
          when 'sentinel' then guard:=12+2*power; countered:=true;
          else raise exception 'Unknown companion';
        end case;
      end if;
      if (f->>'counter')::boolean then damage:=damage+attack; events:=events||'Counter! '; end if;
      crit:=crit or (move='attack' and random()*100<(f->>'crit')::int);
      damage:=round(damage*(case grade when 2 then 1.5 when 1 then 1 else .55 end)*(case when crit then 1.5 else 1 end));
      if crit then events:=events||'Critical! '; end if;
      if poison>0 then damage:=damage+5+power; poison:=poison-1; events:=events||'Venom. '; end if;
      if tier=3 and f->>'intent'='Feint' and move='attack' then
        damage:=damage/2; events:=events||'Parried. ';
      end if;
      if shade>0 then
        if move='pet' and buddy='shadow' then
          shade:=0; events:=events||'Shade burned. ';
        else
          shade:=shade-damage;
          damage:=greatest(0,-shade); shade:=greatest(0,shade);
          events:=events||'Shade hit. ';
        end if;
      end if;
      boss:=greatest(0,boss-damage);
      if tier>=2 and boss>0 and previous_hp*2>(f->>'maxBoss')::int and boss*2<=(f->>'maxBoss')::int then
        shade:=12;
      end if;
      incoming:=case when boss=0 then 0 else greatest(0,incoming-guard) end;
      if incoming>0 and random()*100<(f->>'crit')::int/3 then incoming:=0; events:=events||'Dodge! '; end if;
      if incoming>0 and move<>'guard' and f->>'intent'='Crush' then
        if tier in (1,8) then
          boss:=least((f->>'maxBoss')::int,boss+10); events:=events||'Drained. ';
        end if;
        if tier in (2,8) then energy:=greatest(0,energy-20); events:=events||'−20 energy. '; end if;
        if tier=4 then charge:=charge+1; events:=events||'Skill delayed. '; end if;
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+power*5; ready:=false; events:=events||'Reborn! '; end if;
      if move<>'ult' then energy:=least(100,energy+18+grade*6+(f->>'recovery')::int); end if;
      rage:=boss*2<=(f->>'maxBoss')::int;
      turn_no:=turn_no+1;
      intent:=case when (turn_no+tier)%3=0 then 'Crush' when (turn_no+tier)%3=1 then 'Strike' else 'Feint' end;
      next_hit:=(case intent when 'Crush' then 26 when 'Strike' then 10 else 6 end)+tier+case when rage then 4 else 0 end;
      if tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
      if tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
      if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
      if boss=0 then
        if (f->>'rewarded')::boolean and state.spent<quota then
          loot:=30; state.spent:=state.spent+1;
          perform set_config('sysfit.reason','Dungeon Gates',true);
          update progression_state set coins=coins+loot where user_id=me;
        end if;
        state.records:=state.records||jsonb_build_object(tier::text,least(turn_no-1,(state.records->>tier::text)::int));
      end if;
      f:=f||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'chill',chill,'span',1450-50*tier+case when chill>0 then 500 else 0 end,'shade',shade,
        'counter',countered,'energy',energy,'skillCd',charge,'petCd',familiar,'poison',poison,'revive',ready,
        'grade',grade,'events',events,'damage',damage,'taken',incoming,'loot',loot,
        'status',case when boss=0 then 'won' when hp=0 then 'lost' else 'active' end);
    end if;
  elsif cmd='view' then
    null;
  else raise exception 'Unknown gate command'; end if;
  if cmd in ('start','move') then
    f:=f||jsonb_build_object('target',25+floor(random()*51)::int,'nonce',gen_random_uuid());
    state.started:=clock_timestamp();
  end if;
  if cmd<>'view' or reset_due then
    update dungeon_state set stamp=state.stamp,spent=state.spent,records=state.records,fight=f,started=state.started where hunter=me;
  end if;
  return jsonb_build_object('rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.records,'fight',f,
    'elapsed',coalesce(floor(extract(epoch from clock_timestamp()-state.started)*1000),0));
end $$;
revoke execute on function public.dungeon_gate(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.11 Dungeon Gates installed' as result;
