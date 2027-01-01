-- Phase 94. Preserve existing Hunter Tokens, gear prices and purchase history.
-- Each source can pay once per hunter per Monday-based week in UTC+8.
begin;
set local lock_timeout='5s';

create table public.hunter_token_awards (
  hunter uuid not null references public.profiles(id) on delete cascade,
  week_of date not null default date_trunc('week',timezone('Asia/Manila',now()))::date,
  source text not null check(source in ('dungeon','raid','pvp')),
  event_id uuid not null,
  primary key(hunter,week_of,source),
  unique(hunter,source,event_id)
);
alter table public.hunter_token_awards enable row level security;
revoke all on public.hunter_token_awards from public,anon,authenticated;

-- Receipts for the signed-in hunter only. No client RPC can claim a Token.
create function public.weekly_tokens() returns jsonb language sql stable security definer
  set search_path=public,pg_temp as $$
  select coalesce(jsonb_object_agg(source,event_id),'{}'::jsonb)
  from hunter_token_awards where hunter=auth.uid()
    and week_of=date_trunc('week',timezone('Asia/Manila',now()))::date
$$;
revoke execute on function public.weekly_tokens() from public,anon;
grant execute on function public.weekly_tokens() to authenticated;

create function public.award_hunter_token() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid; event uuid; activity text; note text;
begin
  if tg_table_name='dungeon_state' then
    -- Only the final boss transition on a rewarded key, at least Rank D.
    if old.fight->>'status' is distinct from 'active' or new.fight->>'status' is distinct from 'won'
      or coalesce((new.fight->>'loot')::int,0)<=0 then return null; end if;
    player:=new.hunter; event:=(new.fight->>'nonce')::uuid;
    if not exists(select from progression_state where user_id=player
       and (new.fight->>'tier')::int>=greatest(1,sysfit_rank_index(rank))) then return null; end if;
    activity:='dungeon'; note:='Dungeon Gates';
  elsif tg_table_name='arena_runs' then
    if new.mode<>'raid' or new.raid_clan is null or old.passed is true or new.passed is not true
      or new.finished_at is null then return null; end if;
    player:=new.user_id; event:=new.id; activity:='raid'; note:='Clan boss raid';
  elsif tg_table_name='pvp_rooms' then
    -- Paid games may have their champion cleared during settlement. Free
    -- games need two actual competitors too. Ignore bots and invite rooms.
    if new.status<>'finished' or new.champion is null or not new.matchmaking
       or (new.paid and not new.settled) or (old.status='finished' and (not new.paid or old.settled))
       or exists(select from pvp_seats where room=new.id and bot)
       or (select count(*) from pvp_seats where room=new.id and played and not withdrawn and hunter is not null)<2
       then return null; end if;
    select s.hunter into player from pvp_seats s join progression_state p on p.user_id=s.hunter
      where s.room=new.id and s.seat=new.champion and s.played and not s.withdrawn
        and sysfit_rank_index(p.rank)>=sysfit_rank_index('A');
    event:=new.id; activity:='pvp'; note:='Public PvP victory';
  end if;
  if player is null or event is null then return null; end if;
  insert into hunter_token_awards(hunter,source,event_id) values(player,activity,event) on conflict do nothing;
  if found then
    perform set_config('sysfit.reason',note||' · Weekly Token',true);
    update progression_state set hunter_tokens=hunter_tokens+1 where user_id=player;
  end if;
  return null;
end $$;
revoke execute on function public.award_hunter_token() from public,anon,authenticated;
create trigger dungeon_token after update of fight on public.dungeon_state
  for each row when (new.fight->>'status'='won') execute function public.award_hunter_token();
create trigger raid_token after update of passed on public.arena_runs
  for each row when (new.mode='raid' and new.passed) execute function public.award_hunter_token();
create trigger pvp_token after update of status,settled on public.pvp_rooms
  for each row when (new.status='finished') execute function public.award_hunter_token();

-- Preserve milestone progress. Replace outstanding milestone Token rewards
-- with 50 Gold apiece. Trial Gold, rank promotions and raid Iron are unchanged.
CREATE OR REPLACE FUNCTION public.hunter_path(claim_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
   ('promote',(select count(*) from arena_runs where user_id=me and passed and mode='rank'),1,50,0,0,3),
   ('team',(select count(*) from clan_members where user_id=me),1,0,0,2,4),
   ('trials',(select count(distinct period) from arena_runs where user_id=me and passed and mode='daily'),3,100,0,0,5),
   ('duel',(select count(*) from duel_credits where hunter=me and scored),1,50,0,0,6),
   ('ascend',(select count(*) from arena_runs where user_id=me and passed and mode='rank' and sysfit_rank_index(target)>=2),1,150,0,0,7),
   ('season-'||month_id||'-1',points,3,50,0,0,8),
   ('season-'||month_id||'-2',points,8,50,0,2,9),
   ('season-'||month_id||'-3',points,16,150,0,5,10),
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
     update progression_state set coins=coins+(picked->>'gold')::int,
       iron_fragments=iron_fragments+(picked->>'iron')::int where user_id=me;
     perform set_config('sysfit.reason','',true);
   end if;
   return hunter_path(null);
 end if;
 return jsonb_build_object('tasks',tasks,'season',month_id,'points',points,
   'collection',coalesce((select jsonb_agg(badge order by earned_at desc) from hunter_milestones
     where hunter=me and badge like 'season-%'),'[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.submit_stage_v27(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      perform set_config('sysfit.reason','Promotion to '||run.target,true);
      update progression_state set rank=run.target,coins=coins+(array[250,350,500,650,800,1000,1200,1500])[sysfit_rank_index(run.target)] where user_id=hunter;
    elsif cleared then
      perform set_config('sysfit.reason',initcap(run.mode)||' clear',true);
      update progression_state set iron_fragments=iron_fragments+case when run.mode='raid' then 2 else 0 end,
        coins=coins+case run.mode when 'daily' then 25 when 'raid' then 40 when 'survival' then 50 else 150 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set goals=run.goals,movements=run.movements,overtime=run.overtime,
    results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $function$;
revoke execute on function public.submit_stage_v27(jsonb) from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
