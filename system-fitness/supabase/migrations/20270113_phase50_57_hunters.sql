-- SYSFIT after phase 49. Run as one transaction. Shared catalogs and player records stay intact.
begin;
set local lock_timeout='5s';
do $preflight$
begin
  if to_regprocedure('public.rune_recall(jsonb)') is null then
    raise exception 'Apply phase 49 before installing SYSFIT 1.0.5';
  end if;
  if to_regclass('public.hunter_milestones') is not null then
    raise exception 'SYSFIT 1.0.5 already detected. Review the installed version before retrying.';
  end if;
end $preflight$;

-- Retire only the starter roster from phase 14. Never count a placeholder as a participant.
delete from public.clan_members where user_id is null and (clan_id,display_name) in
 (('c1','Vex'),('c1','Kael'),('c1','Mira'),('c1','Rook'),('c1','Ember'),
  ('c2','Mira'),('c2','Sola'),('c2','Nova'),('c2','Lune'),
  ('c3','Kael'),('c3','Vex'),('c3','Kestrel'),('c3','Taro'));
update public.clans set leader_name='Community',membership='open',
 description=case when id='c3' then 'Open training clan for Arena competitors.' else description end
 where id in ('c1','c2','c3') and leader_user_id is null;
-- Callsigns are not unique. Membership is unique by account.
drop index if exists public.idx_clan_members_display_unique;
alter table public.clans add column hall_style smallint not null default 0 check(hall_style between 0 and 3);
create index clan_training_history on public.clan_training_days(team,day);
create table public.clan_applications(
 applicant uuid primary key references public.profiles on delete cascade,
 team text not null references public.clans on delete cascade,
 requested timestamptz not null default now()
);
alter table public.clan_applications enable row level security;
revoke all on public.clan_applications from public,anon,authenticated;

create function public.check_roster() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.user_id is null then raise exception 'A player account is required'; end if;
  perform 1 from clans where id=new.clan_id for update;
  if (select count(user_id) from clan_members where clan_id=new.clan_id)>=30 then raise exception 'Clan is full'; end if;
  delete from clan_applications where applicant=new.user_id;
  return new;
end $$;
create trigger roster_check before insert on public.clan_members for each row execute function public.check_roster();

create function public.clan_office(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 me uuid:=auth.uid(); op text:=payload->>'action'; target uuid:=(payload->>'target')::uuid;
 team_id text:=payload->>'team'; c clans%rowtype; hunter_name text; tier text;
 owner boolean; monday date:=date_trunc('week',timezone('Asia/Manila',now()))::date;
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
   if (payload->>'style')::int not between 0 and 3 or (select count(*) from clan_training_days where team=team_id)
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
 return jsonb_build_object(
   'style',c.hall_style,'lifetime',(select count(*) from clan_training_days where team=team_id),
   'pending',(select team from clan_applications where applicant=me),
   'requests',case when owner then coalesce((select jsonb_agg(jsonb_build_object('id',applicant,'name',p.name,'rank',s.rank) order by requested)
     from clan_applications a join profiles p on p.id=a.applicant join progression_state s on s.user_id=a.applicant
     where team=team_id and not social_blocked(applicant)),'[]') else '[]'::jsonb end,
   'days',(select count(*) from clan_training_days where team=team_id and day between monday and monday+6),
   'hunters',(select count(distinct hunter) from clan_training_days where team=team_id and day between monday and monday+6),
   'mine',(select count(*) from clan_training_days where team=team_id and hunter=me and day between monday and monday+6));
end $$;

-- Return bounded, consistently ordered results, including the caller's position outside the top 100.
create function public.hunter_standings(period_key text) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with people as (
   select id,name,rank,level,xp,strength,speed,stamina,discipline from hunter_directory
   where period_key='all-time' or (period_key='by-rank' and rank=(select rank from progression_state where user_id=auth.uid()))
 ), totals as (
   select l, sum(sysfit_xp_for_level(l)) over(order by l rows between unbounded preceding and 1 preceding) prior
   from generate_series(1,(select max(level) from people)) l
 ), scores as (
   select id,name,rank,coalesce(prior,0)+xp+strength*8+speed*6+stamina*7+discipline*5 score
   from people join totals on l=level
   union all select id,name,rank,score from weekly_hunter_scores where period_key='weekly'
 ), ordered as (select *,row_number() over(order by score desc,id) place from scores)
 select coalesce(jsonb_agg(jsonb_build_object('userId',id,'name',name,'hunterRank',rank,'rank',place,'score',score,'isCurrentUser',id=auth.uid())
   order by place),'[]') from ordered where (place<=100 or id=auth.uid()) and exists(select from progression_state where user_id=auth.uid() and sysfit_rank_index(rank)>=3)
$$;

create index chat_history_order on public.chat_messages(channel_type,channel_id,created_at desc,id desc);
create function public.chat_history(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(to_jsonb(m) order by created_at,id),'[]') from (
   select id,channel_type,channel_id,sender_id,sender_name,sender_rank,message,created_at from chat_messages
   where channel_type=payload->>'type' and channel_id=payload->>'channel'
    and (payload->>'before' is null or (created_at,id)<((payload->>'before')::timestamptz,(payload->>'id')::uuid))
   order by created_at desc,id desc limit 50
 ) m
$$;

-- expected_owner protects against account switching. Only the session determines who gets deleted.
create function public.remove_my_account(confirmation text,expected_owner uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare me uuid:=auth.uid(); paths jsonb;
begin
 if me is distinct from expected_owner or confirmation is null or confirmation not in ('preview','DELETE') or me is null or not exists(
   select from auth.sessions where user_id=me and id=(auth.jwt()->>'session_id')::uuid
    and created_at>=now()-interval '10 minutes') then raise exception 'Log out and sign back in within 10 minutes before deleting your account.'; end if;
 perform 1 from profiles where id=me for update;
 if not found then raise exception 'Profile unavailable'; end if;
 if exists(select from clans where leader_user_id=me) then raise exception 'Transfer leadership or disband your clan first.'; end if;
 select coalesce(jsonb_agg(name),'[]') into paths from storage.objects where bucket_id='avatars' and split_part(name,'/',1)=me::text;
 if confirmation='preview' then return paths; end if;
 if jsonb_array_length(paths)>0 then raise exception 'Remove remaining avatars first.'; end if;
 delete from clan_members where user_id=me;
 delete from auth.users where id=me;
 if not found or exists(select from profiles where id=me) then raise exception 'Account deletion failed'; end if;
 return 'true'::jsonb;
end $$;

-- Claims share the same row lock as wallet writes. A retry can never issue another reward.
create table public.hunter_milestones(
 hunter uuid references public.profiles on delete cascade,
 badge text, earned_at timestamptz not null default now(), primary key(hunter,badge)
);
alter table public.hunter_milestones enable row level security;
revoke all on public.hunter_milestones from public,anon,authenticated;
create function public.hunter_path(claim_key text default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
 month_id text:=to_char(today,'YYYY-MM'); monday date:=date_trunc('week',today)::date;
 points int; tasks jsonb; picked jsonb; days int; my_team text; members int; personal int;
begin
 perform 1 from progression_state where user_id=me for update;
 if not found then raise exception 'Profile unavailable'; end if;
 select coalesce((select clears from season_scores where hunter=me and season=month_id),0) into points;
 select clan_id into my_team from clan_members where user_id=me;
 select count(*),count(distinct hunter),count(*) filter(where hunter=me) into days,members,personal
   from clan_training_days where team=my_team
   and day between monday and monday+6;
 with steps(k,n,g,gold,tokens,iron,seq) as (values
   ('awaken',(select count(*) from profiles where id=me and onboarding_completed_at is not null),1,0,0,0,1),
   ('first',(select count(*) from session_runs where user_id=me and blocks_done=total_blocks and total_blocks>0),1,100,0,0,2),
   ('promote',(select count(*) from arena_runs where user_id=me and passed and mode='rank'),1,0,1,0,3),
   ('team',(select count(*) from clan_members where user_id=me),1,0,0,2,4),
   ('trials',(select count(distinct period) from arena_runs where user_id=me and passed and mode='daily'),3,0,2,0,5),
   ('duel',(select count(*) from arena_duels where me in(host,guest) and guest is not null and not cancelled and ends_at<=now()),1,50,0,0,6),
   ('ascend',(select count(*) from arena_runs where user_id=me and passed and mode='rank' and sysfit_rank_index(target)>=2),1,0,3,0,7),
   ('season-'||month_id||'-1',points,3,50,0,0,8),
   ('season-'||month_id||'-2',points,8,0,1,2,9),
   ('season-'||month_id||'-3',points,16,0,3,5,10),
   ('hall-'||monday,case when members>=2 and personal>0 then days else least(days,5) end,6,0,0,3,11)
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

-- Existing opt-in card visibility and block rules also govern the most recent season crest.
create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit,coalesce(t.pins,'{}') as pins, coalesce(k.pieces,'[]') as kit,
    (select max(badge) from public.hunter_milestones where hunter=d.id and badge like 'season-%') as crest
    from public.hunter_directory d join public.training_preferences p on p.user_id=d.id
    left join public.trophy_display t on t.hunter=d.id
    left join public.worn_kit k on k.hunter=d.id
    where p.showcase and not social_blocked(d.id);

create function public.performance_record() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with samples as (
   select movement,score,finished_at from movement_checks where user_id=auth.uid() and score is not null and finished_at is not null
 ), stats as (
   select movement,(array_agg(score order by finished_at))[1] baseline,
     (array_agg(score order by finished_at desc))[1] latest,max(score) best,count(*) checks,
     max(score) filter(where finished_at>=date_trunc('month',timezone('Asia/Manila',now())) at time zone 'Asia/Manila') month_best,
     max(score) filter(where finished_at>= (date_trunc('month',timezone('Asia/Manila',now()))-interval '1 month') at time zone 'Asia/Manila'
       and finished_at<date_trunc('month',timezone('Asia/Manila',now())) at time zone 'Asia/Manila') previous_best
     from samples group by movement
 )
 select coalesce(jsonb_object_agg(movement,to_jsonb(stats)),'{}') from stats
$$;
revoke execute on function public.check_roster() from public,anon,authenticated;
revoke execute on function public.clan_office(jsonb),public.hunter_standings(text),public.chat_history(jsonb),
 public.remove_my_account(text,uuid),public.hunter_path(text),public.performance_record() from public,anon;
grant execute on function public.clan_office(jsonb),public.hunter_standings(text),public.chat_history(jsonb),
 public.remove_my_account(text,uuid),public.hunter_path(text),public.performance_record() to authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT 1.0.5 installed' as result;
