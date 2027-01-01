-- Phase 97. Reuse the existing private milestone receipts and wallet ledger.
-- Permanent achievements have separate keys from weekly and monthly rewards.
begin;
set local lock_timeout='5s';

create or replace function public.hunter_path(claim_key text default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid();
  today date:=timezone('Asia/Manila',now())::date;
  month_id text:=to_char(today,'YYYY-MM');
  monday date:=date_trunc('week',today)::date;
  points int; best_points int; days int; my_team text; members int; personal int;
  collection jsonb; tasks jsonb; picked jsonb; amounts jsonb;
  paid_gold int:=0; paid_tokens int:=0; paid_iron int:=0; paid_count int:=0;
begin
  -- Serialize single claims, bulk claims and purchases for this hunter.
  perform 1 from progression_state where user_id=me for update;
  if not found then raise exception 'Profile unavailable'; end if;
  perform close_duels(me);
  collection:=hunter_collection();
  select coalesce(max(clears) filter(where season=month_id),0),coalesce(max(clears),0)
    into points,best_points from season_scores where hunter=me;
  select clan_id into my_team from clan_members where user_id=me;
  select r.days,r.participants,r.mine into days,members,personal from team_training(my_team,monday,me) r;

  with clears as materialized (
    select mode,period,target,timezone('Asia/Manila',finished_at)::date as day
      from arena_runs where user_id=me and passed and finished_at is not null
  ), streaks as (
    select count(*) as length from (
      select day,day-(row_number() over(order by day))::int as start_group
      from (select distinct day from clears) d
    ) grouped group by start_group
  ), survival as (
    select coalesce(max(i),0) as best from arena_runs a,generate_subscripts(a.results,1) i
      where a.user_id=me and a.mode='survival' and a.finished_at is not null and a.results[i]>=a.goals[i]
  ), milestones(k,n,g,gold,tokens,iron,seq) as (values
    ('awaken',(select count(*) from profiles where id=me and onboarding_completed_at is not null),1,25,0,0,1),
    ('first',(select count(*) from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0),1,100,0,0,2),
    ('promote',(select count(*) from clears where mode='rank'),1,50,0,0,3),
    ('team',(select count(*) from clan_members where user_id=me),1,25,0,2,4),
    ('trials',(select count(distinct period) from clears where mode='daily'),3,100,0,0,5),
    ('duel',(select count(*) from duel_credits where hunter=me and scored),1,50,0,0,6),
    ('ascend',(select count(*) from clears where mode='rank' and sysfit_rank_index(target)>=2),1,150,0,0,7),
    ('weekly',(select count(*) from clears where mode='weekly'),1,50,0,0,8),
    ('clears',(select count(*) from clears),10,100,0,0,9),
    ('streak',greatest((select streak_days from progression_state where user_id=me),
      (select max(length) from streaks)),7,100,0,0,10),
    ('season-'||month_id||'-1',points,3,50,0,0,100),
    ('season-'||month_id||'-2',points,8,50,0,2,101),
    ('season-'||month_id||'-3',points,16,150,0,5,102),
    ('hall-'||monday,case when personal=0 then 0 when members<2 then least(days,5) else days end,6,0,0,3,103)
  ), prizes(id,g,gold,tokens) as (values
    ('rank-D',1,50,0),('rank-C',1,75,0),('rank-B',1,100,0),
    ('rank-A',1,150,1),('rank-S',1,200,1),('rank-SS',1,250,1),
    ('rank-SSS',1,300,1),('rank-Monarch',1,500,1),
    ('warden',1,100,0),('sovereign',1,100,0),('rival',1,75,0),
    ('endless-9',9,50,0),('endless-12',12,100,0),('endless-18',18,150,1),
    ('sprint',3,50,0),('season-4',4,50,0),('season-8',8,75,0),('season-12',12,100,0),
    ('podium-1',1,150,0),('podium-2',1,100,0),('podium-3',1,75,0),
    ('champ-strength',1,150,0),('champ-endurance',1,150,0),('champ-speed',1,150,0),
    ('champ-survival',1,150,0),('champ-overall',1,250,1),('prestige',3,200,1)
  ), steps as (
    select * from milestones
    union all
    -- Partial progress is for display only. Only an earned trophy can reach its goal.
    select 'trophy-'||id,case when (collection->'earned') ? id then g else least(g-1,
      case when id like 'endless-%' then survival.best
        when id like 'season-%' then best_points
        when id='sprint' then (collection->>'sprint')::int
        when id='prestige' then (collection->>'prestige')::int else 0 end) end,
      g,gold,tokens,0,20 from prizes cross join survival
    -- A beta starter skips the D exam. Keep any genuine exam trophy.
    where id<>'rank-D' or (collection->'earned') ? id
      or not exists(select from progression_state where user_id=me and beta_starter)
  )
  select jsonb_agg(jsonb_build_object('id',k,'count',least(n,g),'goal',g,
    'gold',gold,'tokens',tokens,'iron',iron,'claimed',m.badge is not null) order by seq,k)
    into tasks from steps left join hunter_milestones m on m.hunter=me and m.badge=k;

  if claim_key is not null then
    if claim_key<>'all-achievements' and not exists(
      select from jsonb_array_elements(tasks) t where t->>'id'=claim_key
        and ((t->>'claimed')::boolean or (t->>'count')::int>=(t->>'goal')::int)
    ) then raise exception 'Objective not yet complete'; end if;
    for picked in select value from jsonb_array_elements(tasks)
      where not (value->>'claimed')::boolean and (value->>'count')::int>=(value->>'goal')::int
        and (value->>'id'=claim_key or (claim_key='all-achievements'
          and value->>'id' not like 'season-%' and value->>'id' not like 'hall-%'))
    loop
      insert into hunter_milestones(hunter,badge) values(me,picked->>'id') on conflict do nothing;
      if found then
        paid_gold:=paid_gold+(picked->>'gold')::int;
        paid_tokens:=paid_tokens+(picked->>'tokens')::int;
        paid_iron:=paid_iron+(picked->>'iron')::int;
        paid_count:=paid_count+1;
      end if;
    end loop;
    if paid_count>0 then
      perform set_config('sysfit.reason',case when claim_key='all-achievements'
        then 'Achievement rewards ('||paid_count||')' else 'Milestone '||claim_key end,true);
      update progression_state set coins=coins+paid_gold,hunter_tokens=hunter_tokens+paid_tokens,
        iron_fragments=iron_fragments+paid_iron where user_id=me;
      select jsonb_agg(t.value||jsonb_build_object('claimed',m.badge is not null) order by t.ord)
        into tasks from jsonb_array_elements(tasks) with ordinality t(value,ord)
        left join hunter_milestones m on m.hunter=me and m.badge=t.value->>'id';
    end if;
  end if;
  select jsonb_build_object('gold',coins,'tokens',hunter_tokens,'iron',iron_fragments)
    into amounts from progression_state where user_id=me;
  return jsonb_build_object('tasks',tasks,'season',month_id,'points',points,'balance',amounts,
    'received',jsonb_build_object('count',paid_count,'gold',paid_gold,'tokens',paid_tokens,'iron',paid_iron),
    'collection',coalesce((select jsonb_agg(badge order by earned_at desc) from hunter_milestones
      where hunter=me and badge like 'season-%'),'[]'::jsonb));
end $$;
revoke execute on function public.hunter_path(text) from public,anon;
grant execute on function public.hunter_path(text) to authenticated;
notify pgrst,'reload schema';
commit;
