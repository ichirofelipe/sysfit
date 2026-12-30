-- Phase 84. Social rooms have their own seats, independent of PvP and the wallet.
begin;
set local lock_timeout='5s';

create table public.hunter_room_members (
  hunter uuid primary key references public.profiles on delete cascade,
  space text not null,
  session_id uuid not null unique default gen_random_uuid(),
  joined timestamptz not null default clock_timestamp(),
  seen timestamptz not null default clock_timestamp(),
  seat smallint check(seat between 1 and 6),
  unique(space,seat)
);
create index room_presence on public.hunter_room_members(space,seen);
create table public.hunter_room_staff (
  space text not null, hunter uuid references public.profiles on delete cascade,
  primary key(space,hunter)
);
create table public.hunter_room_limits (
  space text not null, hunter uuid references public.profiles on delete cascade,
  until_at timestamptz not null, removed boolean not null, primary key(space,hunter)
);
create table public.hunter_room_messages (
  id uuid primary key default gen_random_uuid(), space text not null,
  author uuid not null references public.profiles on delete cascade,
  text text not null check(char_length(trim(text)) between 1 and 500),
  sent timestamptz not null default clock_timestamp()
);
create index room_history on public.hunter_room_messages(space,sent desc,id desc);
create trigger room_sticker before insert on public.hunter_room_messages
  for each row execute function public.check_sticker();
create table public.hunter_room_reports (
  id uuid primary key default gen_random_uuid(), space text not null,
  reporter uuid not null references public.profiles on delete cascade,
  subject uuid not null references public.profiles on delete cascade,
  event_id uuid not null, excerpt text, reason text not null
    check(reason in ('Spam','Harassment','Inappropriate content','Other')),
  reported timestamptz not null default clock_timestamp(), reviewed_at timestamptz,
  unique(reporter,event_id)
);

alter table public.hunter_room_members enable row level security;
alter table public.hunter_room_staff enable row level security;
alter table public.hunter_room_limits enable row level security;
alter table public.hunter_room_messages enable row level security;
alter table public.hunter_room_reports enable row level security;
revoke all on public.hunter_room_members,public.hunter_room_staff,public.hunter_room_limits,
  public.hunter_room_messages,public.hunter_room_reports from public,anon,authenticated;

-- A block ends the blocker's shared session immediately, including from another screen.
create function public.clear_room_membership() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_table_name='hunter_blocks' then
    delete from hunter_room_members a using hunter_room_members b
      where a.hunter=new.owner_id and b.hunter=new.blocked_id and a.space=b.space;
  elsif tg_table_name='clan_members' then
    delete from hunter_room_members where hunter=old.user_id and space='clan-'||old.clan_id;
    delete from hunter_room_staff where hunter=old.user_id and space='clan-'||old.clan_id;
  elsif tg_table_name='clans' then
    delete from hunter_room_messages where space='clan-'||old.id;
    delete from hunter_room_limits where space='clan-'||old.id;
    delete from hunter_room_staff where space='clan-'||old.id;
    delete from hunter_room_members where space='clan-'||old.id;
  else
    delete from hunter_room_members where hunter=new.user_id;
  end if;
  return null;
end $$;
revoke execute on function public.clear_room_membership() from public,anon,authenticated;
create trigger room_block after insert on public.hunter_blocks for each row execute function public.clear_room_membership();
create trigger room_exit after delete or update of clan_id,user_id on public.clan_members for each row execute function public.clear_room_membership();
create trigger room_disband after delete on public.clans for each row execute function public.clear_room_membership();
create trigger room_rank after update of rank on public.progression_state for each row
  when (new.rank='E' and old.rank<>'E') execute function public.clear_room_membership();

create function public.hunter_room(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; kind text:=payload->>'scope';
  sid uuid:=(payload->>'session')::uuid; target uuid:=(payload->>'target')::uuid;
  msg uuid:=(payload->>'message')::uuid; team clans%rowtype; area text;
  mine hunter_room_members%rowtype; other hunter_room_members%rowtype;
  leader boolean; moderator boolean; protected boolean; position_no int;
  now_at timestamptz:=clock_timestamp(); cutoff timestamptz:=now_at-interval '30 seconds';
  roster jsonb; history jsonb; reason text; body text; blocked_until timestamptz;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again.'; end if;
  if cmd='leave' then
    delete from hunter_room_members where hunter=me and session_id=sid;
    return '{}'::jsonb;
  end if;
  if not exists(select from progression_state s join profiles p on p.id=s.user_id
      where s.user_id=me and s.rank<>'E' and p.onboarding_completed_at is not null)
    then raise exception 'Reach Rank D to enter Hunter Rooms.'; end if;
  select c.* into team from clans c join clan_members cm on cm.clan_id=c.id where cm.user_id=me for share of cm;
  if cmd='list' then
    return jsonb_build_object('public',(select count(*) from hunter_room_members where space='public' and seen>cutoff),
      'clan',case when team.id is not null then jsonb_build_object('name',team.name,'style',team.hall_style,
        'emblem',team.emblem,'count',(select count(*) from hunter_room_members where space='clan-'||team.id and seen>cutoff)) end);
  end if;
  area:=case kind when 'public' then 'public' when 'clan' then 'clan-'||team.id end;
  if area is null then raise exception 'Join a clan to enter its hall.'; end if;
  leader:=kind='clan' and coalesce(team.leader_user_id=me,false);
  moderator:=leader or exists(select from hunter_room_staff where space=area and hunter=me);

  -- Serialize changes to a single room. Heartbeats take only the caller's row lock.
  if cmd not in ('view','voice') then
    perform pg_advisory_xact_lock(8401,hashtext(area));
    delete from hunter_room_members where space=area and seen<=cutoff;
  end if;
  if cmd='join' then
    if exists(select from hunter_room_limits where space=area and hunter=me and removed and until_at>now_at)
      then raise exception 'You were removed. Try again in ten minutes.'; end if;
    if exists(select from hunter_room_members where space=area and social_blocked(hunter))
      then raise exception 'You cannot share a room with a blocked hunter.'; end if;
    if (select count(*) from hunter_room_members where space=area and hunter<>me)>=30
      then raise exception 'Room full. Try again when someone leaves.'; end if;
    insert into hunter_room_members(hunter,space) values(me,area)
      on conflict(hunter) do update set space=excluded.space,session_id=excluded.session_id,
        seat=null,joined=excluded.joined,seen=excluded.seen returning session_id into sid;
  end if;
  select * into mine from hunter_room_members where hunter=me and space=area and session_id=sid and seen>cutoff for update;
  if not found then raise exception 'Room session ended. Join again.'; end if;
  if exists(select from hunter_room_members where space=area and seen>cutoff and social_blocked(hunter))
    then raise exception 'You cannot share a room with a blocked hunter.'; end if;
  if cmd='voice' then
    -- Only the Edge Function can sign a media token. Its entire grant comes from this snapshot.
    return jsonb_build_object('room','sysfit-'||area,'identity',sid,'seat',mine.seat,
      'participants',(select jsonb_object_agg(session_id::text,seat is not null) from hunter_room_members
        where space=area and seen>cutoff));
  end if;
  select until_at into blocked_until from hunter_room_limits where space=area and hunter=me and until_at>now_at;
  if cmd='seat' then
    position_no:=(payload->>'seat')::int;
    if blocked_until is not null then raise exception 'A moderator paused your mic. Try again later.'; end if;
    if position_no is null or position_no not between 1 and 6 then raise exception 'Select an open seat.'; end if;
    if exists(select from hunter_room_members where space=area and seat=position_no and hunter<>me)
      then raise exception 'That seat was just taken. Pick another.'; end if;
    update hunter_room_members set seat=position_no where hunter=me;
  elsif cmd='step' then
    update hunter_room_members set seat=null where hunter=me;
  elsif cmd='send' then
    body:=trim(payload->>'text');
    if body is null or body !~ '[^[:space:]]' or char_length(body)>500 then raise exception 'Write 1 to 500 characters.'; end if;
    if exists(select from hunter_room_messages where space=area and author=me and sent>now_at-interval '1 second')
      then raise exception 'Wait a moment before sending again.'; end if;
    insert into hunter_room_messages(space,author,text) values(area,me,body);
    delete from hunter_room_messages where id in (select id from hunter_room_messages where space=area
      order by sent desc,id desc offset 50);
  elsif cmd='delete' then
    delete from hunter_room_messages where id=msg and space=area and (author=me or moderator);
    if not found then raise exception 'Message unavailable.'; end if;
  elsif cmd='report' then
    reason:=payload->>'reason';
    if msg is not null then
      select author,text into target,body from hunter_room_messages where space=area and id=msg;
    else
      select session_id into msg from hunter_room_members where space=area and hunter=target;
    end if;
    if target is null or target=me or msg is null or social_blocked(target) then raise exception 'Hunter unavailable.'; end if;
    insert into hunter_room_reports(space,reporter,subject,event_id,excerpt,reason)
      values(area,me,target,msg,body,reason) on conflict do nothing;
  elsif cmd in ('silence','remove','appoint','dismiss') then
    select * into other from hunter_room_members where space=area and hunter=target for update;
    if not found or target=me or not moderator or (kind='clan' and team.leader_user_id=target)
      then raise exception 'Moderator action unavailable.'; end if;
    if cmd in ('appoint','dismiss') then
      if not leader then raise exception 'Only the clan leader can choose room moderators.'; end if;
      if cmd='appoint' then insert into hunter_room_staff values(area,target) on conflict do nothing;
      else delete from hunter_room_staff where space=area and hunter=target; end if;
    else
      protected:=exists(select from hunter_room_staff where space=area and hunter=target);
      if protected and not leader then raise exception 'Moderator action unavailable.'; end if;
      insert into hunter_room_limits(space,hunter,until_at,removed)
        values(area,target,now_at+case when cmd='remove' then interval '10 minutes' else interval '5 minutes' end,cmd='remove')
        on conflict(space,hunter) do update set until_at=excluded.until_at,removed=excluded.removed;
      if cmd='remove' then delete from hunter_room_members where hunter=target;
      else update hunter_room_members set seat=null where hunter=target; end if;
    end if;
  elsif cmd is null or cmd not in ('join','view') then raise exception 'Unknown room action.'; end if;

  update hunter_room_members set seen=clock_timestamp() where hunter=me;
  select jsonb_agg(jsonb_build_object('id',m.hunter,'session',m.session_id,'seat',m.seat,'name',p.name,
    'rank',d.rank,'avatar',case when d.display_mode='avatar' then d.avatar_url end,
    'moderator',coalesce(kind='clan' and team.leader_user_id=m.hunter,false) or staff.hunter is not null,
    'leader',coalesce(kind='clan' and team.leader_user_id=m.hunter,false)) order by m.seat,m.joined)
    into roster from hunter_room_members m join profiles p on m.hunter=p.id
      left join hunter_directory d on d.id=m.hunter
      left join hunter_room_staff staff on staff.hunter=m.hunter and staff.space=area
      where m.space=area and m.seen>cutoff;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'author',m.author,'name',p.name,'text',m.text)
    order by m.sent,m.id),'[]'::jsonb) into history from hunter_room_messages m join profiles p on p.id=m.author
    where m.space=area and not social_blocked(m.author);
  return jsonb_build_object('session',sid,'scope',kind,'name',case when kind='public' then 'Hunter Lounge' else team.name end,
    'style',case when kind='public' then 0 else team.hall_style end,'emblem',case when kind='public' then 13 else team.emblem end,
    'members',roster,'messages',history,'silenced',blocked_until is not null);
end $$;
revoke execute on function public.hunter_room(jsonb) from public,anon;
grant execute on function public.hunter_room(jsonb) to authenticated;
commit;
