begin;

alter table public.arena_runs add column overtime boolean not null default false,
  add column theme int, add column boss_phase int;

-- Daily decks are identical across accounts, with no repeat on the boundary.
create function public.daily_card(day_key date) returns int language plpgsql immutable set search_path=public,pg_temp as $$
declare
  day_no int:=day_key-date '1970-01-01';
  seed bigint:=day_no/9+100000;
  previous_last int:=((seed-1)*48271%2147483647)%9;
  deck int[]:=array[0,1,2,3,4,5,6,7,8]; j int; tmp int;
begin
  for i in reverse 9..2 loop
    seed:=seed*48271%2147483647;
    j:=1+seed%i;
    tmp:=deck[i]; deck[i]:=deck[j]; deck[j]:=tmp;
  end loop;
  if deck[1]=previous_last then
    tmp:=deck[1]; deck[1]:=deck[2]; deck[2]:=tmp;
  end if;
  return deck[1+day_no%9];
end $$;

-- Run after the older order and elite opener triggers, before the restriction check.
create function public.issue_arena_format() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare needed_daily int; needed_weekly int; phase int;
begin
  if new.mode='rank' then
    select d,w into needed_daily,needed_weekly from (values
      ('D',0,0),('C',1,0),('B',2,0),('A',3,0),('S',4,1),('SS',0,2),('SSS',0,3),('Monarch',0,3)
    ) rules(tier,d,w) where tier=new.target;
    if not found then raise exception 'Unknown exam'; end if;
    if needed_daily>(select count(distinct period) from arena_runs where user_id=new.user_id and mode='daily' and passed)
      then raise exception 'Qualify with % daily clears on different days',needed_daily; end if;
    if needed_weekly>(select count(distinct period) from arena_runs where user_id=new.user_id and mode='weekly' and passed)
      then raise exception 'Qualify with % weekly trials in different weeks',needed_weekly; end if;
    if new.target='B' then new.movements:='{squat,push,plank,squat,push,plank}'; new.goals:='{7,5,15,8,5,15}'; end if;
    if new.target='A' then new.movements:='{plank,squat,push,plank}'; new.goals:='{20,20,15,20}'; end if;
    if new.target='S' then new.movements:='{push,plank,squat,push}'; new.goals:='{10,50,25,10}'; end if;
  elsif new.mode='daily' then
    new.theme:=daily_card(new.period);
    case new.theme
      when 0 then new.movements:='{squat,push}'; new.goals:='{6,3}';
      when 1 then new.movements:='{plank,squat}'; new.goals:='{12,6}';
      when 2 then new.movements:='{push,plank}'; new.goals:='{4,10}';
      when 3 then new.movements:='{squat,plank}'; new.goals:='{8,12}';
      when 4 then new.movements:='{plank,push}'; new.goals:='{15,3}';
      when 5 then new.movements:='{push,squat}'; new.goals:='{4,5}';
      when 6 then new.movements:='{squat,push,plank}'; new.goals:='{4,2,8}';
      when 7 then new.movements:='{plank,squat,push}'; new.goals:='{10,5,2}';
      when 8 then new.movements:='{push,plank,squat}'; new.goals:='{3,8,4}';
    end case;
  elsif new.mode='weekly' then
    new.theme:=((new.period-date '2020-01-06')/7)%3;
    case new.theme
      when 0 then new.movements:='{squat,push,plank}'; new.goals:='{16,6,20}';
      when 1 then new.movements:='{push,plank,squat}'; new.goals:='{10,20,10}';
      when 2 then new.movements:='{plank,squat,push}'; new.goals:='{35,10,6}';
    end case;
  elsif new.mode='raid' then
    select least(2,count(*)) into phase from arena_runs where raid_clan=new.raid_clan and mode='raid' and passed
      and period between date_trunc('week',new.period::timestamp)::date and new.period;
    new.boss_phase:=phase;
    if phase>0 then
      new.goals[phase+1]:=new.goals[phase+1]+phase*case when new.movements[phase+1]='plank' then 5 else 1 end;
      new.movements:=new.movements[phase+1:3]||new.movements[1:phase];
      new.goals:=new.goals[phase+1:3]||new.goals[1:phase];
    end if;
  end if;
  return new;
end $$;
create trigger zy_arena_format before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.issue_arena_format();

-- A third hit alone cannot win the encounter. Keep phase records scoped to the current clan.
create or replace function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  hits as (
    select user_id,period,boss_phase from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),'damage',count(*)*2,'hunters',count(distinct user_id),
    'mine',count(*) filter(where user_id=auth.uid())*2,
    'log',coalesce(jsonb_agg(jsonb_build_object('date',period,'phase',boss_phase) order by period desc)
       filter(where user_id=auth.uid()),'[]')) from hits
$$;

-- Stage nine permanently banks one clear. A miss, exit or replacement ends only the bonus stages.
create or replace function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  update arena_runs set overtime=false where user_id=auth.uid() and overtime;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where user_id=auth.uid() and finished_at is null;
  return start_arena_v31(kind);
end $$;
create or replace function public.interrupt_arena(run_id uuid) returns void language sql security definer
set search_path=public,pg_temp as $$
  update arena_runs set overtime=false where id=run_id and user_id=auth.uid() and overtime;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where id=run_id and user_id=auth.uid() and finished_at is null
$$;

create or replace function public.submit_stage_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text; bonus int;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null and not run.overtime then raise exception 'Attempt ended'; end if;
  if run.overtime and idx>cardinality(run.goals) then
    bonus:=(idx-10)/3+1;
    run.movements:=run.movements||array['squat','push','plank'];
    run.goals:=run.goals||array[least(35,12+2*bonus),least(30,6+bonus),least(75,25+5*bonus)];
  end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if run.overtime then
    run.overtime:=cleared;
  elsif not cleared or idx=cardinality(run.goals) then
    run.overtime:=run.mode='survival' and cleared;
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 when 'raid' then 10 when 'survival' then 20 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set goals=run.goals,movements=run.movements,overtime=run.overtime,
    results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

create or replace function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if idx<=cardinality(r.results) then return submit_stage_v27(payload); end if;
  if coalesce((payload#>>'{frames,0,0}')::int,901)>900 then raise exception 'Camera tracking started too late'; end if;
  result:=submit_stage_v27(payload);
  if (result->'results'->>(idx-1))::int>=(result->'goals'->>(idx-1))::int then
    insert into stage_traces(fingerprint,run_id) values(md5((payload->'frames')::text),r.id)
      on conflict do nothing;
    if not found then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  end if;
  return result;
end $$;

-- First clear fixes the division for that season. Sharing changes affect only the open month.
create table public.season_scores (
  season text not null, hunter uuid not null references public.profiles(id) on delete cascade,
  division text not null, clears int not null, entered boolean not null,
  primary key(season,hunter)
);
alter table public.season_scores enable row level security;
revoke all on public.season_scores from public,anon,authenticated;
create function public.arena_division(tier text) returns text language sql immutable set search_path=public,pg_temp as $$
  select case when tier in ('SS','SSS','Monarch') then 'Apex' when tier in ('A','S') then 'Elite' else 'Open' end
$$;
create function public.arena_visible(player uuid) returns boolean language sql stable set search_path=public,pg_temp as $$
  select exists(select from training_preferences where user_id=player and show_results)
    and not exists(select from skill_equips where user_id=player and skill_id='stealth')
$$;
-- Include existing scores this month. Do not reconstruct previous seasons using current consent.
insert into public.season_scores
select to_char(timezone('Asia/Manila',now()),'YYYY-MM'),r.user_id,arena_division(p.rank),count(*),arena_visible(r.user_id)
from arena_runs r join progression_state p on p.user_id=r.user_id
where r.passed and r.finished_at>=date_trunc('month',timezone('Asia/Manila',now())) at time zone 'Asia/Manila'
group by r.user_id,p.rank;

create function public.count_season_clear() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='UPDATE' and old.passed is true then return new; end if;
  insert into season_scores
    select to_char(timezone('Asia/Manila',new.finished_at),'YYYY-MM'),new.user_id,arena_division(rank),1,arena_visible(new.user_id)
    from progression_state where user_id=new.user_id
    on conflict(season,hunter) do update set clears=season_scores.clears+1;
  return new;
end $$;
create trigger count_season_clear after insert or update of passed on public.arena_runs for each row
  when (new.passed) execute function public.count_season_clear();

create function public.refresh_entry() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare player uuid:=case when tg_op='DELETE' then old.user_id else new.user_id end;
begin
  update season_scores set entered=arena_visible(player) where hunter=player
    and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM');
  return null;
end $$;
create trigger refresh_entry after insert or update of show_results or delete on public.training_preferences
  for each row execute function public.refresh_entry();
create trigger refresh_stealth after insert or update or delete on public.skill_equips
  for each row execute function public.refresh_entry();
create view public.season_places as
  select *,rank() over(partition by season,division order by clears desc) as place
  from public.season_scores where entered;
revoke all on public.season_places from public,anon,authenticated;

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,s.division,s.place,s.clears,p.id=auth.uid() as me,
      (select target from arena_runs where user_id=p.id and mode='rank' and passed order by finished_at desc limit 1) as rank,
      (select count(*) from arena_runs where user_id=p.id and passed and
        finished_at>=date_trunc('week',timezone('Asia/Manila',now())) at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold') limit 1) as sigil
    from season_places s join profiles p on p.id=s.hunter
    where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM') and s.place<=100
      and arena_visible(p.id) and not social_blocked(p.id)
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

-- Rank first, then apply display privacy so hiding a rival cannot improve placement.
create function public.podium_record() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with past as materialized (
    select * from season_places where season<to_char(timezone('Asia/Manila',now()),'YYYY-MM') and place<=3
  )
  select jsonb_build_object(
    'division',(select division from season_scores where hunter=auth.uid() and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),
    'podiums',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'place',place,'clears',clears)
      order by season desc) from past where hunter=auth.uid()),'[]'),
    'champions',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'name',p.name,'clears',clears)
      order by season desc,division,p.name) from past join profiles p on p.id=hunter
      where place=1 and arena_visible(hunter) and not social_blocked(hunter)),'[]')
  )
$$;
revoke execute on function public.podium_record(),public.arena_visible(uuid) from public,anon,authenticated;

create or replace function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,theme,boss_phase from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
$$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,theme,boss_phase,raid_clan
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), latest as (
    select distinct on (mode) * from history where not interrupted order by mode,finished_at desc,id desc
  ), stages as (
    select movements[i] movement,max(results[i]) best from history,generate_subscripts(results,1) i group by 1
  ), training as (
    select case b.exercise_name when 'Push-ups' then 'push' when 'Bodyweight squats' then 'squat' when 'Plank' then 'plank' end movement,
      max(s.created_at) last_at
    from session_runs s join session_blocks b on b.session_run_id=s.id
    where s.user_id=auth.uid() and b.phase='main' and b.done and s.blocks_done=s.total_blocks and s.blocks_done>0
      and b.exercise_name in ('Push-ups','Bodyweight squats','Plank')
      and (b.completed_reps>0 and b.exercise_name<>'Plank' or b.completed_seconds>0 and b.exercise_name='Plank')
    group by 1
  ), seasons as (
    select to_char(timezone('Asia/Manila',finished_at),'YYYY-MM') season,count(*) clears from history where passed group by 1
  ), raids as (
    select distinct raid_clan,date_trunc('week',period::timestamp)::date monday from history where mode='raid' and passed
  ), victories as (
    select r.monday from raids r join arena_runs a on a.raid_clan=r.raid_clan and a.period between r.monday and r.monday+6
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(*)>=3 and count(distinct a.user_id)>=2
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
    'seasonRecord',podium_record(),
    'daily',(select count(distinct period) from history where mode='daily' and passed),
    'dailyBest',coalesce((select max(i) from history,generate_subscripts(results,1) i
      where mode='daily' and theme=daily_card(timezone('Asia/Manila',now())::date) and results[i]>=goals[i]),0),
    'collectibles',coalesce((select jsonb_object_agg(theme,n) from (
      select theme,count(*) n from history where mode='weekly' and passed and theme is not null group by theme
    ) rewards),'{}'),
    'raidDamage',(select count(*)*2 from history where mode='raid' and passed),
    'latest',coalesce((select jsonb_agg(to_jsonb(l)-'raid_clan' order by finished_at desc,id desc) from latest l),'[]'),
    'promotions',coalesce((select jsonb_agg(target order by finished_at,id) from history where mode='rank' and passed),'[]'),
    'clears',(select count(*) from history where passed),
    'weekly',(select count(distinct period) from history where mode='weekly' and passed),
    'best',coalesce((select jsonb_object_agg(movement,best) from stages),'{}'),
    'practiced',coalesce((select jsonb_object_agg(movement,last_at) from training),'{}'),
    'season',to_char(timezone('Asia/Manila',now()),'YYYY-MM'),
    'seasonClears',coalesce((select clears from seasons where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),0),
    'medals',coalesce((select jsonb_agg(season order by season desc) from seasons where clears>=8),'[]'),
    'raidWins',(select count(*) from victories),
    'raid',raid_progress(),
    'survivalBest',coalesce((select max(i) from history,generate_subscripts(results,1) i where mode='survival' and results[i]>=goals[i]),0)
  )
$$;


-- Both participants see the same eight openings, with one mark per scored point.
create or replace function public.arena_duel(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid := auth.uid();
  action text := payload->>'action';
  match_row arena_duels%rowtype;
  rival uuid;
  opens timestamptz:=(timezone('Asia/Manila',now())::date+1)::timestamp at time zone 'Asia/Manila';
  mine int;
  theirs int;
  daily_done boolean;
  weekly_done boolean;
  weekly_at timestamptz;
  slots jsonb;
begin
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in to compete'; end if;
  select * into match_row from arena_duels
    where not cancelled and (host=hunter or guest=hunter)
      and (guest is null or not social_blocked(case when host=hunter then guest else host end)) and (guest is not null or ends_at>now())
    order by ends_at desc limit 1 for update;
  if action in ('join','create') then
    if match_row.ends_at>now() then raise exception 'You already have an open duel'; end if;
    if action='create' then
      insert into arena_duels(host) values(hunter) returning * into match_row;
    else
      update arena_duels set guest=hunter, shared_resets=true, starts_at=opens, ends_at=opens+interval '7 days'
        where id::text=lower(payload->>'code') and guest is null and host<>hunter and not social_blocked(host) and ends_at>now()
        returning * into match_row;
      if not found then raise exception 'Invite unavailable or expired'; end if;
    end if;
  elsif action='cancel' then
    delete from arena_duels where id::text=payload->>'code' and host=hunter and guest is null;
    if not found then raise exception 'Refresh to see the latest duel'; end if;
    return null;
  elsif action is distinct from 'list' then raise exception 'Unknown duel action';
  end if;
  if match_row.id is null then return null; end if;
  if match_row.guest is null then
    return jsonb_build_object('code',match_row.id,'state','waiting','until',match_row.ends_at);
  end if;
  rival := case when match_row.host=hunter then match_row.guest else match_row.host end;
  weekly_at:=date_trunc('week',timezone('Asia/Manila',match_row.starts_at)+interval '6 days') at time zone 'Asia/Manila';
  with eligible as (
    select user_id,mode,period,
      case when mode='weekly' then 8 else 1+(period-timezone('Asia/Manila',match_row.starts_at)::date) end slot
    from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and (not match_row.shared_resets or period between timezone('Asia/Manila',match_row.starts_at)::date
        and timezone('Asia/Manila',match_row.ends_at)::date-1)
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at
  )
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival),
    count(*) filter(where user_id=hunter and mode='daily' and period=timezone('Asia/Manila',now())::date)>0,
    count(*) filter(where user_id=hunter and mode='weekly')>0,
    (select jsonb_agg(jsonb_build_object(
        'mine',exists(select from eligible where slot=i and user_id=hunter),
        'theirs',exists(select from eligible where slot=i and user_id=rival),
        'date',case when i=8 then timezone('Asia/Manila',weekly_at)::date
          else timezone('Asia/Manila',match_row.starts_at)::date+i-1 end
      ) order by i) from generate_series(1,8) i)
    into mine,theirs,daily_done,weekly_done,slots from eligible;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'slots',slots,'nextReset',opens,'weeklyOpen',weekly_at<=now(),'weeklyAt',weekly_at,'weeklyDone',weekly_done,'dailyDone',daily_done,
    'startsAt',match_row.starts_at,'sharedResets',match_row.shared_resets,
    'state',case when match_row.starts_at>now() then 'scheduled' when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;

commit;
