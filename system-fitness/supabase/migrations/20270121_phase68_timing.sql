-- SYSFIT 1.0.15. Apply after phase 67. Training saves and inventory are unchanged.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.gate_enemy(integer,integer,boolean,integer)') is null then
    raise exception 'Apply phase 67 first';
  end if;
end $check$;

-- Speed affects time. Agility affects distance on both tracks. Differences
-- saturate so even an extreme mismatch leaves room to react on a phone.
create function public.gate_timing(f jsonb) returns jsonb
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  tier int:=(f->>'tier')::int; wave int:=coalesce((f->>'wave')::int,2);
  spd numeric:=(f->>'speed')::int; foe numeric:=(f->>'enemySpeed')::int;
  agi numeric:=(f->>'agility')::int;
  enemy_agi int:=10+16*tier+case wave when 0 then 6 when 1 then 0 else 12 end;
  tempo numeric:=1+.36*(spd-foe)/(20+spd+foe);
  width_scale numeric:=1+.36*(agi-enemy_agi)/(20+agi+enemy_agi);
  span int; outer_zone numeric; center_zone numeric;
begin
  span:=greatest(1000,least(1850,round((1460-38*tier)*tempo)::int))
    +case when (f->>'chill')::int>0 then 500 else 0 end;
  outer_zone:=round(greatest(12,least(21,17*width_scale)),2);
  center_zone:=round(greatest(4.5,least(7.5,6*width_scale)),2);
  return jsonb_build_object('enemyAgility',enemy_agi,'outerZone',outer_zone,'goldZone',center_zone,
    'span',span,'attackLimit',4*span,'pace',round(tempo,4));
end $$;
revoke execute on function public.gate_timing(jsonb) from public,anon,authenticated;

-- Blade crosses the visible window in proportion to its width. False starts
-- are drawn only in the lead-in and can never score a dodge or a parry.
create or replace function public.gate_window(f jsonb, incoming int, second boolean) returns jsonb
language plpgsql volatile set search_path=public,pg_temp as $$
declare
  tier int:=(f->>'tier')::int; wave int:=coalesce((f->>'wave')::int,2);
  pace numeric:=(f->>'pace')::numeric;
  ms_per_unit numeric:=greatest(18,least(30,(26-.6*tier-wave)*pace))
    +case when (f->>'chill')::int>0 then 4 else 0 end;
  extent numeric:=(f->>'outerZone')::numeric;
  radius int:=round(extent*ms_per_unit);
  style int:=case when second then 3 when f->>'intent'='Feint' then 2
    when wave=2 and random()<.6 then 2 else 1+floor(random()*3)::int end;
  windup int:=(case when second then 1050 when f->>'intent'='Feint' then 1380
    when f->>'intent'='Crush' then 1560 else 1150 end)+floor(random()*180)::int;
  impact int:=650+round(windup*pace)::int+radius+case when (f->>'chill')::int>0 then 300 else 0 end;
begin
  return jsonb_build_object('hit',incoming,'impact',impact,'radius',radius,
    'extent',extent,'perfect',round((f->>'goldZone')::numeric*ms_per_unit),
    'reverse',case when second then not (f#>>'{defense,reverse}')::boolean else random()<.45 end,
    'path',case style
      when 1 then '[[0,0],[47,44],[67,27],[100,52]]'::jsonb
      when 2 then '[[0,0],[23,38],[41,18],[66,47],[78,32],[100,52]]'::jsonb
      else '[[0,0],[33,31],[58,30],[75,14],[100,52]]'::jsonb end);
end $$;

create or replace function public.dungeon_gate(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; energy int; turn_no int;
  familiar int; elapsed bigint; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  defense jsonb; impact int; radius int; block text; expired boolean;
  wave int; higher boolean; target int; style int; path jsonb; first_point jsonb; point jsonb;
  travel numeric; followup int; mid_combo boolean:=false; speed int;
  events text:=''; poison int; ready boolean; empowered boolean:=false; crit boolean:=false;
  overdue boolean:=false; upgrade boolean:=false; agility int;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if payload->>'combat' is distinct from '4' then raise exception 'Update SYSFIT to 1.0.15 or later for precision combat.'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0
    and mission_id<>'exam' and created_at>=today::timestamp at time zone 'Asia/Manila');
  quota:=1+trained::int;
  f:=state.fight;
  agility:=round((p.stamina::numeric+p.discipline)/2);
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
  defense:=f->'defense';
  elapsed:=floor(extract(epoch from clock_timestamp()-state.started)*1000);
  if defense is not null then
    impact:=(defense->>'impact')::int; radius:=(defense->>'radius')::int;
    expired:=elapsed>impact+radius;
    if cmd='view' and expired then cmd:='timeout';
    elsif cmd in ('move','leave') and payload->>'nonce'=f->>'nonce' then
      raise exception 'Defend before your next move. Update SYSFIT to 1.0.15 or later.';
    end if;
  end if;
  if defense is null and f->>'status'='active' and (f->>'boss')::int>0
    and elapsed>=(f->>'attackLimit')::int and cmd in ('view','move') then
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
    hp:=100+least(50,p.stamina/2);
    attack:=15+least(10,p.strength/10);
    higher:=tier>sysfit_rank_index(p.rank);
    speed:=p.speed;
    wave:=0;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'speed',speed,'higher',higher,
      'attack',attack,'agility',agility,'dodges',0,'recovery',least(10,p.discipline/10),
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'energy',0,'petCd',0,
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
      hp:=least((f->>'maxHp')::int,(f->>'hp')::int+ceil((f->>'maxHp')::int*.15)::int);
      f:=(f-array['block','effects','grade','damage','attackType','firstHit','events','timedOut','empowered'])||
        jsonb_build_object('hp',hp,'poison',0,'shade',0,'taken',0)||gate_enemy(tier,wave,higher,(f->>'speed')::int);
    elsif cmd='move' then
      if (f->>'boss')::int=0 then raise exception 'Continue to the next wave'; end if;
      if move is null or move not in ('attack','pet','ult') then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int; energy:=(f->>'energy')::int;
      turn_no:=(f->>'turn')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      pair:=(f->>'warden')::boolean;
      if (move='pet' and (buddy is null or familiar>0))
        or (move='ult' and energy<100) then raise exception 'Ability unavailable'; end if;
      if elapsed<100 then raise exception 'Wait for the timing bar'; end if;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::int,200));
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
      familiar:=greatest(0,familiar-1);
      empowered:=move='attack' and (f->>'counter')::boolean and grade=2;
      damage:=attack+case when f->'kit' ? 'blade' then 6 when f->'kit' ? 'arc' then 3 else 0 end;
      if grade=0 then
        damage:=0;
        events:=case when overdue then 'Turn expired. ' else 'Miss. ' end;
        if move='ult' then energy:=0; end if;
        if move='pet' then familiar:=3; end if;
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
          when 'sentinel' then guard:=12+2*power; energy:=energy+12;
          else raise exception 'Unknown companion';
        end case;
      end if;
      if empowered then events:='Power attack! '; end if;
      if crit then events:=events||'Critical! '; end if;
      if poison>0 then
        if grade>0 then damage:=damage+5+power; events:=events||'Venom. '; end if;
        poison:=poison-1;
      end if;
      damage:=round(damage*(case when empowered then 2 when grade=2 then 1 when grade=1 then .5 else 0 end)
        *(case when crit then 1.5 else 1 end));
      if shade>0 and grade>0 then
        if move='pet' and buddy='shadow' then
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
      if grade>0 and move<>'ult' then energy:=least(100,energy+18+grade*6+(f->>'recovery')::int); end if;
      f:=(f-array['block','effects','firstHit'])||jsonb_build_object('hp',hp,'boss',boss,'chill',chill,
        'shade',shade,'timedOut',overdue,'empowered',empowered,
        'counter',false,'energy',energy,'petCd',familiar,'poison',poison,
        'grade',grade,'events',events,'damage',damage,'taken',0,'attackType',move);
      -- Frost slows the incoming blade as well as the next attack.
      incoming:=greatest(0,incoming-guard);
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
      elsif incoming=0 then
        -- Full shields skip the reaction prompt.
        block:='shield';
      else
        followup:=case when (f->>'double')::boolean then incoming/2 else 0 end;
        f:=f||jsonb_build_object('defense',gate_window(f,incoming-followup,false)||jsonb_build_object('followup',followup));
      end if;
    else
      if defense is null then raise exception 'No attack to defend'; end if;
      incoming:=(defense->>'hit')::int;
      diff:=abs(elapsed-impact);
      if diff<=(defense->>'perfect')::int then
        incoming:=0; block:='perfect';
      elsif diff<=radius then
        incoming:=0; block:='dodge';
      else
        block:=case when elapsed<impact then 'early' else 'miss' end;
      end if;
    end if;

    -- A reaction or a full shield consumes exactly one enemy turn.
    if block is not null then
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      turn_no:=(f->>'turn')::int+1; ready:=(f->>'revive')::boolean;
      energy:=(f->>'energy')::int;
      events:='';
      if wave=2 and incoming>0 and block in ('early','miss') and f->>'intent'='Crush' and coalesce(f#>>'{firstHit,block}','') not in ('early','miss') then
        if tier in (1,8) then
          boss:=least((f->>'maxBoss')::int,boss+10); events:='Drained. ';
        end if;
        if tier in (2,8) then energy:=greatest(0,energy-20); events:=events||'−20 energy. '; end if;
        if tier=4 then energy:=greatest(0,energy-30); events:='−30 energy. '; end if;
      end if;
      if wave=2 and tier=3 and incoming>0 and f->>'intent'='Feint'
         and coalesce(f#>>'{firstHit,block}','') not in ('early','miss') then
        energy:=greatest(0,energy-15); events:='−15 energy. ';
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+(f->>'power')::int*5; ready:=false; events:=events||'Reborn! '; end if;
      followup:=coalesce((defense->>'followup')::int,0);
      mid_combo:=followup>0 and hp>0;
      rage:=wave=2 and boss*2<=(f->>'maxBoss')::int;
      intent:=case when f->>'intent'<>'Crush' and random()<.4 then 'Crush'
        when random()<.56 then 'Feint' else 'Strike' end;
      next_hit:=(case intent when 'Crush' then 40 when 'Strike' then 21 else 15 end)+2*tier+case when rage then 6 else 0 end;
      if wave=2 and tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
      if wave=2 and tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
      if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
      next_hit:=gate_hit(next_hit,wave,higher);
      if mid_combo then
        -- The first block can prime a counter, but cannot free the hunter to attack.
        f:=f||jsonb_build_object('firstHit',jsonb_build_object('block',block,'taken',incoming),
          'defense',gate_window(f,followup,true));
        turn_no:=turn_no-1;intent:=f->>'intent';next_hit:=(f->>'hit')::int;
      else
        f:=f-'defense';
      end if;
      f:=f||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'counter',block='perfect' or (f->>'counter')::boolean,'energy',energy,'revive',ready,
        'parries',coalesce((f->>'parries')::int,0)+(block='perfect')::int,
        'dodges',coalesce((f->>'dodges')::int,0)+(block='dodge')::int,
        'block',block,'taken',incoming+case when mid_combo then 0 else coalesce((f#>>'{firstHit,taken}')::int,0) end,'loot',0,'effects',case when not mid_combo and f ? 'firstHit' then coalesce(f->>'effects','') else '' end||events,'status',case when hp=0 then 'lost' else 'active' end);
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
  return jsonb_build_object('speed',p.speed,'agility',agility,
    'scouting',case when f->>'status' is distinct from 'active' then (
      select jsonb_agg(jsonb_build_array(e->'maxBoss',e->'enemySpeed',e->'double',10+16*t+case w when 0 then 6 when 1 then 0 else 12 end) order by t,w)
      from generate_series(0,8) t cross join generate_series(0,2) w
      cross join lateral (select gate_enemy(t,w,t>sysfit_rank_index(p.rank),p.speed) e) info
    ) end,'combat',4,'expired',cmd='timeout' or overdue,'rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.wave_bests,'soloRecords',state.records,'fight',f,
    'elapsed',coalesce(floor(extract(epoch from clock_timestamp()-state.started)*1000),0));
end $$;
revoke execute on function public.dungeon_gate(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.15 precision combat installed' as result;
