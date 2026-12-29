begin;

create table public.arena_duels (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.profiles(id) on delete cascade,
  guest uuid references public.profiles(id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz not null default (now() + interval '24 hours'),
  check (host <> guest and (guest is null) = (starts_at is null))
);
create index arena_duel_hosts on public.arena_duels(host, ends_at desc);
create index arena_duel_guests on public.arena_duels(guest, ends_at desc);
alter table public.arena_duels enable row level security;
revoke all on public.arena_duels from public, anon, authenticated;

-- The invitation is a one-use capability. Only the host can retrieve it.
create function public.arena_duel(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  hunter uuid := auth.uid();
  action text := payload->>'action';
  match_row arena_duels%rowtype;
  rival uuid;
  mine int;
  theirs int;
begin
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in to compete'; end if;
  select * into match_row from arena_duels
    where (host=hunter or guest=hunter) and (guest is not null or ends_at>now())
    order by ends_at desc limit 1 for update;
  if action in ('join','create') then
    if match_row.ends_at>now() then raise exception 'You already have an open duel'; end if;
    if action='create' then
      insert into arena_duels(host) values(hunter) returning * into match_row;
    else
      update arena_duels set guest=hunter, starts_at=now(), ends_at=now()+interval '7 days'
        where id::text=lower(payload->>'code') and guest is null and host<>hunter and ends_at>now()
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
  select count(*) filter(where user_id=hunter),count(*) filter(where user_id=rival)
    into mine,theirs from arena_runs
    where user_id in (hunter,rival) and passed and mode in ('daily','weekly')
      and started_at>=match_row.starts_at and finished_at<match_row.ends_at;
  return jsonb_build_object('opponent',(select name from profiles where id=rival),
    'state',case when match_row.ends_at>now() then 'active' else 'finished' end,
    'until',match_row.ends_at,'mine',mine,'theirs',theirs);
end $$;
revoke execute on function public.arena_duel(jsonb) from public,anon;
grant execute on function public.arena_duel(jsonb) to authenticated;
commit;
