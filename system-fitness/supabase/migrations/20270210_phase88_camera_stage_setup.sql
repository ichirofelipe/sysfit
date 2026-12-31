begin;

-- During setup a hunter can take as long as needed to get into position.
-- The server, never a client timestamp, anchors the next scoring window.
create function public.prepare_arena_stage(payload jsonb) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  r arena_runs%rowtype;
  stage_no int:=(payload->>'stage')::int;
begin
  select * into r from arena_runs
    where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.interrupted or (r.finished_at is not null and not r.overtime)
    then raise exception 'Attempt ended'; end if;
  if r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if stage_no is distinct from cardinality(r.results)+1
    then raise exception 'Invalid stage'; end if;
  -- The previous receipt sets ready_at 45 seconds into the future. A
  -- delayed request for a previous stage cannot change the next rest.
  if r.ready_at>clock_timestamp() then raise exception 'Rest is still in progress'; end if;
  update arena_runs set ready_at=clock_timestamp() where id=r.id;
  return true;
end $$;
revoke execute on function public.prepare_arena_stage(jsonb) from public,anon;
grant execute on function public.prepare_arena_stage(jsonb) to authenticated;

-- Benchmarks now open during the pose hold. The fixed five-second lead-in
-- is gone. Older clients' five seconds still fit the existing 25s allowance.
do $patch$
declare
  scorer text:=pg_get_functiondef('public.score_benchmark_v37(jsonb)'::regprocedure);
  old text:='floor(extract(epoch from clock_timestamp()-r.started_at)*1000)::bigint-5000';
begin
  if strpos(scorer,old)=0 then raise exception 'Unexpected benchmark clock'; end if;
  execute replace(scorer,old,'floor(extract(epoch from clock_timestamp()-r.started_at)*1000)::bigint');
end $patch$;

notify pgrst,'reload schema';
commit;
