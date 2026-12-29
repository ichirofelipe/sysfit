begin;

-- Preserve attempted work separately from the number of sets that met their target.
alter table public.session_blocks add column completed_seconds integer,
  add column set_amounts integer[];
alter function public.finalize_session_run(jsonb) rename to finalize_session_v27;
revoke execute on function public.finalize_session_v27(jsonb) from public,anon,authenticated;

create function public.finalize_session_run(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); result jsonb; b jsonb; normalized jsonb:='[]';
  amounts int[]; dose int; volume int; full_sets int; timed boolean;
  total_seconds int:=0; earned int:=0; idx int:=0;
begin
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 32
    then raise exception 'Missing workout blocks'; end if;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    if (b->>'blockIndex')::int is distinct from idx or jsonb_typeof(b->'setAmounts') is distinct from 'array'
       or jsonb_array_length(b->'setAmounts')>20 then raise exception 'Update the app to record sets'; end if;
    amounts:=array(select value::int from jsonb_array_elements_text(b->'setAmounts'));
    timed:=(b->>'targetReps') !~ '^[0-9]+$';
    if timed then
      select sum(m[1]::int * case when lower(m[2])='min' then 60 else 1 end)
        into dose from regexp_matches(b->>'targetReps','([0-9]+)\s*(min|s)\M','gi') m;
    else dose:=(b->>'targetReps')::int; end if;
    if dose is null or dose not between 1 and 7200 or cardinality(amounts) is distinct from (b->>'completedSets')::int
      or cardinality(amounts)>(b->>'targetSets')::int
      or exists(select from unnest(amounts) n where n is null or n not between 0 and dose)
      then raise exception 'Invalid set measurements'; end if;
    select coalesce(sum(n),0),count(*) filter(where n=dose) into volume,full_sets from unnest(amounts) n;
    if (b->>'completedReps')::int is distinct from (case when timed then 0 else volume end)
       or coalesce((b->>'completedSeconds')::int,0)<>(case when timed then volume else 0 end)
       or (b->>'done')::boolean is distinct from (full_sets=(b->>'targetSets')::int)
      then raise exception 'Set totals do not match workout'; end if;
    if timed then total_seconds:=total_seconds+volume; end if;
    earned:=earned+28*full_sets;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets));
    idx:=idx+1;
  end loop;
  if total_seconds>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then raise exception 'Timer exceeds workout duration'; end if;
  result:=finalize_session_v27(jsonb_set(jsonb_set(payload,'{blocks}',normalized),'{session,baseXp}',to_jsonb(earned)));
  update session_blocks s set completed_seconds=coalesce((entry->>'completedSeconds')::int,0),
    set_amounts=array(select value::int from jsonb_array_elements_text(entry->'setAmounts'))
    from jsonb_array_elements(payload->'blocks') entry
    where s.session_run_id=(result->>'sessionRunId')::uuid and s.block_index=(entry->>'blockIndex')::int;
  return result;
end $$;

-- Each camera run starts with three short position cues issued by the database.
-- Check the sampled wrist height relative to the shoulder, in torso lengths.
alter table public.arena_runs add column cues text[], add column presence_at timestamptz;
create function public.issue_presence_cues() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  new.cues:=array(select pose from unnest(array['up','level','down']) pose order by random());
  return new;
end $$;
create trigger issue_presence before insert on public.arena_runs for each row execute function public.issue_presence_cues();

create function public.confirm_presence(payload jsonb) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; packet jsonb; point jsonb; idx int:=0; last_ms int:=-1; ms int; height int; first_ms int;
begin
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.finished_at is not null or r.cues is null or r.presence_at is not null
    or clock_timestamp()>r.started_at+interval '45 seconds'
    or jsonb_array_length(payload->'samples') is distinct from 3 then raise exception 'Restart the camera check'; end if;
  for packet in select value from jsonb_array_elements(payload->'samples') loop
    idx:=idx+1;
    if jsonb_array_length(packet) not between 3 and 12 then raise exception 'Hold the requested position'; end if;
    first_ms:=(packet->0->>0)::int;
    for point in select value from jsonb_array_elements(packet) loop
      ms:=(point->>0)::int; height:=(point->>1)::int;
      if ms is null or height is null or ms<0 or ms<=last_ms or (ms<>first_ms and ms-last_ms not between 75 and 500)
        or not (case r.cues[idx] when 'up' then height between 35 and 250
          when 'level' then abs(height)<=22 else height between -250 and -35 end)
        then raise exception 'Position check failed'; end if;
      last_ms:=ms;
    end loop;
    if ms-first_ms<450 then raise exception 'Hold the requested position'; end if;
  end loop;
  if ms>extract(epoch from clock_timestamp()-r.started_at)*1000+250 then raise exception 'Check timing mismatch'; end if;
  update arena_runs set presence_at=clock_timestamp(),ready_at=clock_timestamp() where id=r.id;
  return true;
end $$;

-- Keep only a digest of the submitted movement trace. An acknowledged retry is idempotent.
create table public.stage_traces (
  fingerprint text primary key, run_id uuid not null references public.arena_runs(id) on delete cascade
);
alter table public.stage_traces enable row level security;
revoke all on public.stage_traces from public,anon,authenticated;
alter function public.submit_arena_stage(jsonb) rename to submit_stage_v27;
revoke execute on function public.submit_stage_v27(jsonb) from public,anon,authenticated;
create function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if idx<=cardinality(r.results) then return submit_stage_v27(payload); end if;
  if coalesce((payload#>>'{frames,0,0}')::int,901)>900 then raise exception 'Camera tracking started too late'; end if;
  result:=submit_stage_v27(payload);
  if (result->'results'->>(idx-1))::int>=r.goals[idx] then
    insert into stage_traces(fingerprint,run_id) values(md5((payload->'frames')::text),r.id)
      on conflict do nothing;
    if not found then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  end if;
  return result;
end $$;
revoke execute on function public.finalize_session_run(jsonb),public.confirm_presence(jsonb),public.submit_arena_stage(jsonb) from public,anon;
grant execute on function public.finalize_session_run(jsonb),public.confirm_presence(jsonb),public.submit_arena_stage(jsonb) to authenticated;

-- Blocking hides feed content and chat in both directions and removes mutual follows.
create table public.hunter_blocks(
  owner_id uuid not null references profiles(id) on delete cascade,
  blocked_id uuid not null references profiles(id) on delete cascade,
  primary key(owner_id,blocked_id), check(owner_id<>blocked_id)
);
create table public.community_reports(
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references profiles(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete cascade,
  kind text not null check(kind in ('post','comment','message')),
  content_id uuid not null, reason text not null check(reason in ('Spam','Harassment','Inappropriate content','Other')),
  excerpt text not null, created_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','removed','dismissed')),
  unique(reporter,kind,content_id)
);
alter table public.hunter_blocks enable row level security;
alter table public.community_reports enable row level security;
revoke all on public.hunter_blocks,public.community_reports from public,anon,authenticated;

create function public.social_blocked(other uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select from hunter_blocks
    where (owner_id=auth.uid() and blocked_id=other) or (blocked_id=auth.uid() and owner_id=other))
$$;
create function public.blocked_hunters() returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name),'[]')
  from hunter_blocks b join profiles p on p.id=b.blocked_id where b.owner_id=auth.uid()
$$;

create policy posts_visible on public.feed_posts as restrictive for select to authenticated
  using (not public.social_blocked(user_id));
create policy discussion_visible on public.feed_comments as restrictive for select to authenticated
  using (not public.social_blocked(user_id) and exists(select from public.feed_posts p where p.id::text=post_id));
create policy discussion_allowed on public.feed_comments as restrictive for insert to authenticated
  with check (exists(select from public.feed_posts p where p.id::text=post_id));
create policy messages_visible on public.chat_messages as restrictive for select to authenticated
  using (not public.social_blocked(sender_id));
create policy follow_allowed on public.social_follows as restrictive for insert to authenticated
  with check(not public.social_blocked(following_user_id));
create policy reactions_allowed on public.feed_reactions as restrictive for insert to authenticated
  with check(exists(select from public.feed_posts p where p.id=post_id));
create policy reactions_visible on public.feed_reactions as restrictive for select to authenticated
  using (not public.social_blocked(user_id) and exists(select from public.feed_posts p where p.id=post_id));

create or replace view public.hunter_directory with (security_barrier=true) as
  select p.id,p.id as user_id,p.name,p.avatar_url,p.display_mode,
    ps.rank,ps.level,ps.xp,ps.strength,ps.speed,ps.stamina,ps.discipline,ps.streak_days,t.tier
  from public.profiles p join public.progression_state ps on ps.user_id=p.id
    join public.trust_badge_state t on t.user_id=p.id
  where p.id=auth.uid() or (
    p.share_game_stats and ps.rank <> 'E' and p.onboarding_completed_at is not null
    and exists (select from public.progression_state viewer where viewer.user_id=auth.uid() and viewer.rank <> 'E')
    and not public.social_blocked(p.id)
    and not exists (select from public.skill_equips where user_id=p.id and skill_id='stealth'));

-- Legacy post_id is text. Keep the foreign key for future replies while tolerating old orphan rows.
alter table public.feed_comments add column parent_post uuid generated always as (case when post_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then post_id::uuid end) stored;
alter table public.feed_comments add constraint comments_parent foreign key(parent_post)
  references public.feed_posts(id) on delete cascade not valid;

create function public.moderate_content(payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid:=auth.uid(); target uuid:=(payload->>'id')::uuid; author uuid;
  action text:=payload->>'action'; kind text:=payload->>'kind'; body text;
begin
  if actor is null or target is null then raise exception 'Missing user or content'; end if;
  if action='unblock' then
    delete from hunter_blocks where owner_id=actor and blocked_id=target;
    return;
  end if;
  if action='block' then
    insert into hunter_blocks values(actor,target) on conflict do nothing;
    delete from social_follows where (follower_user_id=actor and following_user_id=target)
      or (follower_user_id=target and following_user_id=actor);
    return;
  end if;
  if kind='post' then
    select user_id,content into author,body from feed_posts where id=target;
  elsif kind='comment' then
    select c.user_id,c.text into author,body from feed_comments c join feed_posts p on c.post_id=p.id::text
      where c.id=target and (c.user_id=actor or not social_blocked(p.user_id));
  elsif kind='message' then
    select sender_id,message into author,body from chat_messages where id=target
      and (sender_id=actor or can_use_chat(channel_type,channel_id));
  end if;
  if author is null or social_blocked(author) then raise exception 'Content unavailable'; end if;
  if action='delete' and author=actor then
    if kind='post' then delete from feed_posts where id=target and user_id=actor;
    elsif kind='comment' then delete from feed_comments where id=target and user_id=actor;
    else delete from chat_messages where id=target and sender_id=actor; end if;
  elsif action='report' and author<>actor then
    insert into community_reports(reporter,author_id,kind,content_id,reason,excerpt)
      values(actor,author,kind,target,payload->>'reason',left(body,2000))
      on conflict do nothing;
  else raise exception 'Action unavailable'; end if;
end $$;
revoke execute on function public.social_blocked(uuid), public.blocked_hunters(),public.moderate_content(jsonb) from public,anon;
grant execute on function public.social_blocked(uuid), public.blocked_hunters(),public.moderate_content(jsonb) to authenticated;

-- A database administrator can triage the queue without exposing reports in the player API.
create function public.review_community_report(report_id uuid,remove_content boolean)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare r community_reports%rowtype;
begin
  select * into r from community_reports where id=report_id and status='pending' for update;
  if not found or remove_content is null then raise exception 'No pending decision'; end if;
  if remove_content then
    if r.kind='post' then delete from feed_posts where id=r.content_id and user_id=r.author_id;
    elsif r.kind='comment' then delete from feed_comments where id=r.content_id and user_id=r.author_id;
    else delete from chat_messages where id=r.content_id and sender_id=r.author_id; end if;
    update community_reports set status='removed' where kind=r.kind and content_id=r.content_id and status='pending';
  else
    update community_reports set status='dismissed' where id=r.id;
  end if;
end $$;
revoke execute on function public.review_community_report(uuid,boolean) from public,anon,authenticated;
commit;
