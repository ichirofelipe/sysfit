begin;
alter table public.training_preferences drop constraint training_preferences_hunter_art_check,
  add constraint training_preferences_hunter_art_check check(hunter_art in ('male','female','silver','ember')),
  add column showcase boolean not null default false;
create or replace function public.set_hunter_art(art text) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if art is null or art not in ('male','female','silver','ember') then raise exception 'Unknown hunter artwork'; end if;
  insert into training_preferences(user_id,hunter_art) values(auth.uid(),art)
    on conflict(user_id) do update set hunter_art=excluded.hunter_art;
end $$;
create function public.set_showcase(enabled boolean) returns void language sql security definer
set search_path=public,pg_temp as $$
  insert into training_preferences(user_id,showcase) values(auth.uid(),enabled)
    on conflict(user_id) do update set showcase=excluded.showcase;
$$;
-- Keep the existing directory consent, rank and Stealth checks. Never infer a public portrait from sex.
create view public.hunter_styles with (security_barrier=true) as
  select d.id,p.hunter_art,p.outfit from public.hunter_directory d
    join public.training_preferences p on p.user_id=d.id where p.showcase;
revoke all on public.hunter_styles from public,anon,authenticated;
grant select on public.hunter_styles to authenticated;

alter table public.feed_posts add column milestone text;
-- The client provides an owned run ID. Only persist the display label.
create function public.check_milestone() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare label text;
begin
  if tg_op='UPDATE' then
    if new.milestone is distinct from old.milestone or new.user_id<>old.user_id then raise exception 'Immutable achievement'; end if;
    return new;
  end if;
  if new.milestone is null then return new; end if;
  if auth.uid() is distinct from new.user_id or not exists(select from progression_state where user_id=auth.uid() and rank<>'E')
    then raise exception 'Community unavailable'; end if;
  select case when mode='rank' then 'Rank '||target else target||' challenge' end into label
    from arena_runs where id=new.milestone::uuid and user_id=auth.uid() and passed;
  if label is null and exists(select from session_runs where id=new.milestone::uuid and user_id=auth.uid()
    and blocks_done=total_blocks and blocks_done>0) then label:='Workout complete'; end if;
  if label is null then raise exception 'No completed result found'; end if;
  new.milestone:=label;
  return new;
end $$;
create trigger validate_milestone before insert or update on public.feed_posts for each row execute function public.check_milestone();

create function public.check_sticker() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare body text;
begin
  body:=case when tg_table_name='chat_messages' then to_jsonb(new)->>'message' else to_jsonb(new)->>'text' end;
  if body ~ '^:em-[a-z]+:$' and not exists(select from premium_item_ownership
    where user_id=auth.uid() and item_id=trim(both ':' from body)) then raise exception 'Unlock this emote first'; end if;
  return new;
end $$;
create trigger validate_sticker before insert or update of message on public.chat_messages for each row execute function public.check_sticker();
create trigger validate_reaction before insert or update of text on public.feed_comments for each row execute function public.check_sticker();

alter table public.clans add column emblem int check(emblem between 4 and 11);
create function public.set_clan_emblem(icon int) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  update clans set emblem=icon where leader_user_id=auth.uid();
  if not found then raise exception 'Only the clan leader can choose the emblem'; end if;
end $$;
revoke execute on function public.set_showcase(boolean), public.set_clan_emblem(int) from public,anon;
grant execute on function public.set_showcase(boolean), public.set_clan_emblem(int) to authenticated;
-- Change order only. Preserve the goal attached to each movement and the original receipt rules.
create function public.arrange_arena_stages() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare rotation int;
begin
  rotation:=case when new.mode='weekly' then ((new.period-date '2020-01-06')/7)%3
                 when new.target in ('C','S') then 1 when new.target in ('A','SS') then 2 else 0 end;
  if rotation>0 then
    new.movements:=new.movements[rotation+1:3] || new.movements[1:rotation];
    new.goals:=new.goals[rotation+1:3] || new.goals[1:rotation];
  end if;
  return new;
end $$;
create trigger order_arena_stages before insert on public.arena_runs for each row
  when (cardinality(new.movements)=3) execute function public.arrange_arena_stages();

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
    where r.passed and not exists(select from skill_equips where user_id=p.id and skill_id='stealth')
    group by p.id,p.name order by clears desc,p.name,p.id limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(scores)-'id' order by clears desc,name,id),'[]') from scores
$$;
commit;
