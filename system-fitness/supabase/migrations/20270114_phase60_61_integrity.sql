-- SYSFIT 1.0.6 | Apply once after the phase 50-57 migration.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regprocedure('public.hunter_path(text)') is null then
    raise exception 'Install the SYSFIT 1.0.5 hunter migration first';
  end if;
  if to_regclass('public.duel_credits') is not null then
    raise exception 'SYSFIT 1.0.6 integrity migration already detected';
  end if;
end $check$;

-- Each hunter keeps only their own settled credit. The match and its identities
-- can be deleted independently. There is deliberately no FK to the match.
create table public.duel_credits(
  hunter uuid references public.profiles(id) on delete cascade,
  match_key uuid, delta int not null, scored boolean not null,
  primary key(hunter,match_key)
);
-- Departed hunters leave only anonymous counts. A tie still occupies the
-- same number of places in a closed championship.
create table public.retired_season_scores(
  season text, division text, clears int, slots int not null,
  primary key(season,division,clears)
);
create table public.retired_team_weeks(
  team text, monday date, training_days int not null default 0, contributors int not null default 0,
  raiders int not null default 0, phases int[] not null default '{}',
  primary key(team,monday)
);
alter table public.duel_credits enable row level security;
alter table public.retired_season_scores enable row level security;
alter table public.retired_team_weeks enable row level security;
revoke all on public.duel_credits,public.retired_season_scores,public.retired_team_weeks from public,anon,authenticated;

-- Install the settlement hook before copying completed matches. The transaction
-- holds the trigger DDL locks through the backfill.
create function public.record_duel_credit() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if new.guest is not null and new.ends_at<=now() and not new.cancelled
    and new.host_score is not null and new.guest_score is not null then
    insert into duel_credits(hunter,match_key,delta,scored) values
      (new.host,new.id,case when new.ranked then coalesce(new.rating_delta,0) else 0 end,new.host_score>0),
      (new.guest,new.id,case when new.ranked then -coalesce(new.rating_delta,0) else 0 end,new.guest_score>0)
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger record_duel_credit after insert or update of host_score,guest_score,rating_delta
  on public.arena_duels for each row execute function public.record_duel_credit();
insert into public.duel_credits(hunter,match_key,delta,scored)
  select side.player,d.id,case when d.ranked then coalesce(side.change,0) else 0 end,side.points>0
  from public.arena_duels d cross join lateral (values
    (d.host,d.rating_delta,d.host_score),(d.guest,-d.rating_delta,d.guest_score)
  ) side(player,change,points)
  where d.guest is not null and d.ends_at<=now() and not d.cancelled
    and d.host_score is not null and d.guest_score is not null
  on conflict do nothing;

create or replace function public.rival_rating(player uuid) returns int language sql stable security definer
set search_path=public,pg_temp as $$
  select 1000+coalesce(sum(delta),0)::int from duel_credits where hunter=player
$$;

-- Runs for both Auth cascades and direct profile removal. Do this while the
-- original trials are still available to score expired, unopened results.
create function public.preserve_competition() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  perform close_duels(old.id);
  insert into retired_season_scores as previous(season,division,clears,slots)
    select season,division,clears,1 from season_scores
    where hunter=old.id and entered and season<to_char(timezone('Asia/Manila',now()),'YYYY-MM')
    order by season,division,clears
    on conflict(season,division,clears) do update set slots=previous.slots+1;

  insert into retired_team_weeks as previous(team,monday,training_days,contributors,raiders,phases)
  with training as (
    select team,date_trunc('week',day::timestamp)::date monday,count(*)::int n
      from clan_training_days where hunter=old.id group by 1,2
  ), raids as (
    select raid_clan team,date_trunc('week',period::timestamp)::date monday,array_agg(boss_phase) phases
      from arena_runs where user_id=old.id and mode='raid' and passed and raid_clan is not null group by 1,2
  )
  select team,monday,coalesce(t.n,0),(t.n is not null)::int,(r.phases is not null)::int,coalesce(r.phases,'{}')
    from training t full join raids r using(team,monday) order by team,monday
  on conflict(team,monday) do update set
    training_days=previous.training_days+excluded.training_days,
    contributors=previous.contributors+excluded.contributors,
    raiders=previous.raiders+excluded.raiders,
    phases=previous.phases||excluded.phases;
  return old;
end $$;
create trigger preserve_competition before delete on public.profiles
  for each row execute function public.preserve_competition();

create or replace view public.season_places as
  with ranked as (
    select season,hunter,division,clears,entered,
      rank() over(partition by season,division order by clears desc) place
    from public.season_scores where entered
  )
  select r.season,r.hunter,r.division,r.clears,r.entered,
    r.place+coalesce((select sum(s.slots) from public.retired_season_scores s
      where s.season=r.season and s.division=r.division and s.clears>r.clears),0) place
  from ranked r;
revoke all on public.season_places from public,anon,authenticated;

create function public.team_training(team_id text,week_of date,player uuid)
returns table(days int,participants int,mine int) language sql stable set search_path=public,pg_temp as $$
  select count(*)::int+coalesce((select training_days from retired_team_weeks where team=team_id and monday=week_of),0),
    count(distinct hunter)::int+coalesce((select contributors from retired_team_weeks where team=team_id and monday=week_of),0),
    (count(*) filter(where hunter=player))::int
  from clan_training_days where team=team_id and day between week_of and week_of+6
$$;
-- Profile and headquarters both show the full weekly total, even after a roster change.
create function public.clan_training_total(team_id text) returns int language sql stable security definer
set search_path=public,pg_temp as $$
  select t.days from team_training(team_id,date_trunc('week',timezone('Asia/Manila',now()))::date,auth.uid()) t
    where auth.uid() is not null and exists(select from clans where id=team_id)
$$;
revoke all on function public.clan_training_total(text) from public,anon;
grant execute on function public.clan_training_total(text) to authenticated;

create function public.team_lifetime(team_id text) returns bigint language sql stable set search_path=public,pg_temp as $$
  select (select count(*) from clan_training_days where team=team_id)
    +coalesce((select sum(training_days) from retired_team_weeks where team=team_id),0)
$$;

-- The same phase evidence feeds the next stage, shared meter, trophies,
-- journal and forge. Anonymous contributions never create a personal claim.
create function public.team_raid(team_id text,week_of date,through_day date default null)
returns table(steps int,participants int,legacy_win boolean) language sql stable set search_path=public,pg_temp as $$
  with live as (
    select count(distinct user_id)::int n,coalesce(array_agg(boss_phase),'{}') phases
    from arena_runs where mode='raid' and passed and raid_clan=team_id
      and period between week_of and coalesce(through_day,week_of+6)
  ), combined as (
    select n+coalesce(r.raiders,0) people,l.phases||coalesce(r.phases,'{}') phases
      from live l left join retired_team_weeks r on r.team=team_id and r.monday=week_of
  )
  select raid_steps(phases),people,
    week_of<date_trunc('week',timezone('Asia/Manila',now()))::date
    and cardinality(phases)>=3 and cardinality(array_remove(phases,null))=0
  from combined
$$;
revoke execute on function public.record_duel_credit(),public.preserve_competition(),
 public.team_training(text,date,uuid),public.team_lifetime(text),public.team_raid(text,date,date)
 from public,anon,authenticated;


create or replace function public.issue_arena_format() returns trigger language plpgsql security definer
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
    select least(2,steps) into phase from team_raid(new.raid_clan,
      date_trunc('week',new.period::timestamp)::date,new.period);
    new.boss_phase:=phase;
    if phase>0 then
      new.goals[phase+1]:=new.goals[phase+1]+phase*case when new.movements[phase+1]='plank' then 5 else 1 end;
      new.movements:=new.movements[phase+1:3]||new.movements[1:phase];
      new.goals:=new.goals[phase+1:3]||new.goals[1:phase];
    end if;
  end if;
  return new;
end $$;

create or replace function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  totals as (select steps,participants from team,
    lateral team_raid(team.id,date_trunc('week',timezone('Asia/Manila',now()))::date)),
  hits as (
    select user_id,period,boss_phase from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),
    'damage',coalesce((select steps*2 from totals),0),'hunters',coalesce((select participants from totals),0),
    'mine',count(*) filter(where user_id=auth.uid())*2,
    'log',coalesce(jsonb_agg(jsonb_build_object('date',period,'phase',boss_phase) order by period desc)
       filter(where user_id=auth.uid()),'[]')) from hits
$$;

create or replace function public.arena_journal_v35() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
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
    select r.monday from raids r cross join lateral team_raid(r.raid_clan,r.monday) totals
    where totals.participants>=2 and (totals.steps=3 or totals.legacy_win)
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
    'seasonRecord',podium_record(),
    'seasonPoints',coalesce((select clears from season_scores where hunter=auth.uid()
      and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),0),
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

create or replace function public.hunter_collection() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with today as (select timezone('Asia/Manila',now())::date day_key),
  mine as materialized (
    select mode,target,period,raid_clan,finished_at,results,goals,passed
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), wins as (
    select distinct raid_clan,date_trunc('week',period::timestamp)::date monday
      from mine where mode='raid' and passed
  ), bosses as (
    select case when ((w.monday-date '2020-01-06')/7)%2=0 then 'warden' else 'sovereign' end prize
    from wins w cross join lateral team_raid(w.raid_clan,w.monday) totals
    where totals.participants>=2 and totals.steps=3
  ), seasons as (
    select season,clears,division from season_scores where hunter=auth.uid()
  ), sprint as (
    select to_char(period,'YYYY-MM') season,count(distinct period) n from mine
      where passed and mode='daily' and extract(day from period)<=7
        and championship_trial(mode,period,finished_at) group by 1
  ), progress as (
    select coalesce(max(i),0) best from mine,generate_subscripts(results,1) i
      where mode='survival' and results[i]>=goals[i]
  ), earned as (
    select 'rank-'||target prize from mine where mode='rank' and passed
    union select prize from bosses
    union select 'endless-'||n from (values(9),(12),(18)) marks(n),progress where best>=n
    union select 'podium-'||place from season_places,today where hunter=auth.uid()
      and season<to_char(day_key,'YYYY-MM') and place<=3
    union select 'sprint' from sprint where n>=3
    union select 'season-'||n from (values(4),(8),(12)) tiers(n),seasons where clears>=n
    union select 'prestige' where (select count(*) from seasons where clears>=12)>=3
    union select 'rival' from duel_credits where hunter=auth.uid() and delta>0
  )
  select jsonb_build_object(
    'banked',exists(select from mine where mode='survival' and passed and cardinality(results)>=9),
    'pins',coalesce((select pins from trophy_display where hunter=auth.uid()),'{}'::text[]),
    'earned',coalesce((select jsonb_agg(prize order by prize) from earned),'[]'),
    'prestige',(select count(*) from seasons where clears>=12),
    'sprint',coalesce((select n from sprint where season=to_char(day_key,'YYYY-MM')),0),
    'sprintOpen',extract(day from day_key)<=7,
    'history',coalesce((select jsonb_agg(to_jsonb(s) order by season desc) from seasons s
      where season<to_char(day_key,'YYYY-MM')),'[]')
  ) from today
$$;

create or replace function public.forge_hub(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); command text:=coalesce(payload->>'action','view');
  wanted text:=payload->>'item'; p progression_state%rowtype; offer forge_catalog%rowtype;
  wins int; items jsonb; events jsonb; before_id bigint:=(payload->>'before')::bigint;
begin
  if player is null then raise exception 'Sign in to access the forge'; end if;
  if payload ? 'owner' and payload->>'owner' is distinct from player::text then raise exception 'Account changed'; end if;
  select * into strict p from progression_state where user_id=player for update;
  -- Report a coarse adoption rate without exposing any list of owners.
  if command='rarity' then
    return (select jsonb_build_object('percent',
      case when total>=20 then round(100.0*owners/total,1) end)
      from (select count(*) total,count(i.hunter) owners from profiles h
        left join forge_inventory i on i.hunter=h.id and i.item=wanted
        where h.onboarding_completed_at is not null) counts);
  end if;
  if command='history' then
    select coalesce(jsonb_agg(to_jsonb(event) order by event.id desc),'[]') into events from (
      select id,reason,gold,tokens,iron,recorded_at,balance,token_balance,iron_balance
      from wallet_events where hunter=player and (before_id is null or id<before_id) order by id desc limit 21
    ) event;
    return events;
  end if;
  insert into forge_victories(hunter,monday)
    with my_weeks as (
      select distinct raid_clan,date_trunc('week',period::timestamp)::date monday
        from arena_runs where user_id=player and mode='raid' and passed and raid_clan is not null
    )
    select player,w.monday from my_weeks w cross join lateral team_raid(w.raid_clan,w.monday) totals
    where totals.participants>=2 and totals.steps=3
    on conflict do nothing;
  select count(*) into wins from forge_victories where hunter=player;
  if command<>'view' then
    select * into offer from forge_catalog where item=wanted;
    if not found then raise exception 'Unknown item'; end if;
    if command='buy' then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then
        if sysfit_rank_index(p.rank)<sysfit_rank_index(offer.required_rank) then raise exception 'Hunter rank required'; end if;
        if wanted='sentinel' and wins<10 then raise exception 'Win ten weekly clan raids'; end if;
        if wanted='aura' and (select count(*) from forge_inventory where hunter=player and item in ('helm','plate','blade'))<>3
          then raise exception 'Craft all three Warden pieces first'; end if;
        if p.coins<offer.gold or p.hunter_tokens<offer.tokens or p.iron_fragments<offer.iron
          then raise exception 'Insufficient currency or materials'; end if;
        insert into forge_inventory(hunter,item,slot) values(player,offer.item,offer.slot);
        if offer.gold+offer.tokens+offer.iron>0 then
          perform set_config('sysfit.reason',offer.label,true);
          update progression_state set coins=coins-offer.gold,hunter_tokens=hunter_tokens-offer.tokens,
            iron_fragments=iron_fragments-offer.iron where user_id=player returning * into p;
        end if;
      end if;
    elsif command in ('equip','remove') then
      if not exists(select from forge_inventory where hunter=player and item=wanted) then raise exception 'Acquire this item first'; end if;
      if command='equip' then
        update forge_inventory set worn=false where hunter=player and slot=offer.slot and worn;
      end if;
      update forge_inventory set worn=(command='equip') where hunter=player and item=wanted;
    else raise exception 'Unknown forge action'; end if;
  end if;
  select jsonb_agg(to_jsonb(c)||jsonb_build_object('owned',i.item is not null,'worn',coalesce(i.worn,false),
     'acquired',i.acquired,'sessions',coalesce(i.sessions,0),'clears',coalesce(i.clears,0),
     'juvenile',i.juvenile,'awakened',i.awakened,'ascended',i.ascended) order by c.art)
    into items from forge_catalog c left join forge_inventory i on i.hunter=player and i.item=c.item;
  return jsonb_build_object('rank',p.rank,'gold',p.coins,'tokens',p.hunter_tokens,'iron',p.iron_fragments,'wins',wins,'items',items);
end $$;

create or replace function public.clan_office(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 me uuid:=auth.uid(); op text:=payload->>'action'; target uuid:=(payload->>'target')::uuid;
 team_id text:=payload->>'team'; c clans%rowtype; hunter_name text; tier text;
 rally record; owner boolean; monday date:=date_trunc('week',timezone('Asia/Manila',now()))::date;
begin
 if me is null then raise exception 'Sign in first'; end if;
 select * into c from clans where id=team_id for update;
 if not found then raise exception 'Clan unavailable'; end if;
 owner:=coalesce(c.leader_user_id=me,false);
 if op='apply' then
   if c.membership<>'invite-only' or c.leader_user_id is null or social_blocked(c.leader_user_id)
     or exists(select from clan_members where user_id=me)
     or not exists(select from progression_state where user_id=me and sysfit_rank_index(rank)>=1)
     then raise exception 'Application unavailable'; end if;
   if exists(select from clan_applications where applicant=me and team<>team_id)
     then raise exception 'Withdraw your previous application first'; end if;
   insert into clan_applications(applicant,team) values(me,team_id) on conflict do nothing;
 elsif op='withdraw' then
   delete from clan_applications where applicant=me and team=team_id;
 elsif op='leave' then
   if owner then raise exception 'Transfer leadership or disband first'; end if;
   delete from clan_members where user_id=me and clan_id=team_id and not is_leader;
   if not found then raise exception 'Membership changed'; end if;
   return null;
 elsif op='decorate' then
   if not owner then raise exception 'Only the clan leader can do that'; end if;
   if (payload->>'style')::int not between 0 and 3 or team_lifetime(team_id)
     < (array[0,10,30,60])[(payload->>'style')::int+1] then raise exception 'Hall style is locked'; end if;
   update clans set hall_style=(payload->>'style')::int where id=team_id returning * into c;
 elsif op in ('approve','decline','transfer','disband') then
   if not owner then raise exception 'Only the clan leader can do that'; end if;
   if op in ('approve','decline') then
     delete from clan_applications where applicant=target and team=team_id;
     if not found then raise exception 'Application no longer pending'; end if;
     if op='approve' then
       select p.name,s.rank into hunter_name,tier from profiles p join progression_state s on s.user_id=p.id
         where p.id=target and sysfit_rank_index(s.rank)>=1 for update of s;
       if not found or social_blocked(target) or exists(select from clan_members where user_id=target)
         then raise exception 'Applicant is no longer eligible'; end if;
       insert into clan_members(clan_id,user_id,display_name,hunter_rank) values(team_id,target,hunter_name,tier);
       update progression_state set has_interacted_with_clan=true where user_id=target;
     end if;
   elsif op='transfer' then
     select display_name,hunter_rank into hunter_name,tier from clan_members
       where user_id=target and clan_id=team_id and user_id<>me for update;
     if not found or social_blocked(target) then raise exception 'Select a current member'; end if;
     update clan_members set is_leader=false where clan_id=team_id and is_leader;
     update clan_members set is_leader=true where clan_id=team_id and user_id=target;
     update clans set leader_user_id=target,leader_name=hunter_name,leader_rank=tier where id=team_id;
     return null;
   else
     if payload->>'confirm' is distinct from c.tag then raise exception 'Confirm the clan tag'; end if;
     if exists(select from clan_members where clan_id=team_id and user_id<>me)
       then raise exception 'Transfer leadership while other members remain'; end if;
     if exists(select from clan_wars where team_id in (home_id,away_id) and ends_at>now())
       then raise exception 'Finish your clan war first'; end if;
     delete from chat_messages where channel_type='clan' and channel_id=team_id;
     delete from clans where id=team_id;
     return null;
   end if;
 elsif op is distinct from 'view' then raise exception 'Unknown clan action';
 end if;
 select * into rally from team_training(team_id,monday,me);
 return jsonb_build_object(
   'style',c.hall_style,'lifetime',team_lifetime(team_id),
   'pending',(select team from clan_applications where applicant=me),
   'requests',case when owner then coalesce((select jsonb_agg(jsonb_build_object('id',applicant,'name',p.name,'rank',s.rank) order by requested)
     from clan_applications a join profiles p on p.id=a.applicant join progression_state s on s.user_id=a.applicant
     where team=team_id and not social_blocked(applicant)),'[]') else '[]'::jsonb end,
   'days',rally.days,'hunters',rally.participants,'mine',rally.mine);
end $$;

create or replace function public.hunter_path(claim_key text default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
 month_id text:=to_char(today,'YYYY-MM'); monday date:=date_trunc('week',today)::date;
 points int; tasks jsonb; picked jsonb; days int; my_team text; members int; personal int;
begin
 perform 1 from progression_state where user_id=me for update;
 if not found then raise exception 'Profile unavailable'; end if;
 -- Settle even if the player visits Journey before opening the duel screen.
 perform close_duels(me);
 select coalesce((select clears from season_scores where hunter=me and season=month_id),0) into points;
 select clan_id into my_team from clan_members where user_id=me;
 select r.days,r.participants,r.mine into days,members,personal from team_training(my_team,monday,me) r;
 with steps(k,n,g,gold,tokens,iron,seq) as (values
   ('awaken',(select count(*) from profiles where id=me and onboarding_completed_at is not null),1,0,0,0,1),
   ('first',(select count(*) from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0),1,100,0,0,2),
   ('promote',(select count(*) from arena_runs where user_id=me and passed and mode='rank'),1,0,1,0,3),
   ('team',(select count(*) from clan_members where user_id=me),1,0,0,2,4),
   ('trials',(select count(distinct period) from arena_runs where user_id=me and passed and mode='daily'),3,0,2,0,5),
   ('duel',(select count(*) from duel_credits where hunter=me and scored),1,50,0,0,6),
   ('ascend',(select count(*) from arena_runs where user_id=me and passed and mode='rank' and sysfit_rank_index(target)>=2),1,0,3,0,7),
   ('season-'||month_id||'-1',points,3,50,0,0,8),
   ('season-'||month_id||'-2',points,8,0,1,2,9),
   ('season-'||month_id||'-3',points,16,0,3,5,10),
   ('hall-'||monday,case when personal=0 then 0 when members<2 then least(days,5) else days end,6,0,0,3,11)
 )
 select jsonb_agg(jsonb_build_object('id',k,'count',least(n,g),'goal',g,'gold',gold,'tokens',tokens,'iron',iron,
    'claimed',exists(select from hunter_milestones where hunter=me and badge=k)) order by seq) into tasks from steps;
 if claim_key is not null then
   select value into picked from jsonb_array_elements(tasks) where value->>'id'=claim_key;
   if picked is null or (picked->>'count')::int<(picked->>'goal')::int then raise exception 'Objective not yet complete'; end if;
   insert into hunter_milestones(hunter,badge) values(me,claim_key) on conflict do nothing;
   if found then
     perform set_config('sysfit.reason','Milestone '||claim_key,true);
     update progression_state set coins=coins+(picked->>'gold')::int,hunter_tokens=hunter_tokens+(picked->>'tokens')::int,
       iron_fragments=iron_fragments+(picked->>'iron')::int where user_id=me;
     perform set_config('sysfit.reason','',true);
   end if;
   return hunter_path(null);
 end if;
 return jsonb_build_object('tasks',tasks,'season',month_id,'points',points,
   'collection',coalesce((select jsonb_agg(badge order by earned_at desc) from hunter_milestones
     where hunter=me and badge like 'season-%'),'[]'::jsonb));
end $$;

-- Start with the same sharing and Stealth eligibility as the directory.
-- Keep this view private: blocked identities are hidden only AFTER ranking.
create view public.competition_pool with (security_barrier=true) as
 select p.id,p.name,s.rank,s.level,s.xp,s.strength,s.speed,s.stamina,s.discipline,s.streak_days,
   (p.share_game_stats and p.onboarding_completed_at is not null and s.rank<>'E'
     and not exists(select from public.skill_equips where user_id=p.id and skill_id='stealth')) as shared
 from public.profiles p join public.progression_state s on s.user_id=p.id
 join public.trust_badge_state t on t.user_id=p.id;
revoke all on public.competition_pool from public,anon,authenticated;

create or replace function public.hunter_standings(period_key text) returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
 with people as materialized (
   select p.* from competition_pool p
   join progression_state viewer on viewer.user_id=auth.uid() and sysfit_rank_index(viewer.rank)>=3
   where (p.shared or p.id=auth.uid())
     and (period_key in ('weekly','all-time') or (period_key='by-rank' and p.rank=viewer.rank))
 ), totals as (
   select l,sum(sysfit_xp_for_level(l)) over(order by l rows between unbounded preceding and 1 preceding) prior
   from generate_series(1,(select max(level) from people)) l
 ), scores as (
   select id,name,rank,coalesce(prior,0)+xp+strength*8+speed*6+stamina*7+discipline*5 score
   from people join totals on l=level where period_key<>'weekly'
   union all
   select p.id,p.name,p.rank,sum(r.awarded_xp+round(r.sqs*0.5))
   from people p join session_runs r on r.user_id=p.id
   where period_key='weekly' and r.blocks_done>0
     and r.created_at>=date_trunc('week',timezone('Asia/Manila',now())) at time zone 'Asia/Manila'
   group by p.id,p.name,p.rank
 ), ordered as materialized (
   select *,row_number() over(order by score desc,id) place from scores
 )
 select coalesce(jsonb_agg(jsonb_build_object('userId',id,'name',name,'hunterRank',rank,'rank',place,'score',score,'isCurrentUser',id=auth.uid())
   order by place),'[]') from ordered where (place<=100 or id=auth.uid()) and not social_blocked(id)
$$;

-- Append server positions without removing columns consumed by 1.0.5.
create or replace view public.hall_of_fame with (security_barrier=true) as
 with scores as (
   select d.id,d.name,d.rank,public.sysfit_rank_index(d.rank) as rank_order,d.level,d.streak_days,
     round(avg(r.sqs))::int as average_sqs
   from public.competition_pool d
   left join public.session_runs r on r.user_id=d.id and r.blocks_done>0
   where d.shared and public.sysfit_rank_index(d.rank)>=5
     and exists(select from public.progression_state where user_id=auth.uid() and public.sysfit_rank_index(rank)>=5)
   group by d.id,d.name,d.rank,d.level,d.streak_days
 ), ranked as materialized (
   select scores.*,
     row_number() over(order by rank_order desc,level desc,id) rank_place,
     row_number() over(order by streak_days desc,level desc,id) streak_place,
     case when average_sqs is not null then row_number() over(order by average_sqs desc nulls last,level desc,id) end sqs_place
   from scores
 )
 select * from ranked where not public.social_blocked(id);

notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.6 integrity installed' as result;
