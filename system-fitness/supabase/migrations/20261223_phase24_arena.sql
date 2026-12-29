begin;
revoke insert,delete on public.progression_state from public,anon,authenticated;
revoke insert,update,delete on public.premium_item_ownership from public,anon,authenticated;
-- Arena v1. Keep historical ranks, separate new promotions from ordinary workout receipts.
revoke execute on function public.purchase_equipment_item(text) from public,anon,authenticated;

-- Legacy ownership has no transaction ledger. Credit each non-starter item at the
-- actual historical RPC price once. Preserve the original inventory for audit.
create table public.gear_credits(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  coins integer not null, credited_at timestamptz not null default now()
);
alter table public.gear_credits enable row level security;
revoke all on public.gear_credits from public,authenticated,anon;
with refunds as (
  insert into public.gear_credits(user_id,coins)
    select user_id,sum(price) from public.equipment_ownership join (values
    ('resistance-bands',100),('dumbbells',180),('pull-up-bar',220),('bench',280),
    ('barbell',450),('cable-machine',900),('treadmill',850),('stationary-bike',780),
    ('kettlebell',320),('squat-rack',980),('leg-press',1000)
    ) prices(item,price) on equipment_item_id=item group by user_id
    on conflict do nothing returning user_id,coins
)
update public.progression_state p set coins=p.coins+r.coins from refunds r where p.user_id=r.user_id;

create or replace function public.complete_hunter_onboarding(payload jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
  stats jsonb := payload->'stats';
  badge jsonb := payload->'badge';
  average_stat numeric;
  completed timestamptz;
begin
  select onboarding_completed_at into completed from profiles where id = hunter for update;
  if not found then raise exception 'Hunter profile unavailable'; end if;
  if completed is not null then return; end if;
  average_stat := ((stats->>'strength')::int + (stats->>'speed')::int + (stats->>'stamina')::int) / 3.0;
  if average_stat is null or greatest((stats->>'strength')::int, (stats->>'speed')::int,
    (stats->>'stamina')::int) > 100 then raise exception 'Invalid calibration'; end if;
  update profiles set name = payload->>'name', age = (payload->>'age')::int,
    sex = payload->>'sex', height_cm = (payload->>'heightCm')::int, weight_kg = (payload->>'weightKg')::numeric,
    fitness_goal = payload->>'fitnessGoal', body_profile = payload->>'bodyProfile',
    onboarding_completed_at = now(), has_seen_s_rank_preview = true where id = hunter;
  -- Account creation already seeded the starter inventory and empty progression.
  update progression_state set strength = (stats->>'strength')::int, speed = (stats->>'speed')::int,
    stamina = (stats->>'stamina')::int, discipline = 0, last_calibration_date = now(),
    rank = 'E'
    where user_id = hunter;
  if not found then raise exception 'Missing progression'; end if;
  update trust_badge_state set tier = coalesce(badge->>'tier', 'none'),
    motion_sensors_enabled = coalesce((badge->>'motionSensorsEnabled')::boolean, false),
    gps_enabled = coalesce((badge->>'gpsEnabled')::boolean, false),
    smartwatch_connected = coalesce((badge->>'smartwatchConnected')::boolean, false),
    last_updated = now() where user_id = hunter;
  delete from movement_restrictions where user_id = hunter;
  insert into movement_restrictions(user_id, area, description, reported_at)
    select hunter, r->>'area', r->>'description', coalesce((r->>'reportedAt')::timestamptz, now())
    from jsonb_array_elements(payload->'restrictions') r;
end;
$$;

create or replace function public.save_mission_loadout(items text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  if not found then raise exception 'Missing hunter'; end if;
  if items is null or cardinality(items)>12 or array_position(items,null) is not null
    or not items <@ array['bodyweight','resistance-bands','dumbbells','pull-up-bar','bench','barbell',
      'cable-machine','treadmill','stationary-bike','kettlebell','squat-rack','leg-press']
    then raise exception 'Unknown equipment'; end if;
  delete from equipment_loadouts where user_id = hunter;
  insert into equipment_loadouts(user_id, equipment_item_id, sort_order)
    select hunter, item, min(idx)-1 from unnest(array_prepend('bodyweight', items))
      with ordinality selected(item, idx) group by item;
end;
$$;


create table public.training_preferences(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  weekdays int[] not null default array[1,2,4,5,6],
  outfit text[] not null default '{}',
  show_results boolean not null default false,
  check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7] and array_position(weekdays,null) is null)
);
alter table public.training_preferences enable row level security;
revoke all on public.training_preferences from public,authenticated,anon;
grant select on public.training_preferences to authenticated;
create policy preferences_self on public.training_preferences for select using (user_id=auth.uid());

create function public.save_training_preferences(payload jsonb) returns void
language plpgsql security definer set search_path = public,pg_temp as $$
begin
  insert into training_preferences(user_id) values(auth.uid()) on conflict do nothing;
  if payload ? 'days' then
    update training_preferences set weekdays=array(select distinct value::int from jsonb_array_elements_text(payload->'days') order by 1)
      where user_id=auth.uid();
  end if;
  if payload ? 'outfit' then
    if jsonb_array_length(payload->'outfit')>5 or exists(
      select from jsonb_array_elements_text(payload->'outfit') item where not exists(
        select from premium_item_ownership where user_id=auth.uid() and item_id=item
      )) then raise exception 'Cosmetic unavailable'; end if;
    update training_preferences set outfit=array(select value from jsonb_array_elements_text(payload->'outfit'))
      where user_id=auth.uid();
  end if;
  if payload ? 'publish' then
    update training_preferences set show_results=(payload->>'publish')::boolean where user_id=auth.uid();
  end if;
end $$;

-- A planned day off preserves the existing streak. It never earns an extra training day.
create function public.honor_rest_days() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  previous_day date := timezone('Asia/Manila',old.last_session_date)::date;
  current_day date := timezone('Asia/Manila',new.last_session_date)::date;
  schedule int[];
begin
  if new.streak_days=1 and old.streak_days>0 and current_day-previous_day between 2 and 7 then
    select weekdays into schedule from training_preferences where user_id=new.user_id;
    if not exists(select from generate_series(1,current_day-previous_day-1) i
      where extract(isodow from previous_day+i)::int=any(coalesce(schedule,array[1,2,4,5,6]))) then
      new.streak_days:=old.streak_days+1;
    end if;
  end if;
  return new;
end $$;
create trigger protect_planned_rest before update of last_session_date on public.progression_state
  for each row execute function public.honor_rest_days();

alter function public.finalize_session_run(jsonb) rename to finalize_training_v23;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;
create function public.finalize_session_run(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  result jsonb;
  workout text:=payload#>>'{session,workoutType}';
  mission text;
  week_key text:=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD');
  units numeric;
  goal int;
  reward text;
  bonus int;
  lvl int;
  points int;
  strength_bonus int;
  stamina_bonus int;
begin
  if payload#>>'{session,missionId}'='exam' or payload#>>'{session,examTarget}' is not null then
    raise exception 'Use a camera exam in the Arena';
  end if;
  -- One transaction and one idempotent receipt for both daily and weekly credit.
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  result:=finalize_training_v23(payload);
  if payload#>>'{session,missionId}' is distinct from 'daily-prescribed-session'
    or (result->>'awardedCoins')::int<>25 then return result; end if;
  if workout='cardio-endurance' then
    mission:='weekly-cardio-sessions'; goal:=2; bonus:=200;
  elsif workout in ('upper-body','lower-body','full-body') then
    mission:='weekly-strength-sessions'; goal:=3; bonus:=320;
  else return result; end if;
  reward:='mission-complete-'||mission||'-'||week_key;
  select coalesce(session_units,progress*goal) into units from mission_progress
    where user_id=hunter and mission_id=mission and weekly_key=week_key;
  if units>=goal then return result; end if;
  units:=least(goal,coalesce(units,0)+1);
  insert into mission_progress(user_id,mission_id,progress,session_units,weekly_key,completed_at,claimed_at)
    values(hunter,mission,round(units/goal,4),units,week_key,case when units>=goal then now() end,case when units>=goal then now() end)
    on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
      weekly_key=excluded.weekly_key,completed_at=excluded.completed_at,claimed_at=excluded.claimed_at;
  result:=result||jsonb_build_object('weeklyMission',mission,'weeklyUnits',units);
  if units>=goal then
    select level,xp+bonus,
      case when goal<>3 then 0 when sysfit_rank_index(rank)<6 then least(5,greatest(0,100-strength)) else 5 end,
      case when goal<>2 then 0 when sysfit_rank_index(rank)<6 then least(4,greatest(0,100-stamina)) else 4 end
      into lvl,points,strength_bonus,stamina_bonus from progression_state where user_id=hunter;
    while points>=sysfit_xp_for_level(lvl) loop
      points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
    end loop;
    update progression_state set xp=points,level=lvl,coins=coins+60,
      strength=strength+strength_bonus,stamina=stamina+stamina_bonus,
      stat_history=jsonb_set(stat_history,'{-1}',(stat_history->-1)||jsonb_build_object(
        'strength',strength+strength_bonus,'stamina',stamina+stamina_bonus)),
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',80+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,'awardedCoins',85,
      'statDeltas',(result->'statDeltas')||jsonb_build_object(
        'strength',(result#>>'{statDeltas,strength}')::int+strength_bonus,
        'stamina',(result#>>'{statDeltas,stamina}')::int+stamina_bonus));
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;

create table public.arena_runs(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check(mode in ('rank','daily','weekly')),
  target text not null,
  movements text[] not null,
  goals int[] not null,
  results int[] not null default '{}',
  started_at timestamptz not null default clock_timestamp(),
  ready_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  passed boolean,
  period date not null,
  version int not null default 1
);
create index arena_history on public.arena_runs(user_id,started_at desc);
create unique index arena_unique_award on public.arena_runs(user_id,mode,period) where passed and mode<>'rank';
alter table public.arena_runs enable row level security;
revoke all on public.arena_runs from public,anon,authenticated;
grant select on public.arena_runs to authenticated;
create policy arena_self on public.arena_runs for select using(user_id=auth.uid());

create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  player progression_state%rowtype;
  run arena_runs%rowtype;
  today date:=timezone('Asia/Manila',now())::date;
  movements_v text[]:=array['squat','push','plank'];
  goals_v int[];
  target_v text;
  idx int;
begin
  select * into player from progression_state where user_id=hunter for update;
  if not found or player.pending_calibration or not exists(select from profiles where id=hunter and onboarding_completed_at is not null)
    then raise exception 'Finish calibration first'; end if;
  if kind='rank' then
    select target,array[s,p,h] into target_v,goals_v from (values
      ('E','D',6,3,10),('D','C',10,6,20),('C','B',15,10,30),('B','A',20,15,40),
      ('A','S',25,20,50),('S','SS',30,25,60),('SS','SSS',35,30,75)
    ) limits(current_tier,target,s,p,h) where current_tier=player.rank;
    if not found then raise exception 'All trials cleared'; end if;
  elsif kind='daily' then
    idx:=1+(today-date '2020-01-01')%3;
    movements_v:=array[movements_v[idx]];
    goals_v:=array[(array[8,4,15])[idx]];
    target_v:='Daily';
  elsif kind='weekly' then
    goals_v:=array[12,8,25];
    target_v:='Weekly';
    today:=date_trunc('week',today::timestamp)::date;
  else raise exception 'Unknown trial'; end if;
  if kind<>'rank' and exists(select from arena_runs where user_id=hunter and mode=kind and period=today and passed)
    then raise exception 'Challenge already cleared. Try practice instead.'; end if;
  delete from arena_runs where user_id=hunter and finished_at is null;
  insert into arena_runs(user_id,mode,target,movements,goals,period)
    values(hunter,kind,target_v,movements_v,goals_v,today) returning * into run;
  return to_jsonb(run);
end $$;

-- Recompute the count using only time and joint angles, never a client-supplied score.
-- This catches inconsistent movement evidence. An untrusted camera client cannot prove identity.
create function public.arena_score(movement text, frames jsonb) returns int
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  f jsonb; ms int; knee int; elbow int; hip int; tilt int;
  last_ms int:=-1; up_at int; down_at int; held_from int; score int:=0;
  aligned boolean; extension boolean; flexion boolean;
begin
  if jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between 1 and 2401
    then raise exception 'Invalid evidence size'; end if;
  for f in select value from jsonb_array_elements(frames) loop
    if jsonb_array_length(f)<>5 or f @> '[null]'::jsonb then raise exception 'Missing sample'; end if;
    ms:=(f->>0)::int; knee:=(f->>1)::int; elbow:=(f->>2)::int; hip:=(f->>3)::int; tilt:=(f->>4)::int;
    if ms not between 0 and 240000 or (last_ms>=0 and ms-last_ms not between 80 and 900)
      or least(knee,elbow,hip,tilt)<0 or greatest(knee,elbow,hip)>180 or tilt>90
      then raise exception 'Tracking interrupted. Retry with your full body visible.'; end if;
    last_ms:=ms;
    aligned:=tilt<=30 and hip>=150 and knee>=150;
    if movement='plank' then
      if aligned and elbow between 60 and 120 then
        held_from:=coalesce(held_from,ms);
        score:=greatest(score,(ms-held_from)/1000);
      else held_from:=null; end if;
    else
      if movement='squat' then
        extension:=tilt>=60 and knee>=155 and hip>=150;
        flexion:=tilt>=35 and knee<=110 and hip<=130;
      elsif movement='push' then
        extension:=aligned and elbow>=150;
        flexion:=aligned and elbow<=105;
      else raise exception 'Invalid stage'; end if;
      if extension then
        if down_at is not null and ms-down_at>=200 and ms-up_at>=800 then
          score:=score+1; up_at:=ms; down_at:=null;
        end if;
        up_at:=coalesce(up_at,ms);
      elsif flexion and ms-up_at>=250 then down_at:=coalesce(down_at,ms);
      elsif (movement='push' and not aligned) or (movement='squat' and tilt<35) then
        up_at:=null; down_at:=null;
      end if;
    end if;
  end loop;
  return score;
end $$;

create function public.submit_arena_stage(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null then raise exception 'Attempt ended'; end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if not cleared or idx=cardinality(run.goals) then
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

-- Opt-in season scores. Never publish exercise logs, failed attempts, or joint measurements.
create function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,
      (array_agg(r.target order by r.finished_at desc) filter(where r.mode='rank'))[1] as rank,
      count(*) filter(where r.finished_at>=date_trunc('month',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as clears,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      p.id=auth.uid() as me
    from arena_runs r join profiles p on r.user_id=p.id
      join training_preferences t on t.user_id=p.id and t.show_results
    where r.passed group by p.id,p.name
    order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id'),'[]') from scores
$$;
revoke execute on function public.arena_score(text,jsonb),public.arena_board(),public.start_arena(text),
  public.submit_arena_stage(jsonb),public.finalize_session_run(jsonb),public.save_training_preferences(jsonb)
  from public,anon,authenticated;
grant execute on function public.arena_board(),public.start_arena(text),public.submit_arena_stage(jsonb),
  public.finalize_session_run(jsonb),public.save_training_preferences(jsonb) to authenticated;

-- Existing owners keep their cosmetics. New honor emotes require a recorded achievement.
alter function public.purchase_premium_store_item(text) rename to purchase_cosmetic_v23;
revoke execute on function public.purchase_cosmetic_v23(text) from public,anon,authenticated;
create function public.purchase_premium_store_item(requested_item text)
returns table(purchased_item_id text, remaining_coins integer)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  if requested_item in ('em-ranked','em-monarch') and not exists(
    select from premium_item_ownership where user_id=auth.uid() and item_id=requested_item
  ) then
    if requested_item='em-ranked' and not exists(select from arena_runs where user_id=auth.uid() and passed and mode='rank')
      then raise exception 'Clear a rank exam first'; end if;
    if requested_item='em-monarch' and (select count(*) from arena_runs where user_id=auth.uid() and passed)<10
      then raise exception 'Clear ten trials first'; end if;
  end if;
  return query select * from purchase_cosmetic_v23(requested_item);
end $$;
revoke execute on function public.purchase_premium_store_item(text) from public,anon;
grant execute on function public.purchase_premium_store_item(text) to authenticated;

commit;
