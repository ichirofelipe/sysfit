begin;

-- One shared reset window for public matchmaking and consent-based rematches.
alter table public.arena_duels add column ranked boolean not null default false,
  add column host_score int, add column guest_score int, add column rating_delta int;
create table public.rival_queue(
  player uuid primary key references public.profiles(id) on delete cascade,
  rematch uuid references public.arena_duels(id) on delete cascade,
  expires timestamptz not null default now()+interval '24 hours'
);
alter table public.rival_queue enable row level security;
revoke all on public.rival_queue from public,anon,authenticated;

create function public.rival_rating(player uuid) returns int language sql stable security definer
set search_path=public,pg_temp as $$
  select 1000+coalesce(sum(case when host=player then rating_delta else -rating_delta end),0)::int
  from arena_duels where ranked and not cancelled and player in (host,guest)
$$;

-- A closed match has exactly one settlement, including draws. No client-supplied points.
create function public.close_duels(player uuid) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare game arena_duels%rowtype; a int; b int;
begin
  for game in select * from arena_duels where player in (host,guest) and guest is not null
    and ends_at<=now() and not cancelled and host_score is null order by ends_at for update loop
    select count(*) filter(where user_id=game.host),count(*) filter(where user_id=game.guest) into a,b
    from arena_runs where user_id in (game.host,game.guest) and passed and mode in ('daily','weekly')
      and started_at>=game.starts_at and finished_at<game.ends_at
      and (not game.shared_resets or period between timezone('Asia/Manila',game.starts_at)::date
        and timezone('Asia/Manila',game.ends_at)::date-1);
    update arena_duels set host_score=a,guest_score=b,
      rating_delta=case when game.ranked then sign(a-b)::int*16 else 0 end where id=game.id;
  end loop;
end $$;
revoke execute on function public.rival_rating(uuid),public.close_duels(uuid) from public,anon,authenticated;

alter function public.arena_duel(jsonb) rename to private_duel_v37;
revoke execute on function public.private_duel_v37(jsonb) from public,anon,authenticated;
create function public.arena_duel(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if payload->>'action' in ('create','join') then
    perform pg_advisory_xact_lock(39001);
    if exists(select from rival_queue where player=auth.uid() and expires>now()) then
      raise exception 'Leave matchmaking before opening a private duel';
    end if;
  end if;
  return private_duel_v37(payload);
end $$;

create function public.rival_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); op text:=payload->>'action'; other uuid; old_game uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  pending rival_queue%rowtype; history jsonb; active boolean; is_ranked boolean;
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
      if old_game is null or social_blocked(other) then raise exception 'Rematch unavailable'; end if;
      if not exists(select from rival_queue where player=other and rematch=old_game) then other:=null; end if;
    else
      if exists(select from skill_equips where user_id=me and skill_id='stealth')
        then raise exception 'Disable Stealth to enter ranked matchmaking'; end if;
      select player into other from rival_queue q where player<>me and rematch is null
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
  return jsonb_build_object('rating',rival_rating(me),'ranked',coalesce(is_ranked,false),
    'expires',pending.expires,'rematch',pending.rematch,'history',history,'match',private_duel_v37('{"action":"list"}'));
end $$;
revoke execute on function public.rival_hub(jsonb),public.arena_duel(jsonb) from public,anon;
grant execute on function public.rival_hub(jsonb),public.arena_duel(jsonb) to authenticated;

create function public.clear_blocked_rematches() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  delete from rival_queue q using arena_duels d where q.rematch=d.id
    and (d.host,d.guest) in ((new.owner_id,new.blocked_id),(new.blocked_id,new.owner_id));
  return new;
end $$;
create trigger clear_blocked_rematches after insert on public.hunter_blocks for each row
  execute function public.clear_blocked_rematches();

-- After the existing phase and exam checks, before the restriction trigger.
create function public.encounter_rules() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  pattern int; order_v int[]; split_at int; attack text; amount int; back int;
begin
  if new.mode='rank' and new.target='Monarch' and not exists(
    select from arena_runs where user_id=new.user_id and mode='survival' and passed
      and cardinality(results)>=9
  ) then raise exception 'Bank nine Survival stages to qualify for Monarch';
  elsif new.mode='survival' then
    pattern:=daily_card(new.period)%3;
    -- Opening and overtime stay fixed. Later rounds remix the same work for all players.
    order_v:=case pattern when 0 then array[1,2,3,6,5,4,7,8,9]
      when 1 then array[1,2,3,5,6,4,9,7,8] else array[1,2,3,4,5,6,9,8,7] end;
    select array_agg(new.movements[i] order by n),array_agg(new.goals[i] order by n)
      into new.movements,new.goals from unnest(order_v) with ordinality t(i,n);
  elsif new.mode='raid' and new.boss_phase>0 then
    -- Warden splits squats. Sovereign splits the hold. Core moves the larger half to the finish.
    attack:=case when ((new.period-date '2020-01-06')/7)%2=0 then 'squat' else 'plank' end;
    split_at:=array_position(new.movements,attack);
    amount:=new.goals[split_at];
    back:=case when new.boss_phase=1 then amount/3 else amount-amount/3 end;
    new.movements:=array_remove(new.movements,attack);
    new.goals:=new.goals[1:split_at-1]||new.goals[split_at+1:3];
    new.movements:=array[attack]||new.movements||array[attack];
    new.goals:=array[amount-back]||new.goals||array[back];
  end if;
  return new;
end $$;
create trigger zy_encounter_rules before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.encounter_rules();

-- Keep fingerprints only. A replay with a different clock origin is still a replay.
create table public.relative_traces(
  fingerprint text primary key, hunter uuid not null references public.profiles(id) on delete cascade
);
alter table public.relative_traces enable row level security;
revoke all on public.relative_traces from public,anon,authenticated;
create function public.check_relative_trace(frames jsonb) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare signature text;
begin
  select md5(jsonb_agg(jsonb_build_array((f->>0)::int-(frames->0->>0)::int,
    (f->>1)::int,(f->>2)::int,(f->>3)::int,(f->>4)::int) order by n)::text)
    into signature from jsonb_array_elements(frames) with ordinality t(f,n);
  insert into relative_traces values(signature,auth.uid()) on conflict do nothing;
  if not found then raise exception 'Duplicate movement recording. Start a new camera check.'; end if;
end $$;
alter function public.submit_arena_stage(jsonb) rename to score_stage_v37;
alter function public.submit_benchmark(jsonb) rename to score_benchmark_v37;
revoke execute on function public.score_stage_v37(jsonb),public.score_benchmark_v37(jsonb),public.check_relative_trace(jsonb)
  from public,anon,authenticated;
create function public.submit_arena_stage(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare idx int:=(payload->>'stage')::int; prior int; result jsonb;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select cardinality(results) into prior from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid();
  result:=score_stage_v37(payload);
  if idx>prior and (result->'results'->>(idx-1))::int>=(result->'goals'->>(idx-1))::int then
    perform check_relative_trace(payload->'frames');
  end if;
  return result;
end $$;
create function public.submit_benchmark(payload jsonb) returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare fresh boolean; result int;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select finished_at is null into fresh from movement_checks where id=(payload->>'id')::uuid and user_id=auth.uid();
  result:=score_benchmark_v37(payload);
  if fresh then perform check_relative_trace(payload->'frames'); end if;
  return result;
end $$;
revoke execute on function public.submit_arena_stage(jsonb),public.submit_benchmark(jsonb) from public,anon;
grant execute on function public.submit_arena_stage(jsonb),public.submit_benchmark(jsonb) to authenticated;
commit;
