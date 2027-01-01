-- Phase 95. One vice president per clan, two officer seats, eight regular
-- seats and a 1,000 Gold creation cost. Personal room pricing is unchanged.
begin;
set local lock_timeout='5s';

do $prerequisites$
begin
  if not exists(select from information_schema.columns where table_schema='public'
    and table_name='hunter_personal_rooms' and column_name='muted_seats')
    then raise exception 'Run Phase 93 (Voice Room seats) before Phase 95.'; end if;
end $prerequisites$;

alter table public.clan_members add column if not exists is_vice_president boolean not null default false;
create unique index if not exists clan_one_vice_president on public.clan_members(clan_id) where is_vice_president;
alter table public.clan_members drop constraint if exists clan_vp_member,
  add constraint clan_vp_member check(not is_vice_president or (user_id is not null and not is_leader));

-- The role belongs to a membership. Promotion, transfer or dismissal must
-- release any officer seat immediately, including its voice grant. The
-- existing room_exit trigger handles a member leaving the clan.
create or replace function public.release_clan_officer_seat() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.is_leader or old.user_id is distinct from new.user_id or old.clan_id<>new.clan_id then
    new.is_vice_president:=false;
  end if;
  if (old.is_leader and not new.is_leader) or (old.is_vice_president and not new.is_vice_president) then
    update hunter_room_members set seat=null where space='clan-'||old.clan_id and hunter=old.user_id and seat in (9,10);
  end if;
  return new;
end $$;
revoke execute on function public.release_clan_officer_seat() from public,anon,authenticated;
create or replace trigger release_clan_officer_seat before update of is_leader,is_vice_president,user_id,clan_id
  on public.clan_members for each row execute function public.release_clan_officer_seat();

alter table public.hunter_room_members drop constraint if exists hunter_room_members_seat_check,
  add constraint hunter_room_members_seat_check check (
    seat between 1 and 6
    or (space like 'clan-%' and seat between 7 and 10)
    or (seat in (7,8) and space like 'personal-%' and (space='personal-'||hunter or room_admin))
  );

create or replace function public.create_clan_with_cost(
  p_name text,
  p_tag text,
  p_description text default '',
  p_membership text default 'open'
)
returns table (
  clan_id text,
  remaining_coins integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_tag text := upper(btrim(coalesce(p_tag, '')));
  v_description text := btrim(coalesce(p_description, ''));
  v_membership text := coalesce(nullif(btrim(p_membership), ''), 'open');
  v_rank text;
  v_coins integer;
  v_display_name text;
  v_clan_id text;
  v_cost constant integer := 1000;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if v_name = '' then
    raise exception 'Clan name is required.';
  end if;

  if length(v_tag) < 2 or length(v_tag) > 4 then
    raise exception 'Clan tag must be 2 to 4 characters.';
  end if;

  if v_membership not in ('open', 'invite-only') then
    raise exception 'Invalid membership type.';
  end if;

  select p.name, ps.rank, ps.coins
  into v_display_name, v_rank, v_coins
  from public.profiles p
  join public.progression_state ps on ps.user_id = p.id
  where p.id = v_user_id
  for update of ps;

  if v_rank is null then
    raise exception 'Progression state not found for the current user.';
  end if;

  if public.sysfit_rank_index(v_rank) < public.sysfit_rank_index('A') then
    raise exception 'Rank A required to create a clan. Your current rank is %.', v_rank;
  end if;

  if v_coins < v_cost then
    raise exception 'Insufficient Gold. Clan creation costs % Gold.', v_cost;
  end if;

  if exists (select 1 from public.clan_members cm where cm.user_id = v_user_id) then
    raise exception 'You are already in a clan.';
  end if;

  if exists (select 1 from public.clans c where upper(c.tag) = v_tag) then
    raise exception 'Clan tag is already taken.';
  end if;

  v_clan_id := 'clan-' || lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  if v_description = '' then
    v_description := 'A newly founded clan.';
  end if;

  insert into public.clans (
    id,
    name,
    tag,
    description,
    focus,
    membership,
    accent_color,
    leader_user_id,
    leader_name,
    leader_rank,
    week_rank,
    weekly_goal_label,
    weekly_goal_current,
    weekly_goal_target,
    clan_rank_tier,
    clan_rank_xp,
    clan_rank_xp_to_next,
    clan_rank_perks
  )
  values (
    v_clan_id,
    v_name,
    v_tag,
    v_description,
    'General',
    v_membership,
    '#ff3a5c',
    v_user_id,
    coalesce(nullif(btrim(v_display_name), ''), 'Hunter'),
    v_rank,
    0,
    'Complete 10 sessions',
    0,
    10,
    'Patrol',
    0,
    500,
    jsonb_build_array('Clan chat room', 'Weekly clan goal tracker')
  );

  insert into public.clan_members (
    clan_id,
    user_id,
    display_name,
    hunter_rank,
    sessions,
    is_leader
  )
  values (
    v_clan_id,
    v_user_id,
    coalesce(nullif(btrim(v_display_name), ''), 'Hunter'),
    v_rank,
    0,
    true
  );

  perform set_config('sysfit.reason','Clan creation',true);
  update public.progression_state ps
  set
    coins = ps.coins - v_cost,
    has_interacted_with_clan = true
  where ps.user_id = v_user_id;

  return query select v_clan_id, v_coins - v_cost;
end;
$$;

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
 elsif op in ('appointVP','dismissVP') then
   if not owner then raise exception 'Only the clan president can choose a vice president.'; end if;
   if op='appointVP' then
     if exists(select from clan_members where clan_id=team_id and is_vice_president)
       then raise exception 'Remove the current vice president first.'; end if;
     update clan_members set is_vice_president=true where clan_id=team_id and user_id=target
       and user_id<>me and not is_leader and not social_blocked(user_id);
     if not found then raise exception 'Choose a current clan member.'; end if;
   else
     update clan_members set is_vice_president=false where clan_id=team_id and user_id=target and is_vice_president;
     if not found then raise exception 'Vice president changed. Refresh headquarters.'; end if;
   end if;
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
   'vicePresident',(select user_id from clan_members where clan_id=team_id and is_vice_president),
   'pending',(select team from clan_applications where applicant=me),
   'requests',case when owner then coalesce((select jsonb_agg(jsonb_build_object('id',applicant,'name',p.name,'rank',s.rank) order by requested)
     from clan_applications a join profiles p on p.id=a.applicant join progression_state s on s.user_id=a.applicant
     where team=team_id and not social_blocked(applicant)),'[]') else '[]'::jsonb end,
   'days',rally.days,'hunters',rally.participants,'mine',rally.mine);
end $$;

revoke execute on function public.create_clan_with_cost(text,text,text,text), public.clan_office(jsonb) from public,anon;
grant execute on function public.create_clan_with_cost(text,text,text,text), public.clan_office(jsonb) to authenticated;

create or replace function public.hunter_room(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; kind text:=payload->>'scope';
  sid uuid:=(payload->>'session')::uuid; target uuid:=(payload->>'target')::uuid;
  msg uuid:=(payload->>'message')::uuid; team clans%rowtype; area text;
  mine hunter_room_members%rowtype; other hunter_room_members%rowtype;
  vice_president uuid;
  leader boolean; moderator boolean; protected boolean; position_no int;
  now_at timestamptz:=clock_timestamp(); cutoff timestamptz:=now_at-interval '30 seconds';
  roster jsonb; history jsonb; reason text; body text; blocked_until timestamptz;
  cost constant int:=500; balance int; personal hunter_personal_rooms%rowtype;
  host_session uuid; host_name text; listings jsonb;
  pin text:=payload->>'pin'; guest hunter_room_guests%rowtype;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again.'; end if;
  if cmd='leave' then
    delete from hunter_room_members where hunter=me and session_id=sid;
    return '{}'::jsonb;
  end if;
  if not exists(select from progression_state s join profiles p on p.id=s.user_id
      where s.user_id=me and s.rank<>'E' and p.onboarding_completed_at is not null)
    then raise exception 'Reach Rank D to enter Hunter Rooms.'; end if;

  if cmd='buy' then
    -- Lock the wallet before checking ownership. Retrying a purchase is free.
    select coins into strict balance from progression_state where user_id=me for update;
    if not exists(select from hunter_personal_rooms where hunter=me) then
      if (payload->>'price')::int is distinct from cost then raise exception 'Price changed. Refresh Voice Rooms.'; end if;
      if balance<cost then raise exception 'Not enough Gold.'; end if;
      insert into hunter_personal_rooms(hunter) values(me);
      perform set_config('sysfit.reason','Personal Voice Room',true);
      update progression_state set coins=coins-cost where user_id=me returning coins into balance;
    end if;
    return jsonb_build_object('owned',true,'balance',balance);
  end if;

  select c.* into team from clans c join clan_members cm on cm.clan_id=c.id where cm.user_id=me for share of c,cm;
  if cmd='list' then
    select * into personal from hunter_personal_rooms where hunter=me;
    select coins into balance from progression_state where user_id=me;
    select coalesce(jsonb_agg(jsonb_build_object('host',r.hunter,'name',p.name,
      'private',r.visibility='private','invited',coalesce(g.invited,false),
      'count',counts.total,'speakers',counts.speakers) order by g.invited desc nulls last,h.joined desc,h.hunter),'[]'::jsonb)
    into listings
    from hunter_room_members h join hunter_personal_rooms r on r.hunter=h.hunter
      join profiles p on p.id=h.hunter
      left join hunter_room_guests g on g.host=h.hunter and g.hunter=me
      cross join lateral (select count(*) as total,count(seat) as speakers from hunter_room_members
        where space=h.space and seen>cutoff) counts
    where h.space='personal-'||r.hunter and h.seen>cutoff and r.hunter<>me
      and (r.visibility='public' or r.pin_hash is not null or g.invited)
      and not exists(select from hunter_room_limits where space=h.space and hunter=me and removed and until_at>now_at)
      and not exists(select from hunter_room_members m where m.space=h.space and m.seen>cutoff and social_blocked(m.hunter));
    return jsonb_build_object('owned',personal.hunter is not null,'price',cost,'balance',balance,'mainSeats',2,
      'visibility',personal.visibility,'rooms',listings,
      'hosting',exists(select from hunter_room_members where hunter=me and space='personal-'||me and seen>cutoff),
      'clan',case when team.id is not null then jsonb_build_object('name',team.name,'style',team.hall_style,
        'emblem',team.emblem,'count',(select count(*) from hunter_room_members where space='clan-'||team.id and seen>cutoff)) end);
  end if;

  if cmd='start' then
    if kind is distinct from 'personal' or coalesce(payload->>'visibility','') not in ('public','private')
      then raise exception 'Choose public or private.'; end if;
    area:='personal-'||me;
  elsif kind='clan' then
    if team.id is null then raise exception 'Join a clan to enter its hall.'; end if;
    area:='clan-'||team.id;
    select user_id into vice_president from clan_members where clan_id=team.id and is_vice_president;
  elsif kind='personal' then
    if cmd='join' then
      area:='personal-'||(payload->>'host')::uuid;
    else
      -- A guest cannot redirect a seat, message or media request to another room.
      select space into area from hunter_room_members
        where hunter=me and session_id=sid and space like 'personal-%' and seen>cutoff;
      if area is null then raise exception 'Room session ended. The host may have left.'; end if;
    end if;
    if area is null then raise exception 'Choose a live room.'; end if;
  else
    raise exception 'Choose a room from Voice Rooms.';
  end if;

  if cmd not in ('view','voice') then
    perform pg_advisory_xact_lock(8401,hashtext(area));
    now_at:=clock_timestamp();
    cutoff:=now_at-interval '30 seconds';
  end if;
  if kind='personal' then
    select * into personal from hunter_personal_rooms where hunter=substr(area,length('personal-')+1)::uuid;
    if cmd='start' then
      if personal.hunter is null then raise exception 'Buy your own Voice Room first.'; end if;
      if exists(select from hunter_room_members where hunter=me and space=area and seen>cutoff)
        then raise exception 'Your room is already open. Leave the other session first.'; end if;
      if pin is not null and (pin !~ '^[0-9]{4}$' or payload->>'visibility'<>'private')
        then raise exception 'Choose a four-digit PIN for a private room.'; end if;
      delete from hunter_room_members where hunter=me and space=area;
      update hunter_personal_rooms set visibility=payload->>'visibility',muted_seats='{}',
        pin_hash=case when pin is not null then crypt(pin,gen_salt('bf',8)) end
        where hunter=me returning * into personal;
    else
      if cmd='join' and (personal.hunter is null or personal.hunter=me) then raise exception 'Room closed.'; end if;
      -- Share-lock the host while admitting a guest so a simultaneous exit
      -- cannot leave that guest attached to a later opening.
      if cmd='join' then
        select session_id into host_session from hunter_room_members
          where hunter=personal.hunter and space=area and seen>cutoff for share;
      else
        select session_id into host_session from hunter_room_members
          where hunter=personal.hunter and space=area and seen>cutoff;
      end if;
      if host_session is null then raise exception 'Room closed. The host has left.'; end if;
    end if;
    select name into host_name from profiles where id=personal.hunter;
  end if;

  leader:=case when kind='clan' then coalesce(team.leader_user_id=me,false) else personal.hunter=me end;
  if cmd not in ('view','voice') then
    delete from hunter_room_members where space=area and seen<=cutoff;
  end if;
  if cmd in ('join','start') then
    if exists(select from hunter_room_limits where space=area and hunter=me and removed and until_at>now_at)
      then raise exception 'You were removed. Try again in ten minutes.'; end if;
    if exists(select from hunter_room_members where space=area and social_blocked(hunter))
      then raise exception 'You cannot share a room with a blocked hunter.'; end if;
    if (select count(*) from hunter_room_members where space=area and hunter<>me)>=30
      then raise exception 'Room full. Try again when someone leaves.'; end if;
    if cmd='join' and personal.visibility='private' then
      select * into guest from hunter_room_guests where host=personal.hunter and hunter=me;
      if not coalesce(guest.invited,false) then
        if personal.pin_hash is null then raise exception 'This room is invite only.'; end if;
        if guest.attempts>=5 and guest.retry_at>now_at then raise exception 'Too many attempts. Try again in a minute.'; end if;
        if pin is null or pin !~ '^[0-9]{4}$' then raise exception 'Enter the four-digit PIN.'; end if;
        if crypt(pin,personal.pin_hash)<>personal.pin_hash then
          insert into hunter_room_guests(host,hunter,attempts,retry_at)
            values(personal.hunter,me,1,now_at+interval '1 minute')
            on conflict(host,hunter) do update set retry_at=excluded.retry_at,
              attempts=case when guest.retry_at>now_at then guest.attempts+1 else 1 end;
          -- Raising would roll back the failed attempt.
          return jsonb_build_object('denied','Incorrect PIN. Try again.');
        end if;
        delete from hunter_room_guests where host=personal.hunter and hunter=me;
      end if;
    end if;
    -- Clan rooms stay open independently. A mic pause overrides automatic seating.
    position_no:=null;
    if cmd='start' then position_no:=7;
    elsif kind='clan' and not exists(select from hunter_room_limits where space=area and hunter=me and until_at>now_at) then
      position_no:=case when leader then 9 when me=vice_president then 10 end;
    end if;
    insert into hunter_room_members(hunter,space,seat) values(me,area,position_no)
      on conflict(hunter) do update set space=excluded.space,session_id=excluded.session_id,
        seat=excluded.seat,room_admin=false,joined=excluded.joined,seen=excluded.seen returning session_id into sid;
  end if;
  select * into mine from hunter_room_members where hunter=me and space=area and session_id=sid and seen>cutoff for update;
  if not found then raise exception 'Room session ended. Join again.'; end if;
  if exists(select from hunter_room_members where space=area and seen>cutoff and social_blocked(hunter))
    then raise exception 'You cannot share a room with a blocked hunter.'; end if;
  moderator:=leader or mine.room_admin or (kind='clan' and exists(
    select from hunter_room_staff where space=area and hunter=me));
  if cmd='voice' then
    -- Only the Edge Function can sign a media token. Its entire grant comes from this snapshot.
    return jsonb_build_object('room','sysfit-'||area||coalesce('-'||host_session::text,''),'identity',sid,
      'seat',case when mine.seat=any(personal.muted_seats) then null else mine.seat end,
      'participants',(select jsonb_object_agg(session_id::text,seat is not null
        and not coalesce(seat=any(personal.muted_seats),false)) from hunter_room_members
        where space=area and seen>cutoff));
  end if;
  if cmd in ('contacts','invite') then
    if personal.hunter is distinct from me or personal.visibility<>'private' then raise exception 'Only the private room owner can invite.'; end if;
    if cmd='contacts' then
      return (select coalesce(jsonb_agg(c),'[]'::jsonb) from (
        select r.id,r.name,coalesce(g.invited,false) as invited from room_contacts() r
          left join hunter_room_guests g on g.host=me and g.hunter=r.id
        where strpos(lower(r.name),lower(trim(coalesce(payload->>'text',''))))>0
          and not exists(select from hunter_room_members where space=area and hunter=r.id and seen>cutoff)
          and not exists(select from hunter_room_limits where space=area and hunter=r.id and removed and until_at>now_at)
        order by r.name,r.id limit 30) c);
    end if;
    if not exists(select from room_contacts() where id=target) or
        exists(select from hunter_room_limits where space=area and hunter=target and removed and until_at>now_at)
      then raise exception 'Hunter unavailable.'; end if;
    insert into hunter_room_guests(host,hunter,invited) values(me,target,true)
      on conflict(host,hunter) do update set invited=true;
    return jsonb_build_object('invited',true);
  end if;
  select until_at into blocked_until from hunter_room_limits where space=area and hunter=me and until_at>now_at;
  if cmd in ('seat','muteSeat','unmuteSeat') then
    position_no:=(payload->>'seat')::int;
    if position_no is null or position_no not between 1 and (case when kind='personal' then 8 else 10 end)
      then raise exception 'Select an open seat.'; end if;
  end if;
  if cmd='changePin' then
    if kind<>'personal' or not moderator or personal.visibility<>'private' or personal.pin_hash is null
      then raise exception 'Only the owner or admin can change an existing room PIN.'; end if;
    if pin is null or pin !~ '^[0-9]{4}$' then raise exception 'Enter a four-digit PIN.'; end if;
    update hunter_personal_rooms set pin_hash=crypt(pin,gen_salt('bf',8)) where hunter=personal.hunter;
  elsif cmd in ('muteSeat','unmuteSeat') then
    if kind<>'personal' or not moderator then raise exception 'Only the owner or admin can manage seats.'; end if;
    if not leader and exists(select from hunter_room_members where hunter=personal.hunter and space=area and seat=position_no)
      then raise exception 'Only the owner can manage their current seat.'; end if;
    update hunter_personal_rooms set muted_seats=case when cmd='muteSeat'
      then array_append(array_remove(muted_seats,position_no),position_no) else array_remove(muted_seats,position_no) end
      where hunter=personal.hunter returning * into personal;
  elsif cmd='seat' then
    if blocked_until is not null then raise exception 'A moderator paused your mic. Try again later.'; end if;
    if kind='clan' then
      if position_no=9 and not leader then raise exception 'Reserved for the clan president.'; end if;
      if position_no=10 and me is distinct from vice_president then raise exception 'Reserved for the vice president.'; end if;
    elsif position_no>6 and not moderator then raise exception 'Main seats are for the owner and admin.'; end if;
    if exists(select from hunter_room_members where space=area and seat=position_no and hunter<>me)
      then raise exception 'That seat was just taken. Pick another.'; end if;
    update hunter_room_members set seat=position_no where hunter=me;
  elsif cmd='step' then
    if personal.hunter=me then raise exception 'The owner must stay seated while hosting.'; end if;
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
    if not found or target=me or not moderator or (kind='clan' and team.leader_user_id=target) or target=personal.hunter
      then raise exception 'Moderator action unavailable.'; end if;
    if cmd in ('appoint','dismiss') then
      if not leader then raise exception 'Only the owner or clan leader can choose room staff.'; end if;
      if kind='personal' then
        if cmd='appoint' and exists(select from hunter_room_members where space=area and room_admin and hunter<>target)
          then raise exception 'Remove the current room admin first.'; end if;
        update hunter_room_members set room_admin=cmd='appoint',
          seat=case when cmd='dismiss' and seat>6 then null else seat end where hunter=target;
      elsif cmd='appoint' then insert into hunter_room_staff values(area,target) on conflict do nothing;
      else delete from hunter_room_staff where space=area and hunter=target; end if;
    else
      if kind='personal' and cmd='silence' then raise exception 'Mute the seat instead.'; end if;
      protected:=exists(select from hunter_room_staff where space=area and hunter=target);
      if protected and not leader then raise exception 'Moderator action unavailable.'; end if;
      insert into hunter_room_limits(space,hunter,until_at,removed)
        values(area,target,now_at+case when cmd='remove' then interval '10 minutes' else interval '5 minutes' end,cmd='remove')
        on conflict(space,hunter) do update set until_at=excluded.until_at,removed=excluded.removed;
      if cmd='remove' then
        delete from hunter_room_guests where host=personal.hunter and hunter=target;
        delete from hunter_room_members where hunter=target;
      else update hunter_room_members set seat=null where hunter=target; end if;
    end if;
  elsif cmd is null or cmd not in ('start','join','view') then raise exception 'Unknown room action.'; end if;

  update hunter_room_members set seen=clock_timestamp() where hunter=me;
  select jsonb_agg(jsonb_build_object('id',m.hunter,'session',m.session_id,'seat',m.seat,'name',p.name,
    'rank',d.rank,'avatar',case when d.display_mode='avatar' then d.avatar_url end,
    'vicePresident',coalesce(vice_president=m.hunter,false),
    'moderator',coalesce(case when kind='clan' then team.leader_user_id else personal.hunter end=m.hunter,false) or m.room_admin or staff.hunter is not null,
    'leader',coalesce(case when kind='clan' then team.leader_user_id else personal.hunter end=m.hunter,false)) order by m.seat,m.joined)
    into roster from hunter_room_members m join profiles p on m.hunter=p.id
      left join hunter_directory d on d.id=m.hunter
      left join hunter_room_staff staff on staff.hunter=m.hunter and staff.space=area
      where m.space=area and m.seen>cutoff;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'author',m.author,'name',p.name,'text',m.text)
    order by m.sent,m.id),'[]'::jsonb) into history from hunter_room_messages m join profiles p on p.id=m.author
    where m.space=area and not social_blocked(m.author);
  return jsonb_build_object('session',sid,'scope',kind,'name',case when kind='personal' then host_name||'’s room' else team.name end,
    'visibility',personal.visibility,'host',personal.hunter,'speakerSeats',case when kind='clan' then 10 else 8 end,
    'hasPin',personal.pin_hash is not null,'mutedSeats',coalesce(personal.muted_seats,'{}'),
    'style',case when kind='personal' then 0 else team.hall_style end,'emblem',case when kind='personal' then 13 else team.emblem end,
    'members',roster,'messages',history,'silenced',blocked_until is not null);
end $$;
revoke execute on function public.hunter_room(jsonb) from public,anon;
grant execute on function public.hunter_room(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
