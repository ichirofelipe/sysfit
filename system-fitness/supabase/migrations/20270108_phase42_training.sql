-- Training quality and replayable receipts. Keep the public streak wrapper.
begin;
create or replace function public.finalize_session_v33(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); run_id text:=payload#>>'{session,clientRunId}'; result jsonb;
  plan training_plans%rowtype; measured jsonb; seconds_logged int;
  pause_v int:=coalesce((payload#>>'{session,pauseSeconds}')::int,0);
  block_score numeric; diff_score numeric; rest_budget numeric:=0; rest_ratio numeric; sqs int;
  b jsonb; rests jsonb; target int; gaps int; rest_taken numeric:=0;
  recorded boolean; credited numeric:=0;
begin
  perform 1 from progression_state where user_id=player for update;
  select receipt into result from session_runs where user_id=player and client_run_id=run_id;
  if found then return result; end if;
  select * into plan from training_plans where hunter=player and run_key=run_id;
  if not found then raise exception 'No registered training plan. Start this workout from Training while online.'; end if;
  measured:=training_blocks(payload->'blocks');
  if training_header(payload->'session')<>plan.header
    or jsonb_array_length(measured) is distinct from jsonb_array_length(plan.blocks)
    or exists(select from jsonb_array_elements(measured) with ordinality as entries(e,n)
      where not exists(select from jsonb_array_elements(plan.choices->(n::int-1)) choice where choice=e))
    then raise exception 'Workout does not match the registered plan'; end if;
  select sum(coalesce((entry->>'completedSeconds')::int,0)) into seconds_logged from jsonb_array_elements(payload->'blocks') entry;
  if pause_v<0 or jsonb_typeof(coalesce(payload->'feedback','[]'))<>'array'
    or jsonb_array_length(payload->'feedback')>jsonb_array_length(measured)
    or exists(select from jsonb_array_elements_text(payload->'feedback') f
      where f is null or f not in ('too-easy','too-hard','just-right'))
    then raise exception 'Invalid session feedback or pause'; end if;

  -- Only intervals between logged sets count. A skip is zero. Extra time
  -- cannot compensate for another skipped interval or for a paused timer.
  select bool_or(entry ? 'restTaken') into recorded from jsonb_array_elements(payload->'blocks') entry;
  for b in select value from jsonb_array_elements(payload->'blocks') loop
    gaps:=greatest(0,(b->>'completedSets')::int-1);
    target:=(b->>'restSeconds')::int;
    rest_budget:=rest_budget+gaps::numeric*target;
    if recorded then
      rests:=b->'restTaken';
      if jsonb_typeof(rests) is distinct from 'array' or jsonb_array_length(rests)<>gaps
        or exists(select from jsonb_array_elements(rests) n where jsonb_typeof(n)<>'number'
          or n::numeric<>trunc(n::numeric) or n::numeric not between 0 and target)
        then raise exception 'Invalid rest measurements'; end if;
      rest_taken:=rest_taken+(select coalesce(sum(n::numeric),0) from jsonb_array_elements(rests) n);
    end if;
  end loop;
  if seconds_logged+rest_taken>extract(epoch from clock_timestamp()-plan.registered_at)+1 then
    raise exception 'Timer exceeds registered workout duration'; end if;
  if seconds_logged+rest_taken>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then
    raise exception 'Timer exceeds workout duration'; end if;
  -- Older builds reported no rest measurements. Preserve a neutral estimate.
  credited:=case when recorded then rest_taken else rest_budget/2 end;
  rest_ratio:=case when rest_budget>0 then credited/rest_budget else 1 end;
  select count(*) filter(where (entry->>'done')::boolean)*40.0/count(*)
    into block_score from jsonb_array_elements(payload->'blocks') entry;
  select coalesce(count(*) filter(where rating='just-right')*25.0/nullif(count(*),0),15)
    into diff_score from jsonb_array_elements_text(payload->'feedback') rating;
  sqs:=least(case when pause_v>900 then 60 else 100 end,round(block_score+diff_score+14+rest_ratio*15));
  payload:=jsonb_set(payload,'{session,sqs}',to_jsonb(sqs));
  payload:=jsonb_set(payload,'{session,sqsComponents}',jsonb_build_object(
    'blockScore',round(block_score),'diffScore',round(diff_score),'formScore',14,
    'restScore',round(rest_ratio*15),'pauseCapped',pause_v>900,'restComplianceRatio',rest_ratio,
    'restBudget',rest_budget,'restTaken',case when recorded then rest_taken end));
  result:=finalize_session_v31(payload);
  result:=result||jsonb_build_object('sqs',sqs,'sqsComponents',payload#>'{session,sqsComponents}');
  update session_runs set receipt=result where user_id=player and client_run_id=run_id;
  delete from training_plans where hunter=player and run_key=run_id;
  return result;
end $$;
revoke execute on function public.finalize_session_v33(jsonb) from public,anon,authenticated;
commit;
