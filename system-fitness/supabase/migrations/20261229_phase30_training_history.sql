begin;

create index session_activity_date on public.session_runs(user_id,created_at desc,id desc);

-- Return daily totals for one calendar month plus the six preceding days for the chart.
-- Count recorded partial effort, but keep empty starts off the calendar.
create function public.training_month(period date) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with bounds as (
    select date_trunc('month',period::timestamp) as first_day
  ), totals as (
    select timezone('Asia/Manila',r.created_at)::date as day, count(*) as sessions,
      sum(r.awarded_xp) as xp, sum(r.elapsed_seconds) as seconds,
      count(*) filter(where r.blocks_done=r.total_blocks and r.total_blocks>0) as completed
    from session_runs r cross join bounds
    where r.user_id=auth.uid()
      and r.created_at >= (first_day - interval '6 days') at time zone 'Asia/Manila'
      and r.created_at < (first_day + interval '1 month') at time zone 'Asia/Manila'
      and (r.blocks_done>0 or exists(select from session_blocks b where b.session_run_id=r.id and 0<any(b.set_amounts)))
    group by 1
  )
  select jsonb_build_object(
    'first', (select timezone('Asia/Manila',r.created_at)::date from session_runs r
      where r.user_id=auth.uid() and (r.blocks_done>0 or exists(select from session_blocks b
        where b.session_run_id=r.id and 0<any(b.set_amounts)))
      order by r.created_at,r.id limit 1),
    'days',coalesce((select jsonb_object_agg(day,to_jsonb(t)-'day') from totals t),'{}')
  )
$$;

create function public.training_day(payload jsonb) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with page as (
    select r.id,r.created_at,r.mission_title,r.awarded_xp,r.elapsed_seconds,r.blocks_done,r.total_blocks
    from session_runs r where r.user_id=auth.uid()
      and r.created_at >= (payload->>'day')::date::timestamp at time zone 'Asia/Manila'
      and r.created_at < ((payload->>'day')::date+1)::timestamp at time zone 'Asia/Manila'
      and (payload->>'id' is null or (r.created_at,r.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
      and (r.blocks_done>0 or exists(select from session_blocks b where b.session_run_id=r.id and 0<any(b.set_amounts)))
    order by r.created_at desc,r.id desc limit 11
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('blocks',(
    select coalesce(jsonb_agg(jsonb_build_object(
      'name',b.exercise_name,'target',b.target_reps,'sets',b.target_sets,'amounts',b.set_amounts,'done',b.done
    ) order by b.block_index),'[]') from session_blocks b where b.session_run_id=p.id
  )) order by p.created_at desc,p.id desc),'[]') from page p
$$;
revoke execute on function public.training_month(date),public.training_day(jsonb) from public,anon;
grant execute on function public.training_month(date),public.training_day(jsonb) to authenticated;

-- Update a single area as one transaction, preserving other active preferences.
create function public.set_movement_limit(area_key text,enabled boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare hunter uuid:=auth.uid(); label text;
begin
  label:=case area_key when 'upper-body' then 'Upper body' when 'lower-body' then 'Lower body'
    when 'core-back' then 'Core and back' when 'general-fatigue' then 'General fatigue' end;
  if label is null or enabled is null then raise exception 'Unknown movement restriction'; end if;
  perform 1 from profiles where id=hunter for update;
  if not found then raise exception 'Sign in first'; end if;
  update movement_restrictions set cleared_at=now() where user_id=hunter and area=area_key and cleared_at is null;
  if enabled then
    insert into movement_restrictions(user_id,area,description,reported_at) values(hunter,area_key,label,now());
  end if;
  return jsonb_build_object('area',area_key,'reportedAt',now(),'description',label);
end $$;

-- The same matches as the training movement filter. Fixed exams cannot swap stages.
create function public.check_trial_movements() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if exists(select from movement_restrictions r where r.user_id=new.user_id and r.cleared_at is null
    and r.reported_at>now()-interval '14 days' and (
      (r.area='upper-body' and new.movements && array['push','plank']) or
      (r.area='lower-body' and 'squat'=any(new.movements)) or
      (r.area='core-back' and 'plank'=any(new.movements))
    )) then raise exception 'Trial conflicts with your movement restrictions. Review them in Training.'; end if;
  return new;
end $$;
create trigger zz_trial_movements before insert on public.arena_runs for each row
  when (new.finished_at is null) execute function public.check_trial_movements();
revoke execute on function public.set_movement_limit(text,boolean) from public,anon;
grant execute on function public.set_movement_limit(text,boolean) to authenticated;
commit;
