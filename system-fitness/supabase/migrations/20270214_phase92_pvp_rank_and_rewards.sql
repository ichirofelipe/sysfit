-- Phase 92. Live matchmaking, low-rank AI practice and Arena reward indicators.
begin;
set local lock_timeout='5s';

-- Preserve in-progress games and their original settlement. Pre-upgrade
-- waiting rooms have no confirmed tier or new stake and must be requeued.
alter table public.pvp_rooms drop constraint pvp_rooms_fee_check,
  add constraint pvp_rooms_fee_check check(fee in (0,10,15,20,30,40,60,80,100,150)),
  add column tier text;
alter table public.pvp_seats
  add column bot boolean not null default false check(not bot or hunter is null),
  add column joined_at timestamptz not null default now();
update public.pvp_rooms set status='expired' where status='waiting';
create index pvp_tier_queue on public.pvp_rooms(tier,mode,rules,fee,expires) where status='waiting' and matchmaking;

-- Use the exact same snapshot as combat. Compare the five-stat total to
-- each exam's combined requirements so a single low stat cannot hold down a tier.
create function public.pvp_rank(player uuid) returns text
language sql stable set search_path=public,pg_temp as $$
  with ratings as (
    select starter_ratings()||coalesce((select scores from hunter_assessments
      where hunter=player and finished is not null order by finished desc,id desc limit 1),'{}') as stats
  ), points as (
    select (stats->>'strength')::int+(stats->>'stamina')::int+(stats->>'endurance')::int+
      (stats->>'agility')::int+(stats->>'speed')::int as total from ratings
  )
  select tier from progression_state p cross join points
    cross join unnest(array['E','D','C','B','A','S','SS','SSS','Monarch']) as ranks(tier)
    left join lateral rank_exam_plan(tier) plan on true
  where p.user_id=player and (tier=p.rank or total>=plan.physical*3+plan.quick*2)
  order by sysfit_rank_index(tier) desc limit 1
$$;

create function public.pvp_stake(tier text) returns int language sql immutable set search_path=public,pg_temp as $$
  select (array[10,15,20,30,40,60,80,100,150])[sysfit_rank_index(tier)+1]
$$;

-- Draw each attribute within the current tier, below the next tier's minimum.
create function public.pvp_ai_stats(tier text) returns jsonb
language sql volatile set search_path=public,pg_temp as $$
  select jsonb_object_agg(stat,lo+floor(random()*(hi-lo))::int)
  from (
    select stat,
      coalesce(case when fast then current_plan.quick else current_plan.physical end,5) lo,
      case when fast then next_plan.quick else next_plan.physical end hi
    from (values ('strength',false),('endurance',false),('stamina',false),('agility',true),('speed',true)) a(stat,fast)
      cross join rank_exam_plan((array['D','C','B'])[sysfit_rank_index(tier)+1]) next_plan
      left join rank_exam_plan(tier) current_plan on true
  ) bounds
$$;
revoke execute on function public.pvp_rank(uuid),public.pvp_stake(text),public.pvp_ai_stats(text) from public,anon,authenticated;

-- Resolve simulated actions on the same clock as real attacks, independently
-- of the player's taps. Bot seats exist exclusively in zero-fee matches.


create or replace function public.pvp_tick(r public.pvp_rooms,t timestamptz) returns public.pvp_rooms
language plpgsql set search_path=public,pg_temp as $$
declare
  a pvp_seats%rowtype; b pvp_seats%rowtype; pair int[]; width int; winner int; remaining int;
  aim jsonb; swing numeric; block_error numeric;
  da int; db int; tie boolean; advance boolean; changed boolean:=false;
begin
  if r.status='waiting' then
    delete from pvp_seats where room=r.id and (hunter is null or seen<t-interval '45 seconds');
    if t>=r.expires then r.status:='expired'; changed:=true; end if;
  elsif r.status='playing' and r.mode='fitness' then
    update pvp_seats set withdrawn=true where room=r.id and reps is null and not withdrawn
      and (hunter is null or t>=r.expires or (started is null and t>r.starts+interval '75 seconds')
           or t>started+interval '68 seconds');
    if not exists(select from pvp_seats where room=r.id and not withdrawn and reps is null) then
      select case when count(*)=1 and max(reps)>0 then max(seat) end into r.champion from pvp_seats
        where room=r.id and reps=(select max(reps) from pvp_seats where room=r.id);
      r.status:='finished'; changed:=true;
    end if;
  elsif r.status='playing' then
    while r.status='playing' and t>=r.starts+interval '10 seconds' loop
      if r.fee=0 then
        -- Sample independent aim errors for attack and defense once per turn.
        for a in select * from pvp_seats where room=r.id and bot and out_at is null loop
          select * into b from pvp_seats where room=r.id and seat<>a.seat and out_at is null
            and (seat-1)/(1<<r.stage)=(a.seat-1)/(1<<r.stage);
          if not found then continue; end if;
          aim:=pvp_meter(a,b);
          swing:=random()*(34-3*sysfit_rank_index(r.tier));
          block_error:=random()*(55-4*sysfit_rank_index(r.tier));
          update pvp_seats set attack=case when swing<=(aim->>'gold')::numeric then 1 when swing<=(aim->>'blue')::numeric then .5 else 0 end,
            defense=case when block_error<=(aim->>'gold')::numeric then 1 when block_error<=(aim->>'blue')::numeric then .5 else 0 end,
            precision_sum=precision_sum+200-swing-block_error,played=true where room=r.id and seat=a.seat;
        end loop;
      end if;
      width:=1<<r.stage; advance:=true; changed:=true;
      for pair in select array_agg(seat order by seat) from pvp_seats
        where room=r.id and out_at is null group by (seat-1)/width loop
        if cardinality(pair)=1 then
          -- A bye or a winner waiting for the other pairs.
          update pvp_seats set out_at=r.stage where room=r.id and seat=pair[1] and (withdrawn or (hunter is null and not bot));
          continue;
        end if;
        select * into a from pvp_seats where room=r.id and seat=pair[1];
        select * into b from pvp_seats where room=r.id and seat=pair[2];
        a.idle:=case when a.attack is null and a.defense is null then a.idle+1 else 0 end;
        b.idle:=case when b.attack is null and b.defense is null then b.idle+1 else 0 end;
        a.withdrawn:=a.withdrawn or (a.hunter is null and not a.bot) or a.idle>=2;
        b.withdrawn:=b.withdrawn or (b.hunter is null and not b.bot) or b.idle>=2;
        da:=case when a.withdrawn or b.defense>0 then 0 else round(a.power*coalesce(a.attack,0)*
          (1-b.resistance)*case when a.counter and a.attack=1 then 2 else 1 end) end;
        db:=case when b.withdrawn or a.defense>0 then 0 else round(b.power*coalesce(b.attack,0)*
          (1-a.resistance)*case when b.counter and b.attack=1 then 2 else 1 end) end;
        a.hp:=greatest(0,a.hp-db); b.hp:=greatest(0,b.hp-da);
        update pvp_seats s set hp=case when seat=a.seat then a.hp else b.hp end,
          idle=case when seat=a.seat then a.idle else b.idle end,
          withdrawn=case when seat=a.seat then a.withdrawn else b.withdrawn end,
          counter=coalesce(defense=1 and (case when seat=a.seat then b.attack else a.attack end)>0,false),
          feedback=jsonb_build_object('dealt',case when seat=a.seat then da else db end,
            'taken',case when seat=a.seat then db else da end,'attack',attack,'defense',defense),
          attack=null,defense=null where s.room=r.id and s.seat=any(pair);
        if not a.withdrawn and not b.withdrawn and a.hp>0 and b.hp>0 and r.turn<10 then
          advance:=false; continue;
        end if;
        tie:=false;
        winner:=case when a.withdrawn and b.withdrawn then null
          when b.withdrawn then a.seat when a.withdrawn then b.seat
          when a.hp*b.maximum>b.hp*a.maximum then a.seat when a.hp*b.maximum<b.hp*a.maximum then b.seat
          when a.precision_sum>b.precision_sum then a.seat when b.precision_sum>a.precision_sum then b.seat end;
        if winner is null and r.mode='royale' and not a.withdrawn then
          -- Never decide a prize by chance. An exact tie eliminates both.
          tie:=true;
        end if;
        update pvp_seats set out_at=r.stage where room=r.id and seat=any(pair) and seat is distinct from winner;
        r.results:=r.results||jsonb_build_array(jsonb_build_object('stage',r.stage,'pair',pair,'winner',winner,
          'tieBreak',tie,'forfeit',a.withdrawn or b.withdrawn));
      end loop;
      if advance then
        select count(*),max(seat) into remaining,winner from pvp_seats where room=r.id and out_at is null;
        if remaining<=1 then r.champion:=winner; r.status:='finished'; exit; end if;
        r.stage:=r.stage+1; r.turn:=1; r.starts:=r.starts+interval '19 seconds';
        update pvp_seats set hp=maximum,attack=null,defense=null,counter=false,precision_sum=0,idle=0,feedback=null
          where room=r.id and out_at is null;
      else
        r.turn:=r.turn+1; r.starts:=r.starts+interval '12 seconds';
      end if;
      r.target:=30+floor(random()*41)::int; r.guard:=30+floor(random()*41)::int;
    end loop;
  end if;
  if changed then
    update pvp_rooms set status=r.status,stage=r.stage,turn=r.turn,starts=r.starts,target=r.target,
      guard=r.guard,results=r.results,champion=r.champion where id=r.id;
  end if;
  if r.status='finished' and r.champion is not null and not exists(
    select from pvp_seats where room=r.id and seat=r.champion and played and (hunter is not null or bot)) then
    r.champion:=null;
    update pvp_rooms set champion=null where id=r.id;
  end if;
  if r.status='finished' and r.paid and not r.settled then
    -- No transfers for empty rooms or uncontested wins. Lock wallets in UUID order.
    if (select count(*) from pvp_seats where room=r.id and played)<2
       or not exists(select from pvp_seats where room=r.id and seat=r.champion and hunter is not null)
      then r.champion:=null; end if;
    perform 1 from progression_state where user_id in (select hunter from pvp_seats where room=r.id)
      order by user_id for update;
    update pvp_seats set credit=case when r.champion is null then r.fee
      when seat=r.champion then r.fee*r.seats else 0 end where room=r.id;
    -- The existing wallet trigger consumes its reason after each individual update.
    for a in select * from pvp_seats where room=r.id and credit>0 and hunter is not null loop
      perform set_config('sysfit.reason',case when r.champion is null then 'PvP entry refund' else 'PvP victory' end,true);
      update progression_state set coins=coins+a.credit where user_id=a.hunter;
    end loop;
    update pvp_rooms set settled=true,champion=r.champion where id=r.id;
    r.settled:=true;
  end if;
  return r;
end $$;

CREATE OR REPLACE FUNCTION public.pvp_room(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; game text:=payload->>'mode'; variant text:=payload->>'rules';
  cost int; my_tier text; lobby jsonb; ai_available timestamptz;
  r pvp_rooms%rowtype; a pvp_seats%rowtype; b pvp_seats%rowtype;
  t timestamptz; i int; elapsed numeric; sweep numeric; dist numeric; grade numeric; meter jsonb;
  frames jsonb; n int; last_ms int; score int; roster jsonb; st jsonb; pos int;
begin
  if me is null or payload->>'owner' is distinct from me::text or not exists(
    select from profiles where id=me and onboarding_completed_at is not null) then raise exception 'Sign in and finish setup'; end if;
  my_tier:=pvp_rank(me);
  cost:=case when payload->>'paid'='true' then pvp_stake(my_tier) else 0 end;
  lobby:=jsonb_build_object('relics',true,'tier',my_tier,'stake',pvp_stake(my_tier),
    'balance',(select coins from progression_state where user_id=me));
  -- Settle abandoned games even if neither player returns. This bounded sweep
  -- runs on lobby traffic and needs no privileged scheduler or client timer.
  if cmd='view' and not exists(select from pvp_seats where hunter=me and not dismissed) then
    for r in select * from pvp_rooms where status in ('waiting','playing') and expires<now()
      order by expires limit 4 for update skip locked loop
      perform pvp_tick(r,clock_timestamp());
      if r.status='waiting' then delete from pvp_rooms where id=r.id; end if;
    end loop;
    r:=null;
  end if;
  if cmd in ('create','join','find') then
    perform pg_advisory_xact_lock(820081);
    if exists(select from pvp_seats where hunter=me and not dismissed) then raise exception 'Return to your current room'; end if;
    if cmd='join' then
      select * into r from pvp_rooms where code=upper(trim(payload->>'code')) and not matchmaking for update;
      if r.id is null then raise exception 'Check your invitation code'; end if;
      if r.tier is distinct from my_tier then raise exception 'This room requires the same PvP rank.'; end if;
    else
      if game is null or variant is null or game not in ('clash','fitness','royale')
        or (game='fitness' and variant not in ('squat','push'))
        or (game<>'fitness' and variant not in ('hunter','equal')) then raise exception 'Choose a valid mode'; end if;
      if cmd='create' and cost>0 then raise exception 'Private rooms are free'; end if;
      if cmd='find' then
        select * into r from pvp_rooms q where matchmaking and mode=game and rules=variant and fee=cost and tier=my_tier
          and status='waiting' and expires>clock_timestamp()+interval '10 seconds'
          and (select count(*) from pvp_seats where room=q.id and seen>clock_timestamp()-interval '45 seconds')<seats
          and not exists(select from pvp_seats where room=q.id and (social_blocked(hunter) or pvp_rank(hunter) is distinct from my_tier))
          order by expires limit 1 for update;
      end if;
      if r.id is null then
        insert into pvp_rooms(mode,rules,matchmaking,seats,fee,tier)
          values(game,variant,cmd='find',case when game='royale' then 8 else 2 end,cost,my_tier) returning * into r;
      end if;
    end if;
    r:=pvp_tick(r,clock_timestamp());
    if r.status<>'waiting' or exists(select from pvp_seats where room=r.id and social_blocked(hunter))
      then raise exception 'Room unavailable'; end if;
    if not exists(select from progression_state where user_id=me and coins>=r.fee) then raise exception 'Not enough Gold'; end if;
    select min(x) into pos from generate_series(1,r.seats) x where not exists(
      select from pvp_seats where room=r.id and seat=x);
    if pos is null then raise exception 'Room full'; end if;
    insert into pvp_seats(room,seat,hunter) values(r.id,pos,me);
    cmd:='view';
  else
    select q.* into r from pvp_rooms q join pvp_seats s on s.room=q.id
      where s.hunter=me and not s.dismissed for update of q;
    if cmd is distinct from 'view' and (r.id is null or payload->>'id' is distinct from r.id::text)
      then raise exception 'Room changed. Refresh to continue.'; end if;
  end if;
  if r.id is null then return lobby; end if;
  t:=clock_timestamp();
  r:=pvp_tick(r,t);
  select * into a from pvp_seats where room=r.id and hunter=me and not dismissed;
  if a.seat is null then return lobby; end if;
  if r.matchmaking and r.status='waiting' and r.tier in ('E','D','C')
     and (select count(*) from pvp_seats where room=r.id)=1 then
    ai_available:=a.joined_at+interval '20 seconds';
  end if;
  if cmd='ai' then
    if ai_available is null or t<ai_available then raise exception 'Keep waiting for a hunter.'; end if;
    -- An explicit switch closes human matchmaking under the room lock.
    -- Cancel the stake before adding any bots. A real join racing this call
    -- either wins the seat first or finds a different waiting room.
    update pvp_rooms set fee=0 where id=r.id returning * into r;
    insert into pvp_seats(room,seat,bot,ready,seen)
      select r.id,x,true,true,t from generate_series(1,r.seats) x where x<>a.seat;
    ai_available:=null;
  end if;
  if cmd='leave' then
    if r.status='waiting' then
      delete from pvp_seats where room=r.id and hunter=me;
      update pvp_seats set ready=false where room=r.id;
      if not found then delete from pvp_rooms where id=r.id; end if;
    elsif r.status='playing' and a.out_at is null and not a.withdrawn then
      if payload->>'forfeit' is distinct from 'true' then raise exception 'Match started. Confirm forfeit.'; end if;
      if a.reps is not null then raise exception 'Your result is saved. Wait for your rival.'; end if;
      update pvp_seats set withdrawn=true where room=r.id and hunter=me;
      r:=pvp_tick(r,t);
    else
      update pvp_seats set dismissed=true where room=r.id and hunter=me;
    end if;
    if not exists(select from pvp_seats where hunter=me and room=r.id and not dismissed) then
      return lobby; end if;
  elsif cmd in ('ready','ai') and r.status='waiting' then
    if payload->>'fee' is distinct from r.fee::text then raise exception 'Confirm the displayed entry fee'; end if;
    if exists(select from pvp_seats where room=r.id and social_blocked(hunter)) then raise exception 'Room unavailable'; end if;
    update pvp_seats set ready=cmd='ai' or (payload->>'ready')='true',seen=t where hunter=me and room=r.id;
    if (select count(*) from pvp_seats where room=r.id and ready and seen>t-interval '15 seconds')=r.seats then
      if exists(select from hunter_blocks h join pvp_seats s on s.hunter=h.owner_id join pvp_seats o on o.hunter=h.blocked_id
        where s.room=r.id and o.room=r.id) then raise exception 'Room unavailable'; end if;
      perform 1 from progression_state where user_id in (select hunter from pvp_seats where room=r.id) order by user_id for update;
      if exists(select from pvp_seats s where s.room=r.id and not s.bot and pvp_rank(s.hunter) is distinct from r.tier)
        then raise exception 'PvP rank changed. Leave and find another match.'; end if;
      if (select count(*) from progression_state where coins>=r.fee and user_id in
        (select hunter from pvp_seats where room=r.id))<>(select count(*) from pvp_seats where room=r.id and not bot) then raise exception 'Someone has insufficient Gold. Leave or try again.'; end if;
      if r.rules in ('push','squat') and exists(select from movement_restrictions m join pvp_seats s on s.hunter=m.user_id
        where s.room=r.id and m.cleared_at is null and m.reported_at>t-interval '14 days'
        and ((r.rules='push' and area='upper-body') or (r.rules='squat' and area='lower-body')))
        then raise exception 'A movement restriction prevents this duel'; end if;
      for i in 1..r.seats loop
        st:=starter_ratings();
        if r.rules<>'equal' and exists(select from pvp_seats where room=r.id and seat=i and bot) then
          st:=pvp_ai_stats(r.tier);
          if r.mode='fitness' then
            -- Simulate a rank-appropriate target once. Do not inspect the
            -- hunter's frames or create camera evidence for AI opponents.
            update pvp_seats set played=true,reps=case when r.rules='squat'
              then 5+sysfit_rank_index(r.tier)*5+floor(random()*5)::int
              else 2+sysfit_rank_index(r.tier)*3+floor(random()*4)::int end
              where room=r.id and seat=i;
          end if;
        elsif r.rules='hunter' then
          st:=st||coalesce((select h.scores from hunter_assessments h join pvp_seats s on s.hunter=h.hunter
            where s.room=r.id and s.seat=i and h.finished is not null order by h.finished desc,h.id desc limit 1),'{}');
        elsif r.rules='equal' then
          st:='{"strength":50,"stamina":50,"speed":50,"agility":50,"endurance":50}';
        end if;
        update pvp_seats set maximum=90+(st->>'stamina')::int/2,hp=90+(st->>'stamina')::int/2,
          power=15+(st->>'strength')::int/10,resistance=(st->>'endurance')::int*.0015,
          speed=(st->>'speed')::int,agility=(st->>'agility')::int where room=r.id and seat=i;
        if r.rules='hunter' and not exists(select from pvp_seats where room=r.id and seat=i and bot) then
          select public.combat_gear(s.hunter) into st from pvp_seats s where s.room=r.id and s.seat=i;
          update pvp_seats set gear=st, hp=hp+(st->>'hp')::int,maximum=maximum+(st->>'hp')::int,
            power=power+(st->>'attack')::int,resistance=resistance+(st->>'guard')::numeric/100,
            agility=least(300,agility+(st->>'agility')::int),speed=least(300,speed+(st->>'speed')::int)
            where room=r.id and seat=i;
        end if;
      end loop;
      if r.fee>0 then
        for i in 1..r.seats loop
          perform set_config('sysfit.reason','PvP entry',true);
          update progression_state set coins=coins-r.fee where user_id=(select hunter from pvp_seats where room=r.id and seat=i);
        end loop;
      end if;
      update pvp_rooms set status='playing',paid=r.fee>0,starts=t+case when mode='fitness' then interval '0' else interval '5 seconds' end,
        expires=t+case when mode='fitness' then interval '145 seconds' else interval '8 minutes' end,
        target=30+floor(random()*41)::int,guard=30+floor(random()*41)::int where id=r.id returning * into r;
    end if;
  elsif cmd in ('attack','defend') and r.status='playing' and r.mode<>'fitness' then
    if payload->>'turn' is distinct from r.turn::text or payload->>'stage' is distinct from r.stage::text
      or a.out_at is not null or a.withdrawn then raise exception 'Exchange ended'; end if;
    select * into b from pvp_seats where room=r.id and seat<>a.seat and out_at is null
      and (seat-1)/(1<<r.stage)=(a.seat-1)/(1<<r.stage);
    if b.seat is null then raise exception 'Waiting for the next round'; end if;
    meter:=pvp_meter(a,b);
    elapsed:=extract(epoch from t-r.starts)*1000-case when cmd='defend' then 5000 else 0 end;
    if elapsed<0 or elapsed>=5000 or (cmd='attack' and a.attack is not null) or (cmd='defend' and a.defense is not null)
      then raise exception 'Timing window closed'; end if;
    sweep:=100-abs(100-mod(100*elapsed/(meter->>'span')::numeric,200));
    dist:=abs(sweep-case when cmd='attack' then r.target else r.guard end);
    grade:=case when dist<=(meter->>'gold')::numeric then 1 when dist<=(meter->>'blue')::numeric then .5 else 0 end;
    update pvp_seats set attack=case when cmd='attack' then grade else attack end,
      defense=case when cmd='defend' then grade else defense end,played=true,
      precision_sum=precision_sum+100-dist where room=r.id and hunter=me;
  elsif cmd in ('begin','checkpoint','submit','stop') then
    if r.status<>'playing' or r.mode<>'fitness' or a.withdrawn or a.reps is not null then raise exception 'Attempt closed'; end if;
    if cmd='begin' then
      if a.started is not null then raise exception 'Only one attempt per duel'; end if;
      if exists(select from movement_restrictions where user_id=me and cleared_at is null
        and reported_at>t-interval '14 days' and ((r.rules='push' and area='upper-body') or (r.rules='squat' and area='lower-body')))
        then raise exception 'Check active movement restrictions'; end if;
      update pvp_seats set started=t,nonce=gen_random_uuid(),played=true where room=r.id and hunter=me returning * into a;
      return jsonb_build_object('nonce',a.nonce);
    end if;
    if a.nonce is null or payload->>'nonce' is distinct from a.nonce::text then raise exception 'Attempt changed'; end if;
    if cmd='stop' then
      update pvp_seats set withdrawn=true where room=r.id and hunter=me;
    else
      frames:=payload->'frames'; elapsed:=extract(epoch from t-a.started)*1000;
      if jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between 120 and 780
        or (frames#>>'{0,0}')::int is distinct from 0 then raise exception 'Incomplete camera evidence'; end if;
      n:=jsonb_array_length(frames); last_ms:=(frames#>>'{-1,0}')::int;
      if last_ms is null or last_ms>60000 or n*250<last_ms or elapsed-last_ms not between 0 and 8000
        then raise exception 'Keep tracking for the entire duel'; end if;
      score:=arena_score(r.rules,frames);
      if cmd='checkpoint' then
        if a.checkpoint is not null or last_ms not between 30000 and 30900 then raise exception 'Missed live camera check'; end if;
        update pvp_seats set checkpoint=md5(frames::text),samples=n where room=r.id and hunter=me;
        return '{"ok":true}'::jsonb;
      end if;
      if elapsed<60000 or last_ms<59450 or a.checkpoint is null or a.checkpoint is distinct from
        (select md5(jsonb_agg(f order by j)::text) from jsonb_array_elements(frames) with ordinality e(f,j) where j<=a.samples)
        then raise exception 'Missing or changed live camera samples'; end if;
      perform check_relative_trace(frames);
      update pvp_seats set reps=score,signature=md5(frames::text),nonce=null where room=r.id and hunter=me;
    end if;
    r:=pvp_tick(r,t);
  elsif cmd not in ('view','ready') or cmd is null then raise exception 'Unknown action'; end if;
  update pvp_seats set seen=t where room=r.id and hunter=me returning * into a;
  select jsonb_agg(jsonb_build_object('seat',s.seat,'bot',s.bot,'name',case when s.bot then 'AI · '||r.tier||' #'||s.seat when s.hunter is null or social_blocked(s.hunter)
      then 'Hunter' else coalesce(p.name,'Hunter') end,'ready',s.ready,'hp',s.hp,'max',s.maximum,'counter',s.counter,
    'out',s.out_at,'withdrawn',s.withdrawn,'started',s.started,'done',s.reps is not null,
    'reps',case when s.hunter=me or r.status='finished' then s.reps end) order by s.seat)
    into roster from pvp_seats s left join profiles p on p.id=s.hunter where s.room=r.id;
  if r.status='playing' and r.mode<>'fitness' and a.out_at is null and not a.withdrawn then
    select * into b from pvp_seats where room=r.id and seat<>a.seat and out_at is null
      and (seat-1)/(1<<r.stage)=(a.seat-1)/(1<<r.stage);
    if b.seat is not null then meter:=pvp_meter(a,b); end if;
  end if;
  return jsonb_build_object('id',r.id,'code',case when not r.matchmaking then r.code end,
    'tier',r.tier,'aiAt',case when r.status='waiting' then ai_available end,
    'mode',r.mode,'rules',r.rules,'fee',r.fee,'seats',r.seats,'status',r.status,'me',a.seat,
    'balance',(select coins from progression_state where user_id=me),'credit',a.credit,'gear',case when r.status='waiting' and r.rules='hunter'
      then public.combat_gear(me) else a.gear end,
    'starts',r.starts,'now',clock_timestamp(),'expires',r.expires,'turn',r.turn,'stage',r.stage,
    'target',r.target,'guard',r.guard,'rival',b.seat,'meter',meter,
    'attacked',a.attack is not null,'defended',a.defense is not null,'feedback',a.feedback,
    'players',roster,'champion',r.champion,'results',r.results);
end $function$;

create or replace function public.rival_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); op text:=payload->>'action'; other uuid; old_game uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  tier text:=pvp_rank(me); pending rival_queue%rowtype; history jsonb; active boolean; is_ranked boolean;
begin
  if me is null or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  if op is null or op not in ('list','queue','leave','rematch') then raise exception 'Invalid rival request'; end if;
  -- Serialize joins across the private and ranked entry points, including simultaneous rematches.
  perform pg_advisory_xact_lock(39001);
  perform close_duels(me);
  delete from rival_queue where expires<=now();
  select exists(select from arena_duels where me in (host,guest) and not cancelled and ends_at>now()) into active;
  if op='leave' then
    delete from rival_queue where player=me;
  elsif op in ('queue','rematch') then
    if active then raise exception 'Finish your open duel first'; end if;
    if op='rematch' then
      select id,case when host=me then guest else host end into old_game,other from arena_duels
        where me in (host,guest) and guest is not null and id::text=payload->>'code'
          and not cancelled and ends_at<=now();
      if old_game is null or social_blocked(other) or pvp_rank(other) is distinct from tier then raise exception 'Rematch unavailable'; end if;
      if not exists(select from rival_queue where player=other and rematch=old_game) then other:=null; end if;
    else
      if exists(select from skill_equips where user_id=me and skill_id='stealth')
        then raise exception 'Disable Stealth to enter ranked matchmaking'; end if;
      select player into other from rival_queue q where player<>me and rematch is null and pvp_rank(player)=tier
        and not social_blocked(player) and not exists(select from skill_equips where user_id=player and skill_id='stealth')
        and not exists(select from arena_duels d where q.player in (d.host,d.guest) and not d.cancelled and d.ends_at>now())
        order by abs(rival_rating(player)-rival_rating(me)),expires,player limit 1;
    end if;
    if other is null then
      insert into rival_queue(player,rematch) values(me,old_game)
        on conflict(player) do update set rematch=excluded.rematch,expires=excluded.expires;
    else
      if exists(select from arena_duels where other in (host,guest) and not cancelled and ends_at>now())
        then raise exception 'Opponent busy'; end if;
      delete from rival_queue where player in (me,other);
      insert into arena_duels(host,guest,starts_at,ends_at,shared_resets,ranked)
        values(other,me,opens,opens+interval '7 days',true,op='queue');
    end if;
  end if;
  select * into pending from rival_queue where player=me;
  select ranked into is_ranked from arena_duels where me in (host,guest) and not cancelled
    and guest is not null and not social_blocked(case when host=me then guest else host end)
    order by ends_at desc limit 1;
  with recent as (
    select d.id,d.ends_at,d.ranked,case when host=me then guest else host end rival,
      case when host=me then host_score else guest_score end mine,
      case when host=me then guest_score else host_score end theirs,
      case when host=me then rating_delta else -rating_delta end delta
    from arena_duels d where me in (host,guest) and not cancelled and host_score is not null
      and not social_blocked(case when host=me then guest else host end)
  ), visible as (
    select r.id,p.name,r.ends_at,r.mine,r.theirs,r.delta,r.ranked,
      count(*) over(partition by rival) meetings,
      count(*) filter(where mine>theirs) over(partition by rival) wins,
      count(*) filter(where mine<theirs) over(partition by rival) losses,
      exists(select from rival_queue where player=rival and rematch=r.id) requested
    from recent r join profiles p on p.id=r.rival order by ends_at desc limit 20
  )
  select coalesce(jsonb_agg(to_jsonb(v) order by ends_at desc),'[]') into history from visible v;
  return jsonb_build_object('tier',tier,'rating',rival_rating(me),'ranked',coalesce(is_ranked,false),
    'expires',pending.expires,'rematch',pending.rematch,'history',history,'match',private_duel_v37('{"action":"list"}'));
end $$;

-- Apply the same eligibility rule to invitation codes and rematches. Existing
-- games keep their original scorecards until they finish.
create function public.check_duel_tier() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if new.guest is not null and new.host is not null and pvp_rank(new.host) is distinct from pvp_rank(new.guest)
    then raise exception 'Both hunters must have the same PvP rank.'; end if;
  return new;
end $$;
revoke execute on function public.check_duel_tier() from public,anon,authenticated;
create trigger duel_tier before insert or update of guest on public.arena_duels
  for each row execute function public.check_duel_tier();

-- Read reward eligibility alongside the journal, without starting an arcade
-- round or touching a battle. All reset windows follow the original UTC+8 rules.
alter function public.arena_journal() rename to arena_journal_91;
revoke execute on function public.arena_journal_91() from public,anon,authenticated;
create function public.arena_journal() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with clock as (select auth.uid() player,timezone('Asia/Manila',now())::date today)
  select arena_journal_91()||jsonb_build_object('goldLeft',jsonb_build_object(
    'recall',30-coalesce((select earned from recall_state where hunter=player and played_on=today),0),
    'gates',30*greatest(0,1+exists(select from training_days_69 where hunter=player and day=today)::int
      -coalesce((select spent from dungeon_state where hunter=player and stamp=today),0))
  )) from clock
$$;
revoke execute on function public.arena_journal(),public.pvp_room(jsonb),public.rival_hub(jsonb) from public,anon;
grant execute on function public.arena_journal(),public.pvp_room(jsonb),public.rival_hub(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
