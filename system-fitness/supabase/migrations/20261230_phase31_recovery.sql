begin;
-- Only server-side session and recovery transactions may change the fatigue meter.
alter function public.recover_fatigue_state() security definer;
alter function public.recover_fatigue_state() set search_path=public,pg_temp;
revoke execute on function public.recover_fatigue_state() from public,anon;
revoke update on public.fatigue_state from public,authenticated,anon;
create table public.recovery_entries(
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  kind text not null check(kind in ('rest','sleep')),
  choice text not null,
  reduction integer not null check(reduction between 0 and 18),
  primary key(user_id,day,kind)
);
alter table public.recovery_entries enable row level security;
revoke all on public.recovery_entries from public,anon,authenticated;

create function public.recovery_today() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_object_agg(kind,jsonb_build_object('choice',choice,'reduction',reduction)),'{}')
    from recovery_entries where user_id=auth.uid() and day=timezone('Asia/Manila',now())::date
$$;

create function public.log_recovery(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  entry text:=payload->>'kind'; selection text:=payload->>'choice'; previous text;
  hours numeric; reduction_v int; before_v int; next_v int;
begin
  perform 1 from fatigue_state where user_id=hunter for update;
  if not found then raise exception 'Sign in first'; end if;
  if (payload->>'day')::date is distinct from today then raise exception 'Day changed. Reopen recovery.'; end if;
  select choice into previous from recovery_entries where user_id=hunter and day=today and kind=entry;
  if found then
    if previous is distinct from selection then raise exception 'Already logged today. Check recovery.'; end if;
    return recovery_today();
  end if;
  if entry='sleep' then
    if selection is null or selection not in ('4','5.5','8','10') then raise exception 'Invalid sleep selection'; end if;
    hours:=selection::numeric;
    reduction_v:=case when hours=8 then 16 when hours>=5 then 10 else 4 end;
  elsif entry='rest' then
    reduction_v:=case selection when 'active-recovery' then 14 when 'passive-rest' then 10 when 'full-rest' then 18 end;
  end if;
  if reduction_v is null then raise exception 'Invalid recovery selection'; end if;
  before_v:=(recover_fatigue_state()->>'fatigueValue')::int;
  next_v:=greatest(0,before_v-reduction_v);
  if entry='sleep' then
    insert into sleep_sessions(user_id,started_at,ended_at,duration_minutes,source)
      values(hunter,now()-hours*interval '1 hour',now(),(hours*60)::int,'manual');
  end if;
  update fatigue_state set fatigue_value=next_v,fatigue_state=sysfit_fatigue_state_for_value(next_v),
    recovery_speed=sysfit_fatigue_recovery_for_value(next_v),last_sleep_hours=coalesce(hours,last_sleep_hours),
    last_sleep_quality=case when hours is null then last_sleep_quality when hours=8 then 'optimal'
      when hours>=5 then 'normal' else 'low' end where user_id=hunter;
  insert into recovery_entries values(hunter,today,entry,selection,before_v-next_v);
  return recovery_today();
end $$;
revoke execute on function public.log_recovery(jsonb),public.recovery_today() from public,anon;
grant execute on function public.log_recovery(jsonb),public.recovery_today() to authenticated;
commit;
