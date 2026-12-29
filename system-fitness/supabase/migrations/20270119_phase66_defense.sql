-- SYSFIT 1.0.13. Install once after phase 65. Existing saves begin on the hunter's turn.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.dungeon_gate(jsonb)') is null then raise exception 'Apply phase 65 first'; end if;
end $check$;

-- An attack that leaves a living, unshielded opponent opens a single timed
-- response. The server stores the deadline and settles missed hits on resume.
create or replace function public.dungeon_gate(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; energy int; turn_no int;
  charge int; familiar int; elapsed bigint; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  defense jsonb; impact int; radius int; block text; expired boolean;
  events text:=''; poison int; ready boolean; countered boolean; crit boolean:=false;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if payload->>'combat' is distinct from '2' then raise exception 'Update SYSFIT to 1.0.13 or later for timed defense.'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0
    and mission_id<>'exam' and created_at>=today::timestamp at time zone 'Asia/Manila');
  quota:=1+trained::int;
  f:=state.fight;
  defense:=f->'defense';
  elapsed:=floor(extract(epoch from clock_timestamp()-state.started)*1000);
  if defense is not null then
    impact:=(defense->>'impact')::int; radius:=(defense->>'radius')::int;
    expired:=elapsed>impact+radius;
    if cmd='view' and expired then cmd:='timeout';
    elsif cmd in ('move','leave') and payload->>'nonce'=f->>'nonce' then
      raise exception 'Defend before your next move. Update SYSFIT to 1.0.13 or later.';
    end if;
  end if;
  if cmd='timeout' and (defense is null or expired is not true) then raise exception 'No expired hit'; end if;
  if cmd='start' then
    if f->>'status'='active' then raise exception 'Resume your active gate'; end if;
    tier:=(payload->>'tier')::int;
    if tier is null or tier not between 0 and least(8,sysfit_rank_index(p.rank)) then raise exception 'Rank required'; end if;
    select coalesce(array_agg(item),'{}') into kit from forge_inventory where hunter=me and worn;
    select item,case when ascended is not null then 4 when awakened is not null then 3 when juvenile is not null then 2 else 1 end
      into buddy,power from forge_inventory where hunter=me and worn and slot='Companion';
    hp:=100+least(50,p.stamina/2);
    attack:=15+least(10,p.strength/10);
    boss:=185+27*tier;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'boss',boss,'maxBoss',boss,
      'attack',attack,'crit',least(25,5+p.speed/5),'recovery',least(10,p.discipline/10),
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'energy',0,'skillCd',0,'petCd',0,
      'poison',0,'counter',false,'revive',buddy is not distinct from 'phoenix',
      'warden',kit @> array['helm','plate','blade'],'rewarded',state.spent<quota,
      'span',1450-50*tier,'hit',21+2*tier,'intent','Strike');
  elsif cmd in ('leave','move','defend','timeout') then
    if f is null or (cmd<>'timeout' and payload->>'nonce' is distinct from f->>'nonce') or f->>'status'<>'active'
      then raise exception 'Turn changed. Reload the fight.'; end if;
    if cmd='leave' then f:=null;
    elsif cmd='move' then
      if move is null or move not in ('attack','skill','pet','ult') then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int; energy:=(f->>'energy')::int;
      turn_no:=(f->>'turn')::int; charge:=(f->>'skillCd')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      pair:=(f->>'warden')::boolean;
      if (move='skill' and charge>0) or (move='pet' and (buddy is null or familiar>0))
        or (move='ult' and energy<100) then raise exception 'Ability unavailable'; end if;
      if elapsed<150 then raise exception 'Wait for the timing bar'; end if;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::int,200));
      diff:=abs(cursor_pos-(f->>'target')::int);
      grade:=case when diff<=6 then 2 when diff<=17 then 1 else 0 end;
      charge:=greatest(0,charge-1); familiar:=greatest(0,familiar-1);
      damage:=attack; countered:=false;
      if move='skill' then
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
      if move<>'ult' then energy:=least(100,energy+18+grade*6+(f->>'recovery')::int); end if;
      f:=(f-'block')||jsonb_build_object('hp',hp,'boss',boss,'chill',chill,
        'span',1450-50*tier+case when chill>0 then 500 else 0 end,'shade',shade,
        'counter',countered,'energy',energy,'skillCd',charge,'petCd',familiar,'poison',poison,
        'grade',grade,'events',events,'damage',damage,'taken',0,'attackType',move);
      incoming:=greatest(0,incoming-guard);
      if boss=0 then
        if (f->>'rewarded')::boolean and state.spent<quota then
          loot:=30; state.spent:=state.spent+1;
          perform set_config('sysfit.reason','Dungeon Gates',true);
          update progression_state set coins=coins+loot where user_id=me;
        end if;
        state.records:=state.records||jsonb_build_object(tier::text,least(turn_no-1,(state.records->>tier::text)::int));
        f:=f||jsonb_build_object('status','won','turn',turn_no+1,'loot',loot);
      elsif incoming=0 then
        -- Full shields skip the reaction prompt.
        block:='shield';
      else
        -- Milliseconds. First turns are forgiving. Feint hesitates and Crush winds up longer.
        impact:=(case f->>'intent' when 'Feint' then 2460 when 'Crush' then 2740 else 2180 end)
          -tier*30+floor(random()*201)::int+case when chill>0 then 300 else 0 end;
        radius:=440-tier*16;
        f:=f||jsonb_build_object('defense',jsonb_build_object('hit',incoming,'impact',impact,
          'radius',radius,'perfect',radius/3));
      end if;
    else
      if defense is null then raise exception 'No attack to defend'; end if;
      incoming:=(defense->>'hit')::int;
      diff:=abs(elapsed-impact);
      if diff<=(defense->>'perfect')::int then
        incoming:=0; block:='perfect';
      elsif diff<=radius then
        incoming:=ceil(incoming*.30); block:='good';
      else
        block:=case when elapsed<impact then 'early' else 'miss' end;
        if random()*100<(f->>'crit')::int/3 then incoming:=0; block:='dodge'; end if;
      end if;
    end if;

    -- A reaction or a full shield consumes exactly one enemy turn.
    if block is not null then
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      turn_no:=(f->>'turn')::int+1; ready:=(f->>'revive')::boolean;
      energy:=(f->>'energy')::int; charge:=(f->>'skillCd')::int;
      events:='';
      if incoming>0 and block in ('early','miss') and f->>'intent'='Crush' then
        if tier in (1,8) then
          boss:=least((f->>'maxBoss')::int,boss+10); events:='Drained. ';
        end if;
        if tier in (2,8) then energy:=greatest(0,energy-20); events:=events||'−20 energy. '; end if;
        if tier=4 then charge:=charge+1; events:='Skill delayed. '; end if;
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+(f->>'power')::int*5; ready:=false; events:=events||'Reborn! '; end if;
      rage:=boss*2<=(f->>'maxBoss')::int;
      intent:=case when (turn_no+tier)%3=0 then 'Crush' when (turn_no+tier)%3=1 then 'Strike' else 'Feint' end;
      next_hit:=(case intent when 'Crush' then 40 when 'Strike' then 21 else 15 end)+2*tier+case when rage then 6 else 0 end;
      if tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
      if tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
      if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
      f:=(f-'defense')||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'counter',block='perfect' or (f->>'counter')::boolean,'energy',energy,'skillCd',charge,'revive',ready,
        'parries',coalesce((f->>'parries')::int,0)+(block='perfect')::int,
        'blocks',coalesce((f->>'blocks')::int,0)+(block='good')::int,
        'block',block,'taken',incoming,'loot',0,'effects',events,'status',case when hp=0 then 'lost' else 'active' end);
    end if;
  elsif cmd='view' then
    null;
  else raise exception 'Unknown gate command'; end if;
  if cmd in ('start','move','defend','timeout') then
    f:=f||jsonb_build_object('target',25+floor(random()*51)::int,'nonce',gen_random_uuid());
    state.started:=clock_timestamp();
  end if;
  if cmd<>'view' or reset_due then
    update dungeon_state set stamp=state.stamp,spent=state.spent,records=state.records,fight=f,started=state.started where hunter=me;
  end if;
  return jsonb_build_object('combat',2,'expired',cmd='timeout','rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.records,'fight',f,
    'elapsed',coalesce(floor(extract(epoch from clock_timestamp()-state.started)*1000),0));
end $$;
revoke execute on function public.dungeon_gate(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.13 timed defense installed' as result;
