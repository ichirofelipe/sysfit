-- SYSFIT 1.0.21 / Phase 73. Apply once after phase 72.
begin;
set local lock_timeout='5s';
do $check$
begin
  if position('lead_ms' in coalesce(pg_get_functiondef(to_regprocedure('public.gate_window(jsonb,integer,boolean)')),''))=0
     or position('hunter_assessments' in coalesce(pg_get_functiondef(to_regprocedure('public.dungeon_gate(jsonb)')),''))=0 then
    raise exception 'Apply SYSFIT through phase 72 first';
  end if;
end $check$;

-- Each whole multiple buys another timed action. A measured zero is valid,
-- so use a denominator of one at zero. Neither fighter has a chain ceiling.
create or replace function public.gate_hits(attacker int, defender int) returns int
language sql immutable set search_path=public,pg_temp as $$
  select greatest(1,attacker/greatest(1,defender))
$$;
revoke execute on function public.gate_hits(int,int) from public,anon,authenticated;

-- Assign a speed type and immutable encounter stats when a wave begins.
create or replace function public.gate_enemy(tier int, wave int, higher boolean, hunter_speed int) returns jsonb
language plpgsql stable set search_path=public,pg_temp as $$
declare
  fast boolean:=wave=0 or (wave=1 and tier in (1,4,7)) or (wave=2 and tier in (1,3,7));
  speed int:=case when fast then 18+34*tier else 10+10*tier end;
  hp int:=gate_hp(tier,wave,higher);
begin
  return jsonb_build_object('wave',wave,'boss',hp,'maxBoss',hp,'enemySpeed',speed,'fast',fast,
    'hunterHits',gate_hits(hunter_speed,speed),'enemyHits',gate_hits(speed,hunter_speed),'swing',1,
    'hit',gate_hit((case wave when 0 then 17 when 1 then 32 else 24 end)+2*tier,wave,higher),
    'intent',case wave when 0 then 'Feint' when 1 then 'Crush' else 'Strike' end);
end $$;
revoke execute on function public.gate_enemy(int,int,boolean,int) from public,anon,authenticated;

create or replace function public.gate_timing(f jsonb) returns jsonb
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  tier int:=(f->>'tier')::int; wave int:=coalesce((f->>'wave')::int,2);
  spd numeric:=(f->>'speed')::int; foe numeric:=(f->>'enemySpeed')::int;
  agi numeric:=(f->>'agility')::int;
  enemy_agi int:=10+16*tier+case wave when 0 then 6 when 1 then 0 else 12 end;
  -- Equal stats retain the normal pace and widths. Swapping speeds inverts
  -- the tempo. The time per pass tends to zero as enemy speed increases.
  tempo numeric:=sqrt((spd+10)/(foe+10));
  -- No minimum width. The advantage curve keeps even a boosted window on
  -- the track at target 72, without clipping or flattening at a stat cutoff.
  width_scale numeric:=3*(agi+1)/(2*(agi+1)+enemy_agi+1);
  span numeric:=(1460-38*tier)*tempo+case when (f->>'chill')::int>0 then 500 else 0 end;
begin
  return jsonb_build_object('enemyAgility',enemy_agi,
    'outerZone',17*width_scale*case when f->>'boost'='mobility-recovery' then 1.08 else 1 end,
    'goldZone',6*width_scale*case when f->>'boost'='core-stability' then 1.08 else 1 end,
    'span',span,'attackLimit',4*span,'pace',tempo);
end $$;
revoke execute on function public.gate_timing(jsonb) from public,anon,authenticated;

create or replace function public.gate_window(f jsonb, incoming int, second boolean) returns jsonb
language plpgsql volatile set search_path=public,pg_temp as $$
declare
  wave int:=coalesce((f->>'wave')::int,2);
  pace numeric:=(f->>'pace')::numeric;
  -- Use the attack track's speed. Recompute because Frost can start or
  -- expire on this very move, before the next attack track is generated.
  ms_per_unit numeric:=(gate_timing(f)->>'span')::numeric/100;
  extent numeric:=(f->>'outerZone')::numeric;
  radius numeric:=extent*ms_per_unit;
  style int:=case when second then 3 when f->>'intent'='Feint' then 2
    when wave=2 and random()<.6 then 2 else 1+floor(random()*3)::int end;
  windup int:=(case when second then 1050 when f->>'intent'='Feint' then 1380
    when f->>'intent'='Crush' then 1560 else 1150 end)+floor(random()*180)::int;
  turns jsonb:=case style
    when 1 then '[[0,0],[47,44],[67,27]]'::jsonb
    when 2 then '[[0,0],[23,38],[41,18],[66,47],[78,32]]'::jsonb
    else '[[0,0],[33,31],[58,30],[75,14]]'::jsonb end;
  last_x numeric:=(turns#>>'{-1,0}')::numeric;
  last_y numeric:=(turns#>>'{-1,1}')::numeric;
  approach numeric;
  lead_ms numeric;
  path jsonb;
begin
  -- Existing clients scale 52 path units to the near edge at 68 - extent.
  -- Keep the jukes, then travel at exactly extent/radius from the final
  -- reversal through both scoring zones. Keep fractional milliseconds.
  approach:=(52-last_y)*(68-extent)/52*radius/extent;
  lead_ms:=(windup*pace+case when (f->>'chill')::int>0 then 300 else 0 end)*last_x/100+approach;
  select jsonb_agg(jsonb_build_array(
    (p->>0)::numeric*(lead_ms-approach)*100/(lead_ms*last_x),p->1) order by n)
    into path from jsonb_array_elements(turns) with ordinality as points(p,n);
  return jsonb_build_object('hit',incoming,'impact',650+lead_ms+radius,'radius',radius,
    'extent',extent,'perfect',(f->>'goldZone')::numeric*ms_per_unit,
    'reverse',case when second then not (f#>>'{defense,reverse}')::boolean else random()<.45 end,
    'path',path||'[[100,52]]'::jsonb);
end $$;
revoke execute on function public.gate_window(jsonb,integer,boolean) from public,anon,authenticated;

create or replace function public.dungeon_gate(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; turn_no int;
  familiar int; elapsed numeric; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  defense jsonb; impact numeric; radius numeric; block text; expired boolean;
  wave int; higher boolean; target int; style int; path jsonb; first_point jsonb; point jsonb;
  travel numeric; mid_combo boolean:=false; speed int;
  swing int; strike int; strikes int; prior_damage int; followup int;
  events text:=''; poison int; ready boolean; empowered boolean:=false; crit boolean:=false; assisted boolean;
  assessed jsonb; boost training_days_69%rowtype; resistance numeric;
  overdue boolean:=false; upgrade boolean:=false; agility int;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if payload->>'combat' is distinct from '5' then raise exception 'Update SYSFIT to 1.0.21 or later for chain combat.'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from training_days_69 where hunter=me and day=today);
  quota:=1+trained::int;
  f:=state.fight;
  select scores into assessed from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
  -- Provisional hunters all use the same starter kit. Old personal records stay intact.
  p.speed:=coalesce((assessed->>'speed')::int,10);
  p.stamina:=coalesce((assessed->>'stamina')::int,10);
  p.strength:=coalesce((assessed->>'strength')::int,10);
  agility:=coalesce((assessed->>'agility')::int,10);
  select * into boost from training_days_69 where hunter=me and remaining>0 and expires>now() order by day desc limit 1;
  wave:=coalesce((f->>'wave')::int,2);
  higher:=coalesce((f->>'higher')::boolean,false);
  -- Give pre-update hunters a full first attack timer. Keep live defense clocks.
  if f->>'status'='active' and not f ? 'attackLimit' then
    upgrade:=true;
    f:=(f-'crit'-'skillCd')||jsonb_build_object('agility',agility,
      'speed',coalesce((f->>'speed')::int,p.speed),'enemySpeed',coalesce((f->>'enemySpeed')::int,10+10*(f->>'tier')::int),
      'counter',false,'dodges',0);
    f:=f||gate_timing(f);
    if not f ? 'defense' then state.started:=clock_timestamp(); end if;
  end if;
  -- Preserve the deadline and damage of an already-issued attack. Old
  -- split strikes finish as issued. The next volley uses the new speeds.
  if f->>'status'='active' and not f ? 'hunterHits' then
    upgrade:=true;
    f:=(f-array['double','energy','recovery'])||jsonb_build_object(
      'hunterHits',gate_hits((f->>'speed')::int,(f->>'enemySpeed')::int),
      'enemyHits',gate_hits((f->>'enemySpeed')::int,(f->>'speed')::int),'swing',1);
    if f ? 'defense' then
      strike:=case when f ? 'firstHit' then 2 else 1 end;
      f:=jsonb_set(f,'{defense}',(f->'defense')||jsonb_build_object(
        'index',strike,'count',strike+case when (f#>>'{defense,followup}')::int>0 then 1 else 0 end));
    end if;
  end if;
  defense:=f->'defense';
  elapsed:=extract(epoch from clock_timestamp()-state.started)*1000;
  if defense is not null then
    impact:=(defense->>'impact')::numeric; radius:=(defense->>'radius')::numeric;
    expired:=elapsed>impact+radius;
    if cmd='view' and expired then cmd:='timeout';
    elsif cmd in ('move','leave') and payload->>'nonce'=f->>'nonce' then
      raise exception 'Defend before your next move.';
    end if;
  end if;
  if defense is null and f->>'status'='active' and (f->>'boss')::int>0
    and elapsed>=(f->>'attackLimit')::numeric and cmd in ('view','move') then
    overdue:=true;
    if cmd='view' then
      cmd:='move';
      payload:=payload||jsonb_build_object('nonce',f->>'nonce');
    end if;
    move:='attack';
  end if;
  if cmd='timeout' and (defense is null or expired is not true) then raise exception 'No expired hit'; end if;
  if cmd='start' then
    if f->>'status'='active' then raise exception 'Resume your active gate'; end if;
    tier:=(payload->>'tier')::int;
    if tier is null or tier not between 0 and least(8,sysfit_rank_index(p.rank)+1) then raise exception 'Rank required'; end if;
    select coalesce(array_agg(item),'{}') into kit from forge_inventory where hunter=me and worn;
    select item,case when ascended is not null then 4 when awakened is not null then 3 when juvenile is not null then 2 else 1 end
      into buddy,power from forge_inventory where hunter=me and worn and slot='Companion';
    if boost.hunter is not null then
      update training_days_69 set remaining=remaining-1 where hunter=me and day=boost.day returning * into boost;
    end if;
    hp:=100+least(50,p.stamina/2);
    attack:=15+least(10,p.strength/10);
    hp:=round(hp*case boost.kind when 'cardio-endurance' then 1.10 when 'full-body' then 1.04 else 1 end);
    attack:=round(attack*case boost.kind when 'upper-body' then 1.08 when 'full-body' then 1.04 else 1 end);
    resistance:=coalesce((assessed->>'endurance')::int,10)*.0015+case when boost.kind='lower-body' then .08 else 0 end;
    higher:=tier>sysfit_rank_index(p.rank);
    speed:=p.speed;
    wave:=0;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'speed',speed,'higher',higher,
      'boost',boost.kind,'resistance',resistance,'attack',attack,'agility',agility,'dodges',0,
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'petCd',0,
      'poison',0,'counter',false,'revive',buddy is not distinct from 'phoenix',
      'warden',kit @> array['helm','plate','blade'],'rewarded',state.spent<quota,
      'timedOut',false)||gate_enemy(tier,wave,higher,speed);
  elsif cmd in ('advance','leave','move','defend','timeout') then
    if f is null or (cmd<>'timeout' and payload->>'nonce' is distinct from f->>'nonce') or f->>'status'<>'active'
      then raise exception 'Turn changed. Reload the fight.'; end if;
    if cmd='leave' then f:=null;
    elsif cmd='advance' then
      if wave>=2 or (f->>'boss')::int<>0 or defense is not null then raise exception 'Finish this wave first'; end if;
      wave:=wave+1; tier:=(f->>'tier')::int;
      -- Keep actual HP, gear and cooldowns. Clear only encounter state.
      f:=(f-array['block','effects','grade','damage','attackType','firstHit','events','timedOut','empowered','guard','lastTaken'])||
        jsonb_build_object('poison',0,'shade',0,'taken',0)||gate_enemy(tier,wave,higher,(f->>'speed')::int);
    elsif cmd='move' then
      if (f->>'boss')::int=0 then raise exception 'Continue to the next wave'; end if;
      if move is distinct from 'attack' then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int;
      turn_no:=(f->>'turn')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      pair:=(f->>'warden')::boolean;
      swing:=(f->>'swing')::int;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::numeric,200));
      if f ? 'path' then
        travel:=cursor_pos;
        first_point:=f#>'{path,0}';
        for point in select value from jsonb_array_elements(f->'path') loop
          if (point->>0)::numeric>(first_point->>0)::numeric and travel<=(point->>0)::numeric then
            cursor_pos:=(first_point->>1)::numeric+(travel-(first_point->>0)::numeric)*
              ((point->>1)::numeric-(first_point->>1)::numeric)/((point->>0)::numeric-(first_point->>0)::numeric);
            exit;
          end if;
          first_point:=point;
        end loop;
      end if;
      diff:=abs(cursor_pos-(f->>'target')::int);
      grade:=case when overdue then 0 when diff<=(f->>'goldZone')::numeric then 2
        when diff<=(f->>'outerZone')::numeric then 1 else 0 end;
      assisted:=buddy is not null and familiar=0 and grade>0;
      familiar:=greatest(0,familiar-1);
      empowered:=(f->>'counter')::boolean and grade=2;
      damage:=attack+case when f->'kit' ? 'blade' then 6 when f->'kit' ? 'arc' then 3 else 0 end;
      if grade=0 then
        damage:=0;
        events:=case when overdue then 'Turn expired. ' else 'Miss. ' end;
      elsif assisted then
        familiar:=3;
        damage:=damage+4+power*2;
        case buddy
          when 'ember' then damage:=damage+6+3*power;
          when 'frost' then chill:=2; guard:=incoming*(55+power*10)/100;
          when 'storm' then crit:=true;
          when 'abyss' then poison:=3;
          when 'shadow' then damage:=damage+8+power*3; guard:=6;
          when 'phoenix' then hp:=least((f->>'maxHp')::int,hp+10+power*3);
          when 'leviathan' then guard:=incoming;
          when 'eternal' then chill:=2+power;
          when 'sentinel' then guard:=12+2*power;
          else raise exception 'Unknown companion';
        end case;
      end if;
      if empowered and pair then
        guard:=incoming; events:='Warden counter. ';
      elsif empowered then events:='Power attack! '; end if;
      if crit then events:=events||'Critical! '; end if;
      if poison>0 then
        if grade>0 then damage:=damage+5+power; events:=events||'Venom. '; end if;
        poison:=poison-1;
      end if;
      damage:=round(damage*(case when empowered then 2 when grade=2 then 1 when grade=1 then .5 else 0 end)
        *(case when crit then 1.5 else 1 end));
      if shade>0 and grade>0 then
        if assisted and buddy='shadow' then
          shade:=0; events:=events||'Shade burned. ';
        else
          shade:=shade-damage;
          damage:=greatest(0,-shade); shade:=greatest(0,shade);
          events:=events||'Shade hit. ';
        end if;
      end if;
      boss:=greatest(0,boss-damage);
      if wave=2 and tier>=2 and boss>0 and previous_hp*2>(f->>'maxBoss')::int and boss*2<=(f->>'maxBoss')::int then
        shade:=12;
      end if;
      -- A shield earned early in a hunter chain protects the next enemy
      -- volley. Keep the strongest one, without stacking multiple guards.
      guard:=greatest(guard,coalesce((f->>'guard')::int,0));
      f:=(f-array['block','effects','firstHit','guard','lastTaken'])||jsonb_build_object('hp',hp,'boss',boss,'chill',chill,
        'shade',shade,'timedOut',overdue,'empowered',empowered,
        'counter',false,'petCd',familiar,'poison',poison,
        'grade',grade,'events',events,'damage',damage,'taken',0,'attackType',case when assisted then 'pet' else 'attack' end);
      -- Companion slows affect both the incoming blade and the next attack.
      incoming:=greatest(0,round(incoming*(1-coalesce((f->>'resistance')::numeric,0)))-guard);
      if boss=0 and wave<2 then
        f:=f||jsonb_build_object('turn',turn_no+1,'loot',0);
      elsif boss=0 then
        if (f->>'rewarded')::boolean and state.spent<quota then
          loot:=30; state.spent:=state.spent+1;
          perform set_config('sysfit.reason','Dungeon Gates',true);
          update progression_state set coins=coins+loot where user_id=me;
        end if;
        if f ? 'wave' then
          state.wave_bests:=state.wave_bests||jsonb_build_object(tier::text,least(turn_no-1,(state.wave_bests->>tier::text)::int));
        else
          state.records:=state.records||jsonb_build_object(tier::text,least(turn_no-1,(state.records->>tier::text)::int));
        end if;
        f:=f||jsonb_build_object('status','won','turn',turn_no+1,'loot',loot);
      elsif not overdue and swing<(f->>'hunterHits')::int then
        -- Each swing gets a new target, deadline and nonce below. A timeout
        -- forfeits the rest of this sequence. A kill always ends it immediately.
        f:=f||jsonb_build_object('swing',swing+1,'guard',guard);
      elsif incoming=0 then
        block:='shield';
      else
        f:=f||jsonb_build_object('defense',gate_window(f,incoming,false)||
          jsonb_build_object('index',1,'count',f->'enemyHits'));
      end if;
    else
      if defense is null then raise exception 'No attack to defend'; end if;
      incoming:=(defense->>'hit')::int;
      diff:=abs(elapsed-impact);
      if diff<=(defense->>'perfect')::numeric then
        incoming:=0; block:='perfect';
      elsif diff<=radius then
        incoming:=0; block:='dodge';
      else
        block:=case when elapsed<impact then 'early' else 'miss' end;
      end if;
    end if;

    -- Only the end of a volley advances the turn. No per-hit arrays:
    -- store the running damage and use a fresh server clock for each blade.
    if block is not null then
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      turn_no:=(f->>'turn')::int+1; ready:=(f->>'revive')::boolean;
      strike:=coalesce((defense->>'index')::int,1);
      strikes:=coalesce((defense->>'count')::int,1);
      prior_damage:=case when strike>1 then coalesce((f->>'taken')::int,0) else 0 end;
      events:='';
      if wave=2 and tier in (1,8) and incoming>0 and block in ('early','miss')
          and f->>'intent'='Crush' and prior_damage=0 then
        boss:=least((f->>'maxBoss')::int,boss+10); events:='Drained. ';
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+(f->>'power')::int*5; ready:=false; events:=events||'Reborn! '; end if;
      mid_combo:=strike<strikes and hp>0;
      if mid_combo then
        followup:=coalesce((defense->>'followup')::int,(defense->>'hit')::int);
        f:=f||jsonb_build_object('defense',gate_window(f,followup,true)||
          jsonb_build_object('index',strike+1,'count',strikes));
        turn_no:=turn_no-1;intent:=f->>'intent';next_hit:=(f->>'hit')::int;
      else
        f:=(f-'defense'-'firstHit')||jsonb_build_object('swing',1);
        rage:=wave=2 and boss*2<=(f->>'maxBoss')::int;
        intent:=case when f->>'intent'<>'Crush' and random()<.4 then 'Crush'
          when random()<.56 then 'Feint' else 'Strike' end;
        next_hit:=(case intent when 'Crush' then 40 when 'Strike' then 21 else 15 end)+2*tier+case when rage then 6 else 0 end;
        if wave=2 and tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
        if wave=2 and tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
        if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
        next_hit:=gate_hit(next_hit,wave,higher);
      end if;
      f:=f||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'counter',block='perfect' or (f->>'counter')::boolean,'revive',ready,
        'parries',coalesce((f->>'parries')::int,0)+(block='perfect')::int,
        'dodges',coalesce((f->>'dodges')::int,0)+(block='dodge')::int,
        'block',block,'lastTaken',incoming,'taken',prior_damage+incoming,'loot',0,
        'effects',case when strike>1 then coalesce(f->>'effects','') else '' end||events,'status',case when hp=0 then 'lost' else 'active' end);
    end if;
  elsif cmd='view' then
    null;
  else raise exception 'Unknown gate command'; end if;
  if cmd in ('start','advance','move','defend','timeout') then
    f:=f||jsonb_build_object('nonce',gen_random_uuid());
    if not f ? 'defense' and (f->>'boss')::int>0 and f->>'status'='active' then
      f:=f||gate_timing(f);
      style:=case when wave=2 and random()<.5 then 2 else 1+floor(random()*3)::int end;
      target:=42+floor(random()*31)::int;
      path:=gate_path(style,target);
      f:=f||jsonb_build_object('target',target,'path',path);
    end if;
    state.started:=clock_timestamp();
  end if;
  if cmd<>'view' or reset_due or upgrade then
    update dungeon_state set stamp=state.stamp,spent=state.spent,records=state.records,wave_bests=state.wave_bests,fight=f,started=state.started where hunter=me;
  end if;
  return jsonb_build_object('provisional',assessed is null,'boost',boost.kind,'remaining',coalesce(boost.remaining,0),'speed',p.speed,'agility',agility,
    'scouting',case when f->>'status' is distinct from 'active' then (
      select jsonb_agg(jsonb_build_array(e->'maxBoss',e->'enemySpeed',e->'enemyHits',10+16*t+case w when 0 then 6 when 1 then 0 else 12 end,e->'hunterHits') order by t,w)
      from generate_series(0,8) t cross join generate_series(0,2) w
      cross join lateral (select gate_enemy(t,w,t>sysfit_rank_index(p.rank),p.speed) e) info
    ) end,'combat',5,'expired',cmd='timeout' or overdue,'rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.wave_bests,'soloRecords',state.records,'fight',f,
    'elapsed',coalesce(extract(epoch from clock_timestamp()-state.started)*1000,0));
end $$;
revoke execute on function public.dungeon_gate(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT phase 73 installed. Use 1.0.21 or later for Dungeon Gates.' as result;
