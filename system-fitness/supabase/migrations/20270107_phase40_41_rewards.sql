begin;
-- Keep pinned rewards separate from paid inventory and the existing visibility opt-in.
create table public.trophy_display(
  hunter uuid primary key references public.profiles(id) on delete cascade,
  pins text[] not null default '{}'
);
alter table public.trophy_display enable row level security;
revoke all on public.trophy_display from public,anon,authenticated;

create function public.hunter_collection() returns jsonb language sql stable security definer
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
    from wins w join arena_runs a on a.raid_clan=w.raid_clan and a.mode='raid' and a.passed
      and a.period between w.monday and w.monday+6
    group by w.monday,w.raid_clan
    having count(distinct a.user_id)>=2 and raid_steps(array_agg(a.boss_phase))=3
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
    union select 'rival' from arena_duels where ranked and not cancelled and
      ((host=auth.uid() and host_score>guest_score) or (guest=auth.uid() and guest_score>host_score))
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

create function public.pin_trophies(payload jsonb) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
declare items jsonb:=payload->'items'; chosen text[]; earned jsonb;
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>3 then
    raise exception 'Choose up to three trophies'; end if;
  chosen:=array(select jsonb_array_elements_text(items));
  earned:=hunter_collection()->'earned';
  if cardinality(chosen)<>(select count(distinct item) from unnest(chosen) item)
    or not (earned ?& chosen) then raise exception 'Choose distinct earned trophies'; end if;
  insert into trophy_display(hunter,pins) values(auth.uid(),chosen)
    on conflict(hunter) do update set pins=excluded.pins;
end $$;

create or replace view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit,coalesce(t.pins,'{}') as pins from public.hunter_directory d
    join public.training_preferences p on p.user_id=d.id
    left join public.trophy_display t on t.hunter=d.id
    where p.showcase and not social_blocked(d.id);
-- Count titles by private hunter ID, even when two names match. Only expose visible champions.
create or replace function public.podium_record() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with past as materialized (
    select * from season_places where season<to_char(timezone('Asia/Manila',now()),'YYYY-MM') and place<=3
  ), champions as (
    select *,count(*) over(partition by hunter,division) titles from past where place=1
  )
  select jsonb_build_object(
    'division',(select division from season_scores where hunter=auth.uid() and season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),
    'podiums',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'place',place,'clears',clears)
      order by season desc) from past where hunter=auth.uid()),'[]'),
    'champions',coalesce((select jsonb_agg(jsonb_build_object('month',season,'division',division,'name',p.name,'clears',clears,'titles',titles)
      order by season desc,division,p.name) from champions join profiles p on p.id=hunter
      where arena_visible(hunter) and not social_blocked(hunter)),'[]')
  )
$$;

alter function public.arena_journal() rename to arena_journal_v39;
revoke execute on function public.arena_journal_v39() from public,anon,authenticated;
create function public.arena_journal() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  select arena_journal_v39()||jsonb_build_object('collection',hunter_collection())
$$;
revoke execute on function public.arena_journal(),public.hunter_collection(),public.pin_trophies(jsonb) from public,anon,authenticated;
grant execute on function public.arena_journal(),public.pin_trophies(jsonb) to authenticated;
commit;
