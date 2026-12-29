begin;

-- A partial session can still earn training XP. Only completions extend a streak.
create function public.require_streak_completion() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.total_sessions_completed=old.total_sessions_completed then
    new.last_session_date:=old.last_session_date;
    new.streak_days:=old.streak_days;
    new.just_right_streak:=old.just_right_streak;
  end if;
  return new;
end $$;
create trigger check_streak_completion before update of total_sessions_completed on public.progression_state
  for each row execute function public.require_streak_completion();

-- Keep closed results under the original rules. New matches share the same
-- seven resets and one weekly opening, even if one hunter already played today.
alter table public.arena_duels add column cancelled boolean not null default false,
  add column shared_resets boolean not null default false;
update public.arena_duels d set cancelled=true where ends_at>now() and exists (
  select from public.hunter_blocks b where (b.owner_id,b.blocked_id) in ((d.host,d.guest),(d.guest,d.host))
);
create function public.stop_blocked_duel() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  update arena_duels set cancelled=true where ends_at>now()
    and (host,guest) in ((new.owner_id,new.blocked_id),(new.blocked_id,new.owner_id));
  return new;
end $$;
create trigger stop_blocked_duel after insert on public.hunter_blocks
  for each row execute function public.stop_blocked_duel();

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
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival),
    count(*) filter(where user_id=hunter and mode='daily' and period=timezone('Asia/Manila',now())::date)>0,
    count(*) filter(where user_id=hunter and mode='weekly')>0
    into mine,theirs,daily_done,weekly_done from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and (not match_row.shared_resets or period between timezone('Asia/Manila',match_row.starts_at)::date
        and timezone('Asia/Manila',match_row.ends_at)::date-1)
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'nextReset',opens,'weeklyOpen',weekly_at<=now(),'weeklyAt',weekly_at,'weeklyDone',weekly_done,'dailyDone',daily_done,
    'startsAt',match_row.starts_at,'sharedResets',match_row.shared_resets,
    'state',case when match_row.starts_at>now() then 'scheduled' when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;

create or replace function public.arena_board() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with scores as (
    select p.id,p.name,
      (array_agg(r.target order by r.finished_at desc) filter(where r.mode='rank'))[1] as rank,
      count(*) filter(where r.finished_at>=date_trunc('month',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as clears,
      count(*) filter(where r.finished_at>=date_trunc('week',now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') as weekly,
      (select c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as clan,
      (select c.emblem from clan_members m join clans c on c.id=m.clan_id where m.user_id=p.id limit 1) as emblem,
      (select icon from hunter_styles hs,unnest(hs.outfit) icon where hs.id=p.id and icon in ('sigil-void','sigil-gold') limit 1) as sigil,
      p.id=auth.uid() as me
    from arena_runs r join profiles p on r.user_id=p.id
      join training_preferences t on t.user_id=p.id and t.show_results
    where r.passed and not social_blocked(p.id) and not exists(select from skill_equips where user_id=p.id and skill_id='stealth')
    group by p.id,p.name order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;

-- Keep completed stages when the player leaves or starts a replacement run.
alter table public.arena_runs add column interrupted boolean not null default false;
alter function public.start_arena(text) rename to start_arena_v31;
revoke execute on function public.start_arena_v31(text) from public,anon,authenticated;
create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where user_id=auth.uid() and finished_at is null;
  return start_arena_v31(kind);
end $$;
create function public.interrupt_arena(run_id uuid) returns void language sql security definer
set search_path=public,pg_temp as $$
  update arena_runs set finished_at=clock_timestamp(),passed=false,interrupted=true
    where id=run_id and user_id=auth.uid() and finished_at is null
$$;
revoke execute on function public.start_arena(text), public.interrupt_arena(uuid) from public,anon;
grant execute on function public.start_arena(text), public.interrupt_arena(uuid) to authenticated;

create or replace function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
$$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,interrupted,finished_at,raid_clan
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
    'survivalBest',coalesce((select max(cardinality(results)-case when passed or interrupted then 0 else 1 end) from history where mode='survival'),0)
  )
$$;

-- Canonical blocks from the prescription builder. Each variant references
-- its warm-up, main exercise pool and cool-down by zero-based index.
-- Entry = [movement, phase, base target, rest seconds, base sets at builder tier].
create table public.training_catalog (
  workout text primary key, exercises jsonb not null, variants jsonb not null
);
create table public.training_moves (
  movement text primary key, limits text[] not null, alternatives jsonb not null
);
revoke all on public.training_catalog,public.training_moves from public,anon,authenticated;
alter table public.training_catalog enable row level security;
alter table public.training_moves enable row level security;
insert into public.training_catalog values
('upper-body','[
  ["Dynamic upper-body warm-up","warm-up","60s",0,1],
  ["Push-ups","main","12",60,3],
  ["Superman holds","main","30s",45,3],
  ["Pike push-ups","main","10",60,3],
  ["Prone Y raises","main","10",60,3],
  ["Close-grip push-ups","main","12",45,3],
  ["Shoulder taps","main","10",45,3],
  ["Upper-body cool-down stretch","cool-down","75s",0,1],
  ["Diamond push-ups","main","8",50,3],
  ["Shoulder taps","main","20",45,3],
  ["Shoulder taps","main","12",45,3],
  ["Band pull-apart","main","15",45,3],
  ["Resistance band rows","main","10",60,3],
  ["Band bicep curls","main","10",45,3],
  ["Resistance band rows","main","12",45,3],
  ["Band bicep curls","main","12",45,3],
  ["Floor press","main","10",60,3],
  ["Overhead press","main","8",60,3],
  ["Dumbbell rows","main","10",60,3],
  ["Hammer curls","main","10",45,3],
  ["Floor press","main","10",50,3],
  ["Arnold press","main","10",45,3],
  ["Hammer curls","main","12",45,3],
  ["Arnold press","main","10",60,3],
  ["Pull-ups","main","8",60,3],
  ["Chin-up negatives","main","10",45,3],
  ["Chin-up negatives","main","12",45,3],
  ["Tricep dips","main","12",45,3],
  ["Dumbbell bench press","main","10",60,3],
  ["Push-ups","main","10",60,3],
  ["Barbell overhead press","main","8",60,3],
  ["Barbell rows","main","10",60,3],
  ["Barbell overhead press","main","10",60,3],
  ["Barbell bench press","main","10",60,3],
  ["Cable chest press","main","10",60,3],
  ["Cable face pulls","main","15",45,3],
  ["Cable shoulder press","main","8",60,3],
  ["Seated cable rows","main","10",60,3],
  ["Cable curls","main","10",45,3],
  ["Cable fly","main","10",50,3],
  ["Lat pulldown","main","12",45,3],
  ["Cable lateral raise","main","10",45,3],
  ["Cable curls","main","12",45,3],
  ["Cable tricep pressdown","main","10",50,3],
  ["Cable shoulder press","main","10",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,1,5,8,3,4,6,7],[0,4,2,6,3,1,5,7],[0,3,9,2,1,4,5,7],[0,10,5,8,3,4,1,7],[0,1,11,3,12,5,13,7],[0,1,5,8,3,12,13,7],[0,12,14,13,3,1,5,7],[0,3,9,11,1,12,5,7],[0,15,5,8,3,12,1,7],[0,16,2,17,18,5,19,7],[0,16,5,20,17,18,19,7],[0,18,2,19,17,16,5,7],[0,17,21,2,16,18,5,7],[0,22,5,20,23,18,16,7],[0,16,11,17,18,5,13,7],[0,16,5,20,17,18,13,7],[0,18,14,13,17,16,5,7],[0,17,21,11,16,18,5,7],[0,15,5,20,23,18,16,7],[0,1,2,3,24,5,25,7],[0,1,5,8,3,24,25,7],[0,25,24,2,3,1,5,7],[0,3,9,2,1,24,5,7],[0,26,5,8,3,24,1,7],[0,1,11,3,24,5,13,7],[0,1,5,8,3,24,13,7],[0,14,24,13,3,1,5,7],[0,3,9,11,1,24,5,7],[0,15,5,8,3,24,1,7],[0,1,2,3,4,27,6,7],[0,1,27,8,3,4,6,7],[0,4,2,6,3,1,27,7],[0,3,9,2,1,4,27,7],[0,10,27,8,3,4,1,7],[0,1,11,3,12,27,13,7],[0,1,27,8,3,12,13,7],[0,12,14,13,3,1,27,7],[0,3,9,11,1,12,27,7],[0,15,27,8,3,12,1,7],[0,28,2,17,18,27,19,7],[0,28,27,20,17,18,19,7],[0,18,2,19,17,28,27,7],[0,17,21,2,28,18,27,7],[0,22,27,20,23,18,28,7],[0,28,11,17,18,27,13,7],[0,28,27,20,17,18,13,7],[0,18,14,13,17,28,27,7],[0,17,21,11,28,18,27,7],[0,15,27,20,23,18,28,7],[0,1,2,3,24,27,25,7],[0,1,27,8,3,24,25,7],[0,25,24,2,3,1,27,7],[0,3,9,2,1,24,27,7],[0,26,27,8,3,24,1,7],[0,1,11,3,24,27,13,7],[0,1,27,8,3,24,13,7],[0,14,24,13,3,1,27,7],[0,3,9,11,1,24,27,7],[0,15,27,8,3,24,1,7],[0,29,2,30,31,5,6,7],[0,1,5,8,30,31,6,7],[0,31,2,6,30,1,5,7],[0,30,9,2,1,31,5,7],[0,10,5,8,32,31,1,7],[0,29,11,30,31,5,13,7],[0,1,5,8,30,31,13,7],[0,31,14,13,30,1,5,7],[0,30,9,11,1,31,5,7],[0,15,5,8,32,31,1,7],[0,16,2,30,31,5,19,7],[0,16,5,20,30,31,19,7],[0,31,2,19,30,16,5,7],[0,30,21,2,16,31,5,7],[0,22,5,20,23,31,16,7],[0,16,11,30,31,5,13,7],[0,16,5,20,30,31,13,7],[0,31,14,13,30,16,5,7],[0,30,21,11,16,31,5,7],[0,15,5,20,23,31,16,7],[0,29,2,30,31,5,25,7],[0,1,5,8,30,31,25,7],[0,31,2,25,30,1,5,7],[0,26,5,8,32,31,1,7],[0,33,2,30,31,27,6,7],[0,33,27,8,30,31,6,7],[0,31,2,6,30,33,27,7],[0,30,9,2,33,31,27,7],[0,10,27,8,32,31,33,7],[0,33,11,30,31,27,13,7],[0,33,27,8,30,31,13,7],[0,31,14,13,30,33,27,7],[0,30,9,11,33,31,27,7],[0,15,27,8,32,31,33,7],[0,33,2,30,31,27,19,7],[0,33,27,20,30,31,19,7],[0,31,2,19,30,33,27,7],[0,30,21,2,33,31,27,7],[0,22,27,20,23,31,33,7],[0,33,27,20,30,31,13,7],[0,30,21,11,33,31,27,7],[0,15,27,20,23,31,33,7],[0,33,2,30,31,27,25,7],[0,33,27,8,30,31,25,7],[0,31,2,25,30,33,27,7],[0,26,27,8,32,31,33,7],[0,34,35,36,37,5,38,7],[0,34,5,39,36,37,38,7],[0,37,40,38,36,34,5,7],[0,36,41,35,34,37,5,7],[0,42,5,43,44,37,34,7],[0,34,11,36,37,5,38,7],[0,37,14,38,36,34,5,7],[0,36,41,11,34,37,5,7],[0,16,35,17,37,5,38,7],[0,16,5,20,17,37,38,7],[0,37,40,38,17,16,5,7],[0,17,21,35,16,37,5,7],[0,42,5,20,23,37,16,7],[0,16,11,17,37,5,38,7],[0,37,14,38,17,16,5,7],[0,17,21,11,16,37,5,7],[0,34,35,36,37,27,38,7],[0,34,27,39,36,37,38,7],[0,37,40,38,36,34,27,7],[0,36,41,35,34,37,27,7],[0,42,27,43,44,37,34,7],[0,34,11,36,37,27,38,7],[0,37,14,38,36,34,27,7],[0,36,41,11,34,37,27,7],[0,28,35,17,37,27,38,7],[0,28,27,20,17,37,38,7],[0,37,40,38,17,28,27,7],[0,17,21,35,28,37,27,7],[0,42,27,20,23,37,28,7],[0,28,11,17,37,27,38,7],[0,37,14,38,17,28,27,7],[0,17,21,11,28,37,27,7],[0,34,35,30,37,5,38,7],[0,34,5,39,30,37,38,7],[0,37,40,38,30,34,5,7],[0,30,41,35,34,37,5,7],[0,42,5,43,32,37,34,7],[0,34,11,30,37,5,38,7],[0,37,14,38,30,34,5,7],[0,30,41,11,34,37,5,7],[0,16,35,30,37,5,38,7],[0,16,5,20,30,37,38,7],[0,37,40,38,30,16,5,7],[0,30,21,35,16,37,5,7],[0,16,11,30,37,5,38,7],[0,37,14,38,30,16,5,7],[0,30,21,11,16,37,5,7],[0,33,35,30,37,27,38,7],[0,33,27,39,30,37,38,7],[0,37,40,38,30,33,27,7],[0,30,41,35,33,37,27,7],[0,42,27,43,32,37,33,7],[0,33,11,30,37,27,38,7],[0,37,14,38,30,33,27,7],[0,30,41,11,33,37,27,7],[0,33,27,20,30,37,38,7],[0,30,21,35,33,37,27,7],[0,42,27,20,23,37,33,7],[0,30,21,11,33,37,27,7]]'),
('lower-body','[
  ["Leg swings","warm-up","30s",0,1],
  ["Bodyweight squats","main","15",60,3],
  ["Single-leg deadlifts","main","12",60,3],
  ["Reverse lunges","main","12",60,3],
  ["Glute bridges","main","15",45,3],
  ["Calf raises","main","20",30,3],
  ["Wall sit","main","30s",45,3],
  ["Standing quad stretch","cool-down","45s",0,1],
  ["Reverse lunges","main","12",45,3],
  ["Hip hinge reach","main","10",50,3],
  ["Bodyweight squats","main","15",45,3],
  ["Donkey kicks","main","14",30,3],
  ["Single-leg calf raises","main","12",30,3],
  ["Goblet squats","main","15",60,3],
  ["Romanian deadlifts","main","12",60,3],
  ["Step-ups","main","12",45,3],
  ["Good mornings","main","12",50,3],
  ["Hip thrusts","main","12",45,3],
  ["Kettlebell goblet squats","main","15",60,3],
  ["Kettlebell deadlifts","main","12",60,3],
  ["Back squats","main","15",60,3],
  ["Leg press","main","15",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,1,8,3,6,4,5,7],[0,2,4,3,9,5,6,7],[0,4,3,10,11,5,6,7],[0,5,12,8,1,4,6,7],[0,13,14,3,4,5,6,7],[0,13,8,3,6,4,5,7],[0,14,4,3,9,5,6,7],[0,5,12,8,13,4,6,7],[0,1,15,3,6,4,5,7],[0,5,12,15,1,4,6,7],[0,13,15,3,6,4,5,7],[0,5,12,15,13,4,6,7],[0,1,14,3,4,5,6,7],[0,14,4,3,16,5,6,7],[0,17,3,10,11,5,6,7],[0,18,19,3,4,5,6,7],[0,18,8,3,6,4,5,7],[0,19,4,3,9,5,6,7],[0,5,12,8,18,4,6,7],[0,18,15,3,6,4,5,7],[0,5,12,15,18,4,6,7],[0,18,14,3,4,5,6,7],[0,20,14,3,4,5,6,7],[0,20,8,3,6,4,5,7],[0,5,12,8,20,4,6,7],[0,20,15,3,6,4,5,7],[0,5,12,15,20,4,6,7],[0,21,2,3,4,5,6,7],[0,8,21,3,6,4,5,7],[0,5,12,8,21,4,6,7],[0,15,21,3,6,4,5,7],[0,5,12,15,21,4,6,7],[0,21,14,3,4,5,6,7]]'),
('full-body','[
  ["World''s greatest stretch","warm-up","5",0,1],
  ["Burpees","main","8",60,3],
  ["Push-ups","main","12",45,3],
  ["Bodyweight squats","main","15",45,3],
  ["Plank","main","30s",30,3],
  ["Superman holds","main","30s",60,3],
  ["Mountain climbers","main","30s",30,3],
  ["Deep breathing","cool-down","2 min",0,1],
  ["Bodyweight squats","main","15",60,3],
  ["Prone Y raises","main","10",60,3],
  ["Reverse lunges","main","12",60,3],
  ["Burpees","main","8",45,3],
  ["Mountain climbers","main","30s",20,3],
  ["Jumping jacks","main","45s",20,3],
  ["Push-ups","main","12",30,3],
  ["Bodyweight squats","main","18",30,3],
  ["Plank","main","30s",20,3],
  ["Jump squats","main","10",60,3],
  ["High knees","main","30s",30,3],
  ["Reverse lunges","main","10",45,3],
  ["Push-ups","main","10",45,3],
  ["Dumbbell thrusters","main","10",60,3],
  ["Dumbbell rows","main","10",60,3],
  ["Romanian deadlifts","main","12",60,3],
  ["Dumbbell thrusters","main","10",45,3],
  ["Dumbbell thrusters","main","8",60,3],
  ["Push press","main","8",60,3],
  ["Barbell thrusters","main","10",60,3],
  ["Barbell thrusters","main","10",45,3],
  ["Barbell thrusters","main","8",60,3],
  ["Cable rows","main","10",60,3],
  ["Kettlebell swings","main","14",60,3],
  ["Kettlebell swings","main","10",60,3],
  ["Kettlebell swings","main","16",45,3],
  ["Kettlebell swings","main","8",60,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,8,2,9,10,4,6,7],[0,11,12,13,14,15,16,7],[0,17,1,18,19,20,4,7],[0,21,2,3,4,22,6,7],[0,21,2,22,23,4,6,7],[0,24,12,13,14,15,16,7],[0,25,26,18,19,20,4,7],[0,27,2,3,4,5,6,7],[0,27,2,9,23,4,6,7],[0,28,12,13,14,15,16,7],[0,29,26,18,19,20,4,7],[0,27,2,3,4,22,6,7],[0,27,2,22,23,4,6,7],[0,1,2,3,4,30,6,7],[0,8,2,30,10,4,6,7],[0,21,2,3,4,30,6,7],[0,21,2,30,23,4,6,7],[0,27,2,3,4,30,6,7],[0,27,2,30,23,4,6,7],[0,31,2,3,4,5,6,7],[0,32,2,9,23,4,6,7],[0,33,12,13,14,15,16,7],[0,34,1,18,19,20,4,7],[0,31,2,3,4,30,6,7],[0,32,2,30,23,4,6,7]]'),
('core-stability','[
  ["Cat-cow stretch","warm-up","30s",0,1],
  ["Plank","main","30s",30,3],
  ["Dead bugs","main","12",30,3],
  ["Bird dogs","main","10",30,3],
  ["Bicycle crunches","main","20",30,3],
  ["Side plank","main","20s",30,3],
  ["Bodyweight brace hold","main","20s",30,3],
  ["Child''s pose breathing","cool-down","45s",0,1],
  ["Single-arm carry march","main","30s",30,3],
  ["Hollow hold","main","20s",30,3],
  ["Single-leg deadlift reach","main","10",30,3],
  ["Pallof press iso","main","20s",30,3],
  ["Cable Pallof press","main","20s",30,3]
]',
 '[[0,1,2,3,4,5,6,7],[0,6,3,8,5,2,1,7],[0,1,9,2,6,5,3,7],[0,3,2,5,10,6,1,7],[0,1,2,3,4,5,11,7],[0,11,3,8,5,2,1,7],[0,1,9,2,11,5,3,7],[0,3,2,5,10,11,1,7],[0,1,2,3,4,5,12,7],[0,12,3,8,5,2,1,7],[0,1,9,2,12,5,3,7],[0,3,2,5,10,12,1,7]]'),
('cardio-endurance','[
  ["Warm-up walk","warm-up","3 min",0,1],
  ["Run intervals","main","60s run / 60s walk",0,3],
  ["High knees","main","30s",30,3],
  ["Jumping jacks","main","45s",30,3],
  ["Bodyweight squats","main","15",30,3],
  ["Cool-down walk","cool-down","3 min",0,1],
  ["Steady jog","main","4 min",0,3],
  ["Marching reset","main","45s",15,3],
  ["Reverse lunges","main","12",30,3],
  ["Brisk walk","main","3 min",0,3],
  ["Run intervals","main","30s sprint / 60s walk",0,3],
  ["High knees","main","30s",20,3],
  ["Burpees","main","8",30,3],
  ["Jumping jacks","main","45s",20,3],
  ["EMOM push pace","main","60s",0,3],
  ["Bodyweight squats","main","15",20,3],
  ["Mountain climbers","main","30s",20,3],
  ["Step-ups","main","12",30,3],
  ["Treadmill intervals","main","60s run / 60s walk",0,3],
  ["Treadmill steady run","main","4 min",0,3],
  ["Treadmill intervals","main","30s sprint / 60s walk",0,3],
  ["Bike intervals","main","60s hard / 60s easy",0,3],
  ["Stationary bike ride","main","4 min",0,3],
  ["Bike intervals","main","30s sprint / 60s easy",0,3]
]',
 '[[0,1,2,3,4,5],[0,6,7,8,9,5],[0,10,11,12,13,5],[0,14,15,11,16,5],[0,6,7,17,9,5],[0,18,2,3,4,5],[0,19,7,8,9,5],[0,20,11,12,13,5],[0,19,7,17,9,5],[0,21,2,3,4,5],[0,22,7,8,9,5],[0,23,11,12,13,5],[0,22,7,17,9,5]]'),
('mobility-recovery','[
  ["Gentle mobility warm-up","warm-up","45s",0,1],
  ["World''s greatest stretch","main","8",0,1],
  ["Hip 90/90 stretch","main","45s",0,1],
  ["Thoracic rotation","main","10",0,1],
  ["Foam roll (or self-massage)","main","60s",0,1],
  ["Deep breathing","main","2 min",0,1],
  ["Deep breathing reset","cool-down","90s",0,1],
  ["Hamstring floss","main","45s",0,1],
  ["Ankle rocks","main","12",0,1],
  ["Figure-four stretch","main","45s",0,1],
  ["Chest opener stretch","main","45s",0,1],
  ["Shoulder CARs","main","8",0,1],
  ["Wall slides","main","12",0,1],
  ["Cat-cow stretch","main","60s",0,1],
  ["Child''s pose breathing","main","60s",0,1],
  ["Box breathing","main","2 min",0,1],
  ["Thoracic rotation","main","8",0,1]
]',
 '[[0,1,2,3,4,5,6],[0,2,7,8,9,5,6],[0,3,10,11,12,13,5,6],[0,14,15,16,2,5,6]]');

-- Return protocol has fixed targets independent of adaptation.
insert into public.training_catalog values ('return', '[
  ["Cat-cow stretch","warm-up","60s",0,1],
  ["World''s greatest stretch","main","6",0,1],
  ["Bodyweight squats","main","10",45,2],
  ["Wall push-ups","main","12",45,2],
  ["Hip 90/90 stretch","main","45s",0,1],
  ["Deep breathing","cool-down","2 min",0,1]
]', '[[0,1,2,3,4,5]]');

-- Reviewed alternatives and restriction tags shared by all variants.
insert into public.training_moves values
  ('Dynamic upper-body warm-up','{}','[]'),
  ('Push-ups','{upper-body}','[["Knee push-ups",8],["Incline push-ups",8,"bench"]]'),
  ('Superman holds','{upper-body,core-back}','[]'),
  ('Pike push-ups','{upper-body}','[["Push-ups",8],["Incline push-ups",8,"bench"]]'),
  ('Prone Y raises','{}','[]'),
  ('Close-grip push-ups','{upper-body}','[]'),
  ('Shoulder taps','{upper-body}','[]'),
  ('Upper-body cool-down stretch','{}','[]'),
  ('Diamond push-ups','{upper-body}','[]'),
  ('Band pull-apart','{upper-body}','[]'),
  ('Resistance band rows','{upper-body}','[]'),
  ('Band bicep curls','{upper-body}','[]'),
  ('Floor press','{upper-body}','[]'),
  ('Overhead press','{upper-body}','[["Pike push-ups",6],["Arnold press (lighter)",8,"dumbbells"]]'),
  ('Dumbbell rows','{upper-body}','[["Superman holds","20s"],["Resistance band rows",10,"resistance-bands"]]'),
  ('Hammer curls','{upper-body}','[]'),
  ('Arnold press','{upper-body}','[]'),
  ('Pull-ups','{upper-body}','[]'),
  ('Chin-up negatives','{upper-body}','[["Band-assisted rows",8,"resistance-bands"],["Dumbbell rows",8,"dumbbells"]]'),
  ('Tricep dips','{upper-body}','[["Tricep push-downs (band)",8,"resistance-bands"],["Diamond push-ups",5]]'),
  ('Dumbbell bench press','{upper-body}','[["Push-ups",8],["Floor press",8,"dumbbells"]]'),
  ('Barbell overhead press','{upper-body}','[]'),
  ('Barbell rows','{upper-body}','[]'),
  ('Barbell bench press','{upper-body}','[]'),
  ('Cable chest press','{upper-body}','[]'),
  ('Cable face pulls','{}','[]'),
  ('Cable shoulder press','{upper-body}','[]'),
  ('Seated cable rows','{upper-body}','[]'),
  ('Cable curls','{upper-body}','[]'),
  ('Cable fly','{upper-body}','[]'),
  ('Lat pulldown','{upper-body}','[]'),
  ('Cable lateral raise','{}','[]'),
  ('Cable tricep pressdown','{upper-body}','[]'),
  ('Leg swings','{}','[]'),
  ('Bodyweight squats','{lower-body}','[["Wall sit","20s"],["Reverse lunges",6]]'),
  ('Single-leg deadlifts','{lower-body,core-back}','[["Glute bridges",8],["Romanian deadlifts",8,"dumbbells"]]'),
  ('Reverse lunges','{lower-body}','[["Bodyweight squats",8],["Split squats",6]]'),
  ('Glute bridges','{lower-body}','[["Hip thrusts (floor)",8],["Donkey kicks",8]]'),
  ('Calf raises','{lower-body}','[["Seated calf raises",10],["Single-leg calf raises",6]]'),
  ('Wall sit','{lower-body}','[]'),
  ('Standing quad stretch','{}','[]'),
  ('Hip hinge reach','{}','[]'),
  ('Donkey kicks','{lower-body}','[]'),
  ('Single-leg calf raises','{lower-body}','[]'),
  ('Goblet squats','{lower-body}','[["Bodyweight squats",10],["Split squats",6]]'),
  ('Romanian deadlifts','{lower-body,core-back}','[["Good mornings (bodyweight)",8],["Glute bridges",8]]'),
  ('Step-ups','{lower-body}','[]'),
  ('Good mornings','{core-back}','[]'),
  ('Hip thrusts','{lower-body}','[]'),
  ('Kettlebell goblet squats','{lower-body}','[]'),
  ('Kettlebell deadlifts','{lower-body,core-back}','[]'),
  ('Back squats','{lower-body}','[]'),
  ('Leg press','{upper-body,lower-body}','[]'),
  ('World''s greatest stretch','{}','[]'),
  ('Burpees','{upper-body,lower-body,core-back,general-fatigue}','[["Squat thrust",6],["Burpees (no jump)",6]]'),
  ('Plank','{upper-body,core-back}','[["Dead bug",6],["Bird dog",6]]'),
  ('Mountain climbers','{upper-body,lower-body,core-back,general-fatigue}','[["High knees","20s"],["Jumping jacks","20s"]]'),
  ('Deep breathing','{}','[]'),
  ('Jumping jacks','{lower-body,general-fatigue}','[["Step jacks","30s"],["High knees","20s"]]'),
  ('Jump squats','{lower-body,general-fatigue}','[]'),
  ('High knees','{lower-body,general-fatigue}','[["Marching in place","30s"],["Step touch","30s"]]'),
  ('Dumbbell thrusters','{}','[["Goblet squats",8,"dumbbells"],["Burpees (no jump)",5]]'),
  ('Push press','{upper-body}','[]'),
  ('Barbell thrusters','{}','[]'),
  ('Cable rows','{upper-body}','[]'),
  ('Kettlebell swings','{}','[]'),
  ('Cat-cow stretch','{}','[]'),
  ('Dead bugs','{core-back}','[["Bird dogs",6],["Hollow body hold","20s"]]'),
  ('Bird dogs','{core-back}','[]'),
  ('Bicycle crunches','{core-back}','[["Dead bugs",8],["Leg raises",6]]'),
  ('Side plank','{upper-body,core-back}','[]'),
  ('Bodyweight brace hold','{}','[]'),
  ('Child''s pose breathing','{}','[]'),
  ('Single-arm carry march','{lower-body}','[]'),
  ('Hollow hold','{core-back}','[]'),
  ('Single-leg deadlift reach','{lower-body,core-back}','[]'),
  ('Pallof press iso','{upper-body}','[]'),
  ('Cable Pallof press','{upper-body}','[]'),
  ('Warm-up walk','{lower-body}','[]'),
  ('Run intervals','{lower-body,general-fatigue}','[["High knees","20s"],["Brisk walk","60s"]]'),
  ('Cool-down walk','{lower-body}','[]'),
  ('Steady jog','{lower-body}','[]'),
  ('Marching reset','{lower-body}','[]'),
  ('Brisk walk','{lower-body}','[]'),
  ('EMOM push pace','{}','[]'),
  ('Treadmill intervals','{lower-body,general-fatigue}','[]'),
  ('Treadmill steady run','{lower-body}','[]'),
  ('Bike intervals','{lower-body,general-fatigue}','[]'),
  ('Stationary bike ride','{lower-body}','[]'),
  ('Gentle mobility warm-up','{}','[]'),
  ('Hip 90/90 stretch','{}','[]'),
  ('Thoracic rotation','{core-back}','[]'),
  ('Foam roll (or self-massage)','{}','[]'),
  ('Deep breathing reset','{}','[]'),
  ('Hamstring floss','{}','[]'),
  ('Ankle rocks','{}','[]'),
  ('Figure-four stretch','{}','[]'),
  ('Chest opener stretch','{}','[]'),
  ('Shoulder CARs','{upper-body}','[]'),
  ('Wall slides','{upper-body}','[]'),
  ('Box breathing','{}','[]'),
  ('Knee push-ups','{upper-body}','[]'),
  ('Incline push-ups','{upper-body}','[]'),
  ('Arnold press (lighter)','{upper-body}','[]'),
  ('Tricep push-downs (band)','{upper-body}','[]'),
  ('Band-assisted rows','{upper-body}','[]'),
  ('Split squats','{lower-body}','[]'),
  ('Good mornings (bodyweight)','{lower-body,core-back}','[]'),
  ('Hip thrusts (floor)','{lower-body}','[]'),
  ('Seated calf raises','{lower-body}','[]'),
  ('Dead bug','{core-back}','[]'),
  ('Bird dog','{core-back}','[]'),
  ('Leg raises','{core-back}','[]'),
  ('Hollow body hold','{core-back}','[]'),
  ('Burpees (no jump)','{upper-body,lower-body,core-back,general-fatigue}','[]'),
  ('Squat thrust','{lower-body}','[]'),
  ('Marching in place','{lower-body}','[]'),
  ('Step touch','{lower-body}','[]'),
  ('Step jacks','{lower-body}','[]'),
  ('Wall push-ups','{upper-body}','[]');

-- Clients can reorder the main pool to avoid recent exercises. A single
-- variant must explain the whole workout, including each repeated movement.
create function public.valid_training_plan(kind text, tier text, optional boolean, blocks jsonb, limits_v text[],
  tuning jsonb, practice jsonb) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare
  catalog training_catalog%rowtype; template jsonb; entry jsonb; idx int; target text;
  scale_v float8; sets_v int; max_main int; expected int; omitted int;
  main_count int:=0; warm_count int:=0; cool_count int:=0;
  candidates jsonb[]:='{}'; pool jsonb[]; keys_v jsonb[]:='{}'; item jsonb; pos int;
  main_sets int; blocked text[]; warm int; cool int;
begin
  select * into catalog from training_catalog where workout=kind;
  if not found then return false; end if;
  select dose,sets,n into scale_v,main_sets,max_main from (values
    ('foundation',0.6,2,4),('starter',0.8,2,5),('builder',1,3,5),
    ('challenger',1,3,6),('performance',1,4,6)
  ) tiers(label,dose,sets,n) where label=tier;
  if not found then return false; end if;
  select array(select movement from training_moves where limits && limits_v) into blocked;
  for entry in select value from jsonb_array_elements(catalog.exercises) loop
    target:=entry->>2;
    sets_v:=(entry->>4)::int;
    if kind<>'return' and entry->>1='main' then
      sets_v:=greatest(1,(case when sets_v=1 then 1 else main_sets end)+coalesce((tuning->>'setReduction')::int,0));
      if target ~ '^[0-9]+s?$' then
        target:=greatest(case when right(target,1)='s' then 5 else 1 end,
          floor(rtrim(target,'s')::float8*coalesce((tuning->>'repMultiplier')::float8,1)*scale_v+0.5)::int)::text
          ||case when right(target,1)='s' then 's' else '' end;
      end if;
    end if;
    candidates:=array_append(candidates,jsonb_build_array(entry->>0,entry->>1,target,entry->3,sets_v));
  end loop;
  for entry in select value from jsonb_array_elements(blocks) order by (value->>'blockIndex')::int loop
    if entry->>'exerciseName'=any(blocked) then return false; end if;
    item:=jsonb_build_array(entry->>'exerciseName',entry->>'phase',entry->>'targetReps',entry->'restSeconds',entry->'targetSets');
    case entry->>'phase'
      when 'warm-up' then warm_count:=warm_count+1;
      when 'cool-down' then cool_count:=cool_count+1;
      when 'main' then main_count:=main_count+1;
      else return false;
    end case;
    if main_count=1 and item=practice then continue; end if;
    keys_v:=array_append(keys_v,item);
  end loop;
  if main_count<1 then return false; end if;
  <<variants>>
  for template in select value from jsonb_array_elements(catalog.variants) loop
    expected:=least(max_main,jsonb_array_length(template)-2);
    omitted:=0; warm:=0; cool:=0; pool:='{}';
    for idx in select value::int from jsonb_array_elements_text(template) loop
      item:=candidates[idx+1];
      if item->>0=any(blocked) then
        if item->>1='main' then omitted:=omitted+1; end if;
        continue;
      end if;
      if item->>1='warm-up' then warm:=1; end if;
      if item->>1='cool-down' then cool:=1; end if;
      pool:=array_append(pool,item);
    end loop;
    if warm_count<>warm or cool_count<>cool or main_count>expected
      or main_count>cardinality(pool)-warm-cool
      or (not optional and main_count<expected-omitted) then continue; end if;
    foreach item in array keys_v loop
      pos:=array_position(pool,item);
      if pos is null and optional and item->>1='main' then
        -- Time-budget workouts may reduce sets, never the target per set.
        select i into pos from generate_subscripts(pool,1) i where pool[i]-4=item-4
          and (item->>4)::int between 1 and (pool[i]->>4)::int limit 1;
      end if;
      if pos is null then continue variants; end if;
      pool[pos]:=null;
    end loop;
    return true;
  end loop;
  return false;
end $$;
revoke execute on function public.valid_training_plan(text,text,boolean,jsonb,text[],jsonb,jsonb) from public,anon,authenticated;

-- Freeze the exact sequence and permitted substitutions before the first set.
create table public.training_plans (
  hunter uuid not null references public.profiles(id) on delete cascade,
  run_key text not null, registered_at timestamptz not null default clock_timestamp(),
  header jsonb not null, blocks jsonb not null, choices jsonb not null,
  primary key(hunter,run_key)
);
alter table public.training_plans enable row level security;
revoke all on public.training_plans from public,anon,authenticated;

create function public.training_header(info jsonb) returns jsonb language sql immutable set search_path=public,pg_temp as $$
  select jsonb_build_array(info->>'missionId',info->>'workoutType',info->>'tier',
    info->>'primaryStat',info->>'secondaryStat',info->>'disciplineFocus')
$$;
create function public.training_blocks(blocks jsonb) returns jsonb language sql immutable set search_path=public,pg_temp as $$
  select jsonb_agg(jsonb_build_object('blockIndex',b->'blockIndex','exerciseName',b->>'exerciseName',
    'phase',b->>'phase','targetSets',b->'targetSets','targetReps',b->>'targetReps','restSeconds',b->'restSeconds') order by n)
  from jsonb_array_elements(blocks) with ordinality as entries(b,n)
$$;

create function public.begin_training(payload jsonb) returns boolean language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); info jsonb:=payload->'session'; run_id text:=info->>'clientRunId';
  mission text:=info->>'missionId'; kind text:=info->>'workoutType'; tier_v text:=info->>'tier';
  optional boolean:=mission in ('general-training','focus-session');
  original training_plans%rowtype; blocks_v jsonb; limits_v text[]; tuning jsonb; practice jsonb;
  b jsonb; opt jsonb; allowed jsonb; choices jsonb:='[]'; target text;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found or run_id is null or length(run_id) not between 1 and 128 then raise exception 'Missing hunter or session ID'; end if;
  if mission='exam' then raise exception 'Use a camera exam in the Arena'; end if;
  if mission is null or mission not in ('first-prescribed-session','daily-prescribed-session','weekly-strength-sessions',
    'weekly-cardio-sessions','general-training','focus-session')
    or (mission='weekly-cardio-sessions' and kind<>'cardio-endurance')
    or (mission='weekly-strength-sessions' and kind not in ('upper-body','lower-body','full-body'))
    or kind is null or kind='return' then raise exception 'Workout does not match this mission'; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 8
    then raise exception 'Missing workout blocks'; end if;
  blocks_v:=training_blocks(payload->'blocks');
  if exists(select from jsonb_array_elements(blocks_v) with ordinality as entries(e,n)
    where e->'blockIndex' is distinct from to_jsonb(n-1) or e->>'targetSets' is null or
      (e->>'targetSets') !~ '^[1-5]$' or jsonb_typeof(e->'targetSets')<>'number'
      or (e->>'phase'='warm-up' and n<>1) or (e->>'phase'='cool-down' and n<>jsonb_array_length(blocks_v)))
    then raise exception 'Invalid training sequence'; end if;
  select * into original from training_plans where hunter=player and run_key=run_id;
  if found then
    if original.header<>training_header(info) or original.blocks<>blocks_v then raise exception 'This workout is already locked'; end if;
    return true;
  end if;
  if exists(select from session_runs where user_id=player and client_run_id=run_id) then raise exception 'Workout already saved'; end if;
  select array(select area from movement_restrictions where user_id=player and cleared_at is null
    and reported_at>now()-interval '14 days') into limits_v;
  select next_session_tuning into tuning from adaptation_profile where user_id=player;
  if mission='daily-prescribed-session' then
    -- An exam preparation block can have a smaller target only if it matches a recorded missed stage.
    with latest as (
      select distinct on (mode) mode,results,movements,passed,finished_at from arena_runs
      where user_id=player and finished_at is not null and not interrupted order by mode,finished_at desc,id desc
    ), focus as (
      select movements[cardinality(results)] move,greatest(1,floor(results[cardinality(results)]*.7)::int) amount,passed,finished_at
      from latest where (mode='rank' and not passed) or timezone('Asia/Manila',finished_at)::date>=timezone('Asia/Manila',now())::date-7
      order by (mode='rank' and not passed) desc,finished_at desc limit 1
    )
    select jsonb_build_array(case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end,
      'main',case when move='plank' then least(30,amount)::text||'s' else least(12,amount)::text end,45,1)
      into practice from focus where not passed and move is not null and not exists(
        select from session_runs r join session_blocks b on r.id=b.session_run_id
        where r.user_id=player and r.created_at>=focus.finished_at and r.blocks_done=r.total_blocks
          and b.done and b.phase='main'
          and b.exercise_name=case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end
          and (case when move='plank' then b.completed_seconds else b.completed_reps end)>0
      );
  end if;
  if optional and kind='mobility-recovery' and blocks_v#>>'{0,exerciseName}'='Cat-cow stretch' and tier_v='foundation'
    then kind:='return'; end if;
  if not valid_training_plan(kind,tier_v,optional,blocks_v,limits_v,tuning,practice)
    then raise exception 'Training plan changed. Reopen Training to refresh your exercises and targets.'; end if;
  for b in select value from jsonb_array_elements(blocks_v) loop
    allowed:=jsonb_build_array(b);
    for opt in select o from training_moves m cross join lateral jsonb_array_elements(m.alternatives) o
      join training_moves alt on alt.movement=o->>0
      where m.movement=b->>'exerciseName' and not (alt.limits && limits_v)
        and (o->>2 is null or (payload->'equipment') ? (o->>2)) loop
      target:=opt->>1;
      if target ~ '^[0-9]+$' and b->>'targetReps' ~ '^[0-9]+$' then
        target:=least(target::int,(b->>'targetReps')::int)::text;
      end if;
      allowed:=allowed||jsonb_build_array(b||jsonb_build_object('exerciseName',opt->>0,'targetReps',target));
    end loop;
    choices:=choices||jsonb_build_array(allowed);
  end loop;
  insert into training_plans(hunter,run_key,header,blocks,choices) values(player,run_id,training_header(info),blocks_v,choices);
  return true;
end $$;

alter function public.finalize_session_run(jsonb) rename to finalize_session_v31;
revoke execute on function public.finalize_session_v31(jsonb) from public,anon,authenticated;
create function public.finalize_session_run(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); run_id text:=payload#>>'{session,clientRunId}'; result jsonb;
  plan training_plans%rowtype; measured jsonb; seconds_logged int;
  pause_v int:=coalesce((payload#>>'{session,pauseSeconds}')::int,0);
  block_score numeric; diff_score numeric; rest_budget numeric; rest_ratio numeric; sqs int;
begin
  perform 1 from progression_state where user_id=player for update;
  select receipt into result from session_runs where user_id=player and client_run_id=run_id;
  if found then return result; end if;
  select * into plan from training_plans where hunter=player and run_key=run_id;
  if not found then raise exception 'No registered training plan. Start this workout from Training while online.'; end if;
  measured:=training_blocks(payload->'blocks');
  if training_header(payload->'session')<>plan.header
    or jsonb_array_length(measured) is distinct from jsonb_array_length(plan.blocks)
    or exists(select from jsonb_array_elements(measured) with ordinality as entries(e,n)
      where not exists(select from jsonb_array_elements(plan.choices->(n::int-1)) choice where choice=e))
    then raise exception 'Workout does not match the registered plan'; end if;
  select sum(coalesce((b->>'completedSeconds')::int,0)) into seconds_logged from jsonb_array_elements(payload->'blocks') b;
  if seconds_logged>extract(epoch from clock_timestamp()-plan.registered_at)+1 then
    raise exception 'Timer exceeds registered workout duration'; end if;
  -- Match computeSQSv5Detailed using the same blocks that the inner scorer
  -- validates. A client-supplied quality score cannot unlock a skill.
  select count(*) filter(where (b->>'done')::boolean)*40.0/count(*),
    avg((b->>'restSeconds')::numeric)*sum((b->>'completedSets')::int)
    into block_score,rest_budget from jsonb_array_elements(payload->'blocks') b;
  select coalesce(count(*) filter(where rating='just-right')*25.0/nullif(count(*),0),15)
    into diff_score from jsonb_array_elements_text(payload->'feedback') rating;
  rest_ratio:=case when rest_budget>0 then least(1,0.5+pause_v/rest_budget) else 1 end;
  sqs:=least(case when pause_v>900 then 60 else 100 end,round(block_score+diff_score+14+rest_ratio*15));
  payload:=jsonb_set(payload,'{session,sqs}',to_jsonb(sqs));
  payload:=jsonb_set(payload,'{session,sqsComponents}',jsonb_build_object(
    'blockScore',round(block_score),'diffScore',round(diff_score),'formScore',14,
    'restScore',round(rest_ratio*15),'pauseCapped',pause_v>900,'restComplianceRatio',rest_ratio));
  result:=finalize_session_v31(payload);
  delete from training_plans where hunter=player and run_key=run_id;
  return result;
end $$;
revoke execute on function public.begin_training(jsonb), public.finalize_session_run(jsonb) from public,anon;
grant execute on function public.begin_training(jsonb), public.finalize_session_run(jsonb) to authenticated;
commit;
