begin;
alter table public.session_blocks add column set_weights numeric[];
create table public.training_credit (
  hunter uuid primary key references public.profiles(id) on delete cascade,
  fractions jsonb not null
);
alter table public.training_credit enable row level security;
revoke all on public.training_credit from public,anon,authenticated;

create or replace function public.record_session_effort(run_id uuid, effort integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hunter uuid := auth.uid();
begin
  perform 1 from progression_state where user_id = hunter for update;
  if not exists(select from session_runs r join session_blocks b on b.session_run_id=r.id
    where r.id=run_id and r.user_id=hunter and b.phase='main' and 0<any(b.set_amounts)
      and (effort>=4 or r.blocks_done=r.total_blocks))
    then raise exception 'Rate completed training or report a difficult main set'; end if;
  update session_runs set perceived_effort = effort where id = run_id and user_id = hunter;
  if not found or effort is null then raise exception 'Invalid session rating'; end if;
  -- Editing an older rating should not change a newer prescription.
  if run_id = (select id from session_runs r where user_id = hunter
    and exists(select from session_blocks b where b.session_run_id=r.id and b.phase='main' and 0<any(b.set_amounts))
    order by created_at desc,id desc limit 1) then
    update adaptation_profile set next_session_tuning = jsonb_build_object(
      'repMultiplier', case effort when 1 then 1.1 when 2 then 1.05 when 4 then 0.95 when 5 then 0.9 else 1 end,
      'setReduction', case when effort = 5 then -1 else 0 end,
      'preferSaferAlternatives', effort = 5,
      'intensityNote', case when effort < 3 then 'Slightly higher volume after your last rating.'
        when effort > 3 then 'Lower volume after your last rating.' else 'Maintain your current intensity.' end)
      where user_id = hunter;
  end if;
end;
$$;

-- Retain the registration and validation chain. Compute load from checked measurements
-- before attempted sets are reduced to full sets for the reward calculation.
create or replace function public.finalize_session_v31(payload jsonb) returns jsonb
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
    if b->>'phase'='main' then earned:=earned+28*full_sets; end if;
    if b ? 'setWeights' and (jsonb_typeof(b->'setWeights')<>'array'
      or jsonb_array_length(b->'setWeights')<>cardinality(amounts)
      or exists(select from jsonb_array_elements(b->'setWeights') w where w<>'null'::jsonb
        and (jsonb_typeof(w)<>'number' or w::numeric not between 0 and 9999 or round(w::numeric,2)<>w::numeric)))
      then raise exception 'Invalid weight measurements'; end if;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets,
      'loadPoints',ceil((case when b->>'phase'='main' then 3.0 else 1.0 end)*volume/dose)::int));
    idx:=idx+1;
  end loop;
  if total_seconds>coalesce((payload#>>'{session,elapsedSeconds}')::int,0)+1 then raise exception 'Timer exceeds workout duration'; end if;
  result:=finalize_session_v27(jsonb_set(jsonb_set(payload,'{blocks}',normalized),'{session,baseXp}',to_jsonb(earned)));
  update session_blocks s set completed_seconds=coalesce((entry->>'completedSeconds')::int,0),
    set_weights=array(select value::numeric from jsonb_array_elements_text(entry->'setWeights')),
    set_amounts=array(select value::int from jsonb_array_elements_text(entry->'setAmounts'))
    from jsonb_array_elements(payload->'blocks') entry
    where s.session_run_id=(result->>'sessionRunId')::uuid and s.block_index=(entry->>'blockIndex')::int;
  -- Mirror only the last measured load for older clients. Per-set history lives on the block.
  insert into weight_logs(user_id,exercise_name,weight_kg,set_count)
    select distinct on (exercise_name) hunter,exercise_name,set_weights[i],i
    from session_blocks s, generate_subscripts(s.set_weights,1) i
    where s.session_run_id=(result->>'sessionRunId')::uuid and set_weights[i] is not null
    order by exercise_name,block_index desc,i desc;
  return result;
end $$;

create or replace function public.finalize_training_v23(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_session jsonb := payload->'session';
  v_blocks jsonb := payload->'blocks';
  v_feedback jsonb := coalesce(payload->'feedback', '[]');
  v_key text := nullif(v_session->>'clientRunId','');
  v_mission text := v_session->>'missionId';
  v_workout_type text := v_session->>'workoutType';
  v_sqs integer := greatest(0, least(100, (v_session->>'sqs')::integer));
  v_today date := timezone('Asia/Manila', now())::date;
  v_period text;
  v_prev progression_state%rowtype;
  v_new progression_state%rowtype;
  v_session_run_id uuid;
  v_result jsonb;
  v_total_blocks integer := jsonb_array_length(v_blocks);
  v_blocks_done integer;
  v_sets integer;
  v_main_sets int;
  v_main_ratio numeric;
  v_fraction jsonb;
  v_credit numeric;
  v_load int:=0;
  v_credited date;
  v_completion_ratio numeric;
  v_base_xp integer;
  v_awarded_xp integer;
  v_skill_xp integer;
  v_fatigue integer;
  v_adjusted integer;
  v_new_level integer;
  v_new_xp integer;
  v_primary text := v_session->>'primaryStat';
  v_secondary text := v_session->>'secondaryStat';
  v_gain jsonb;
  v_stat text;
  v_amount integer;
  v_completed boolean;
  v_coins integer := 0;
  v_bonus integer := 0;
  v_reward text;
  v_units numeric;
  v_goal integer;
  v_progress numeric;
  v_reward_stat text;
  v_daily boolean := v_mission = 'daily-prescribed-session';
begin
  select * into v_prev from progression_state where user_id = v_user_id for update;
  if not found or v_key is null or length(v_key) > 128 then raise exception 'Missing hunter or session ID'; end if;
  select receipt into v_result from session_runs where user_id = v_user_id and client_run_id = v_key;
  if found then return v_result; end if;
  if v_total_blocks is null or v_total_blocks not between 1 and 32 or v_session->>'sqs' is null
    or exists (select from jsonb_array_elements(v_blocks) b
      where coalesce((b->>'targetSets')::int,0) not between 1 and 20
        or coalesce((b->>'completedSets')::int,-1) not between 0 and (b->>'targetSets')::int
        or (b->>'done')::boolean is distinct from ((b->>'completedSets')::int = (b->>'targetSets')::int))
  then raise exception 'Invalid session blocks'; end if;
  select count(*) filter (where (b->>'done')::boolean), sum((b->>'completedSets')::int)
    into v_blocks_done, v_sets from jsonb_array_elements(v_blocks) b;
  select coalesce(sum((b->>'completedSets')::int) filter(where (b->>'done')::boolean),0),
    count(*) filter(where (b->>'done')::boolean)::numeric/greatest(1,count(*))
    into v_main_sets,v_main_ratio from jsonb_array_elements(v_blocks) b where b->>'phase'='main';
  select sum((b->>'loadPoints')::int) into v_load from jsonb_array_elements(v_blocks) b;
  v_completion_ratio := v_blocks_done::numeric / v_total_blocks;
  v_base_xp := greatest(0, least(v_sets * 28, (v_session->>'baseXp')::int));
  v_new_level := v_prev.level;

  v_completed := v_blocks_done = v_total_blocks;
  if v_mission = 'exam' or v_session->>'examTarget' is not null then
    raise exception 'Use a camera exam in the Arena';
  elsif v_mission = 'first-prescribed-session' and v_blocks_done = v_total_blocks then
    v_reward := 'first-prescribed-session';
    v_coins := 40;
  elsif v_blocks_done > 0 and v_mission in ('daily-prescribed-session','weekly-strength-sessions','weekly-cardio-sessions') then
    v_goal := case v_mission when 'weekly-strength-sessions' then 3 when 'weekly-cardio-sessions' then 2 else 1 end;
    v_period := to_char(case when v_daily then v_today else date_trunc('week',v_today::timestamp)::date end, 'YYYY-MM-DD');
    select coalesce(session_units, progress * v_goal),last_credit_day into v_units,v_credited from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    -- Repeating the same easy blocks must never stand in for a complete workout.
    v_units := case
      when v_daily then greatest(coalesce(v_units,0),v_completion_ratio)
      when v_completed and v_credited is distinct from v_today then least(v_goal,coalesce(v_units,0)+1)
      else coalesce(v_units,0)
    end;
    v_progress := case when v_units >= v_goal - 0.0000001 then 1 else least(0.9999, round(v_units/v_goal,4)) end;
    if v_progress = 1 then
      v_reward := 'mission-complete-' || v_mission || '-' || v_period;
      v_coins := case when v_daily then 25 else 60 end;
      v_bonus := case v_goal when 1 then 80 when 2 then 200 else 320 end;
      v_reward_stat := case when v_workout_type = 'cardio-endurance' then 'stamina'
        when v_workout_type in ('core-stability','mobility-recovery') then 'discipline' else 'strength' end;
    end if;
    insert into mission_progress(user_id,mission_id,progress,session_units,daily_key,weekly_key,last_credit_day,completed_at,claimed_at)
      values(v_user_id,v_mission,v_progress,v_units,case when v_daily then v_period end,
        case when not v_daily then v_period end,case when v_completed then v_today else v_credited end,case when v_progress=1 then now() end,case when v_progress=1 then now() end)
      on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
        daily_key=excluded.daily_key, weekly_key=excluded.weekly_key,last_credit_day=excluded.last_credit_day,
        completed_at=excluded.completed_at,claimed_at=excluded.claimed_at
      where mission_progress.progress < 1 or coalesce(mission_progress.daily_key,mission_progress.weekly_key) is distinct from v_period;
  end if;
  if v_prev.claimed_reward_ids ? v_reward then
    v_reward := null;
    v_coins := 0;
    v_bonus := 0;
    v_reward_stat := null;
  end if;

  v_fatigue := case when v_load>0 then fatigue_before_effort() else (recover_fatigue_state()->>'fatigueValue')::int end;
  v_adjusted := round(round(v_base_xp * v_completion_ratio) *
    case when v_fatigue > 75 then 0.5 when v_fatigue > 50 then 0.75 else 1 end);
  select round(v_adjusted * coalesce(sum(case
    when skill_id='unbroken-will' and v_prev.streak_days >= 30 then 0.15
    when skill_id='system-devotion' and v_prev.streak_days >= 60 then 0.20
    when v_primary='strength' then case skill_id when 'iron-body' then 0.12 when 'steel-body' then 0.18 when 'titan-body' then 0.25 end
    when v_primary='stamina' then case skill_id when 'endurance-core' then 0.12 when 'second-wind' then 0.18 when 'iron-lungs' then 0.25 end
    when v_primary='speed' then case skill_id when 'quick-step' then 0.12 when 'velocity-boost' then 0.18 when 'ghost-step' then 0.25 end
  end),0)) into v_skill_xp from skill_equips where user_id = v_user_id;
  v_awarded_xp := v_adjusted + v_skill_xp + v_bonus;
  v_new_xp := v_prev.xp + v_awarded_xp;
  while v_new_xp >= sysfit_xp_for_level(v_new_level) loop
    v_new_xp := v_new_xp - sysfit_xp_for_level(v_new_level);
    v_new_level := v_new_level + 1;
  end loop;

  -- Only completed main blocks build stats. Weight those blocks by work sets.
  -- Accumulate fractional stat credit across runs under the player's existing lock.
  select coalesce((select fractions from training_credit where hunter=v_user_id),'{}') into v_fraction;
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_credit := case when v_stat = v_primary then v_main_sets * 0.25
      when v_stat = v_secondary and v_main_ratio >= 0.6 then v_main_sets * 0.1 else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_credit := greatest(v_credit, v_main_sets * 0.075);
    end if;
    v_credit:=v_credit+coalesce((v_fraction->>v_stat)::numeric,0);
    v_amount:=floor(v_credit);
    v_fraction:=jsonb_set(v_fraction,array[v_stat],to_jsonb(v_credit-v_amount));
    if v_stat = v_reward_stat then
      v_amount := v_amount + case v_goal when 1 then 2 when 2 then 4 else 5 end;
    end if;
    if sysfit_rank_index(v_prev.rank) < 6 then
      v_amount := least(v_amount, greatest(0, 100 - (to_jsonb(v_prev)->>v_stat)::int));
    end if;
    v_gain := v_gain || jsonb_build_object(v_stat, v_amount);
  end loop;

  if v_main_sets>0 then
    insert into training_credit values(v_user_id,v_fraction)
      on conflict(hunter) do update set fractions=excluded.fractions;
  end if;
  if v_main_sets>0 or (v_base_xp>0 and v_blocks_done>0) then
    update progression_state set
      level=v_new_level, xp=v_new_xp, coins=coins+v_coins,
      claimed_reward_ids=case when v_reward is null then claimed_reward_ids else claimed_reward_ids || jsonb_build_array(v_reward) end,
      strength=strength+(v_gain->>'strength')::int, speed=speed+(v_gain->>'speed')::int,
      stamina=stamina+(v_gain->>'stamina')::int, discipline=discipline+(v_gain->>'discipline')::int,
      streak_days=case (last_session_date at time zone 'Asia/Manila')::date
        when v_today then streak_days when v_today-1 then streak_days+1
        when v_today-2 then case when exists(select from skill_equips where user_id=v_user_id and skill_id='streak-guard')
          then streak_days+1 else 1 end else 1 end,
      last_session_date=now(), total_sessions_completed=total_sessions_completed+v_completed::int,
      high_sqs_session_count=high_sqs_session_count+(v_completed and v_sqs>=85)::int,
      just_right_streak=case when jsonb_array_length(v_feedback)=0 then just_right_streak
        when (select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right') >= jsonb_array_length(v_feedback)*0.6
        then just_right_streak+1 else 0 end,
      recent_session_sqs=case when jsonb_array_length(recent_session_sqs)>=10 then recent_session_sqs-0
        else recent_session_sqs end || jsonb_build_array(v_sqs),
      sessions_by_type=jsonb_set(sessions_by_type,array[v_workout_type],
        to_jsonb(coalesce((sessions_by_type->>v_workout_type)::int,0)+v_completed::int)),
      sqs_history=sqs_history || jsonb_build_array(jsonb_build_object('sqs',v_sqs,'recordedAt',now())),
      night_session_count=night_session_count + (v_completed and extract(hour from timezone('Asia/Manila',now())) in (22,23,0,1,2,3,4))::int
    where user_id=v_user_id returning * into v_new;
    update progression_state set stat_history=stat_history || jsonb_build_array(jsonb_build_object(
      'strength',v_new.strength,'speed',v_new.speed,'stamina',v_new.stamina,'discipline',v_new.discipline,'recordedAt',now()))
      where user_id=v_user_id;
    update adaptation_profile set
      recent_too_easy_count=recent_too_easy_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-easy'),
      recent_too_hard_count=recent_too_hard_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-hard'),
      recent_just_right_count=recent_just_right_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right'),
      recent_completion_ratios=recent_completion_ratios || jsonb_build_array(v_completion_ratio),
      last_prescribed_workout_types=last_prescribed_workout_types || jsonb_build_array(v_workout_type),
      next_session_tuning=case when v_main_sets>0 then '{}'::jsonb else next_session_tuning end
      where user_id=v_user_id;
  end if;

  if v_load>0 then
    v_fatigue:=least(100,v_fatigue+v_load);
    update fatigue_state set fatigue_value=v_fatigue,fatigue_state=sysfit_fatigue_state_for_value(v_fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(v_fatigue),last_session_at=now() where user_id=v_user_id;
  end if;

  insert into public.session_runs (
    user_id,
    mission_id,
    mission_title,
    workout_type,
    tier,
    focus_archetype,
    focus_label,
    elapsed_seconds,
    pause_seconds,
    pause_count,
    sqs,
    sqs_components,
    base_xp,
    awarded_xp,
    completion_ratio,
    blocks_done,
    total_blocks
  )
  values (
    v_user_id,
    coalesce(v_session ->> 'missionId', 'unknown-session'),
    coalesce(v_session ->> 'missionTitle', 'Session'),
    v_workout_type,
    coalesce(v_session ->> 'tier', 'foundation'),
    nullif(v_session ->> 'focusArchetype', ''),
    nullif(v_session ->> 'focusLabel', ''),
    coalesce((v_session ->> 'elapsedSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseSeconds')::integer, 0),
    coalesce((v_session ->> 'pauseCount')::integer, 0),
    v_sqs,
    coalesce(v_session -> 'sqsComponents', '{}'::jsonb),
    v_base_xp,
    v_awarded_xp,
    v_completion_ratio,
    v_blocks_done,
    v_total_blocks
  )
  returning id into v_session_run_id;

  insert into public.session_blocks (
    session_run_id,
    block_index,
    exercise_name,
    phase,
    target_sets,
    target_reps,
    completed_sets,
    completed_reps,
    rest_seconds,
    done
  )
  select
    v_session_run_id,
    coalesce((block.value ->> 'blockIndex')::integer, block.ordinality - 1),
    coalesce(block.value ->> 'exerciseName', 'Unknown exercise'),
    nullif(block.value ->> 'phase', ''),
    coalesce((block.value ->> 'targetSets')::integer, 0),
    coalesce(block.value ->> 'targetReps', '0'),
    coalesce((block.value ->> 'completedSets')::integer, 0),
    coalesce((block.value ->> 'completedReps')::integer, 0),
    coalesce((block.value ->> 'restSeconds')::integer, 0),
    coalesce((block.value ->> 'done')::boolean, false)
  from jsonb_array_elements(v_blocks) with ordinality as block(value, ordinality);

  insert into public.session_feedback (session_run_id, feedback_type)
  select
    v_session_run_id,
    feedback.value #>> '{}'
  from jsonb_array_elements(v_feedback) as feedback(value);

  v_result := jsonb_build_object(
    'sessionRunId',v_session_run_id,'prevLevel',v_prev.level,'newLevel',v_new_level,
    'leveledUp',v_new_level>v_prev.level,'awardedXp',v_awarded_xp,'completionRatio',v_completion_ratio,
    'awardedCoins',v_coins,'missionXp',v_bonus,'skillXp',v_skill_xp,'statDeltas',v_gain,
    'mainSets',v_main_sets,'baseXp',v_base_xp,'statProgress',v_fraction,'missionProgress',v_progress,'loadPoints',v_load,
    'weeklyRepeat',coalesce(not v_daily and v_completed and v_credited=v_today,false),'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- Return one entry per movement even after hundreds of newer sets in other exercises.
create function public.latest_training_weights() returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(w)),'[]') from (
    select distinct on (exercise_name) exercise_name,weight_kg,set_count,logged_at
    from weight_logs where user_id=auth.uid() order by exercise_name,logged_at desc,id desc
  ) w
$$;
revoke execute on function public.latest_training_weights() from public,anon;
grant execute on function public.latest_training_weights() to authenticated;

-- Four seven-day windows from enrollment, using the same day boundary as missions.
create table public.training_cycles (
  hunter uuid references public.profiles(id) on delete cascade,
  started date not null,
  primary key(hunter,started)
);
alter table public.training_cycles enable row level security;
revoke all on public.training_cycles from public,anon,authenticated;

create function public.start_training_cycle() returns date language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date; current_start date;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found then raise exception 'Sign in to start a program'; end if;
  select max(started) into current_start from training_cycles where hunter=player;
  if current_start>today-28 then return current_start; end if;
  insert into training_cycles values(player,today);
  return today;
end $$;

-- Only progress on comparable, completed training days in this cycle. Keep holds,
-- repetitions and optional weights distinct. Never prescribe a heavier load.
create function public.program_rules() returns jsonb language plpgsql stable security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  started_on date; week_no int; goals jsonb:='{}';
begin
  select max(started) into started_on from training_cycles where hunter=player;
  week_no:=1+(today-started_on)/7;
  if week_no in (2,3) and not exists(select from fatigue_state where user_id=player and fatigue_value>50) then
    with days as (
      select distinct on (b.exercise_name,timezone('Asia/Manila',r.created_at)::date)
        b.exercise_name name,timezone('Asia/Manila',r.created_at)::date as day,b.target_reps target,
        b.target_sets sets,b.set_weights weights,r.mission_id mission,
        b.done and r.blocks_done=r.total_blocks and coalesce(r.perceived_effort,3)<=3 ok
      from session_runs r join session_blocks b on b.session_run_id=r.id
      where r.user_id=player and r.created_at>=started_on::timestamp at time zone 'Asia/Manila'
        and b.phase='main' and b.target_reps ~ '^[0-9]+s?$' and 0<any(b.set_amounts)
      order by b.exercise_name,timezone('Asia/Manila',r.created_at)::date desc,r.created_at desc,b.block_index desc
    ), recent as (
      select *,row_number() over(partition by name order by day desc) n from days
    )
    select coalesce(jsonb_object_agg(a.name,
      rtrim(a.target,'s')::int+case when b.ok and a.target=b.target and a.sets=b.sets and a.weights=b.weights
        then case when right(a.target,1)='s' then 5 else 1 end else 0 end),'{}')
      into goals from recent a left join recent b on b.name=a.name and b.n=2
      where a.n=1 and a.ok and (a.mission='daily-prescribed-session' or
        (b.ok and a.target=b.target and a.sets=b.sets and a.weights=b.weights));
  end if;
  return jsonb_build_object('start',started_on,'week',least(coalesce(week_no,0),5),'targets',goals);
end $$;

create function public.training_progress() returns jsonb language sql stable security definer
set search_path=public,pg_temp as $$
  with rules as (select program_rules() value), anchor as (
    select coalesce((value->>'start')::date,
      date_trunc('week',timezone('Asia/Manila',now()))::date) start_day from rules
  ), history as (
    select b.exercise_name name, b.target_reps !~ '^[0-9]+$' timed,
      timezone('Asia/Manila',r.created_at)::date as day, r.id, r.created_at, r.perceived_effort effort,
      r.total_blocks=r.blocks_done complete,b.block_index,b.done,b.set_amounts amounts,
      b.set_weights weights,b.target_reps target,b.target_sets sets,b.completed_sets full_sets
    from session_runs r join session_blocks b on b.session_run_id=r.id
    where r.user_id=auth.uid() and b.phase='main' and 0<any(b.set_amounts)
  ), ordered as (
    select *,row_number() over(partition by name,timed order by created_at desc,id,block_index desc) n
    from history
  ), movements as (
    select name,timed,max(day) last_day,
      max((select max(v) from unnest(amounts) v)) best,
      max((select max(v) from unnest(weights) v)) heaviest,
      jsonb_agg(jsonb_build_object('day',day,'amounts',amounts,'weights',weights,
        'target',target,'sets',sets,'done',done,'effort',effort) order by n) filter(where n<=5) entries
    from ordered group by name,timed
  ), weeks as (
    select i+1 as week,start_day+i*7 first_day,count(distinct day) active,
      count(distinct id) filter(where complete) sessions,coalesce(sum(full_sets),0) sets,
      count(distinct id) filter(where not complete) partial,
      count(distinct id) filter(where effort>=4) hard
    from anchor cross join generate_series(-1,3) i
    left join history on day between start_day+i*7 and start_day+i*7+6
    group by i,start_day
  )
  select value||jsonb_build_object(
    'exercises',coalesce((select jsonb_agg(to_jsonb(m) order by last_day desc,name) from movements m),'[]'),
    'weeks',(select jsonb_agg(to_jsonb(w) order by week) from weeks w))
  from rules
$$;
revoke execute on function public.training_progress(),public.program_rules(),public.start_training_cycle() from public,anon;
grant execute on function public.training_progress(),public.program_rules(),public.start_training_cycle() to authenticated;

create or replace function public.valid_training_plan(kind text, tier text, optional boolean, blocks jsonb, limits_v text[],
  tuning jsonb, practice jsonb) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare
  catalog training_catalog%rowtype; template jsonb; entry jsonb; idx int; target text;
  scale_v float8; sets_v int; max_main int; expected int; omitted int;
  main_count int:=0; warm_count int:=0; cool_count int:=0;
  candidates jsonb[]:='{}'; pool jsonb[]; keys_v jsonb[]:='{}'; item jsonb; pos int;
  main_sets int; blocked text[]; warm int; cool int;
begin
  select * into catalog from training_catalog where workout=kind;
  if not found then return false; end if;
  select dose,sets,n into scale_v,main_sets,max_main from (values
    ('foundation',0.6,2,4),('starter',0.8,2,5),('builder',1,3,5),
    ('challenger',1,3,6),('performance',1,4,6)
  ) tiers(label,dose,sets,n) where label=tier;
  if not found then return false; end if;
  select array(select movement from training_moves where limits && limits_v) into blocked;
  for entry in select value from jsonb_array_elements(catalog.exercises) loop
    target:=entry->>2;
    sets_v:=(entry->>4)::int;
    if kind<>'return' and entry->>1='main' then
      sets_v:=greatest(1,(case when sets_v=1 then 1 else main_sets end)+coalesce((tuning->>'setReduction')::int,0));
      if tuning#>>'{program,week}'='4' then
        sets_v:=greatest(1,sets_v-1);
      end if;
      if target ~ '^[0-9]+s?$' then
        target:=greatest(case when right(target,1)='s' then 5 else 1 end,
          floor(rtrim(target,'s')::float8*coalesce((tuning->>'repMultiplier')::float8,1)*scale_v+0.5)::int)::text
          ||case when right(target,1)='s' then 's' else '' end;
        if coalesce((tuning->>'repMultiplier')::numeric,1)=1 and tuning#>'{program,targets}' ? (entry->>0) then
          target:=least(rtrim(target,'s')::int+case when right(target,1)='s' then 10 else 3 end,
            greatest(rtrim(target,'s')::int,(tuning->'program'->'targets'->>(entry->>0))::int))::text
            ||case when right(target,1)='s' then 's' else '' end;
        end if;
      end if;
    end if;
    candidates:=array_append(candidates,jsonb_build_array(entry->>0,entry->>1,target,entry->3,sets_v));
  end loop;
  for entry in select value from jsonb_array_elements(blocks) order by (value->>'blockIndex')::int loop
    if entry->>'exerciseName'=any(blocked) then return false; end if;
    item:=jsonb_build_array(entry->>'exerciseName',entry->>'phase',entry->>'targetReps',entry->'restSeconds',entry->'targetSets');
    case entry->>'phase'
      when 'warm-up' then warm_count:=warm_count+1;
      when 'cool-down' then cool_count:=cool_count+1;
      when 'main' then main_count:=main_count+1;
      else return false;
    end case;
    if main_count=1 and item=practice then continue; end if;
    keys_v:=array_append(keys_v,item);
  end loop;
  if main_count<1 then return false; end if;
  <<variants>>
  for template in select value from jsonb_array_elements(catalog.variants) loop
    expected:=least(max_main,jsonb_array_length(template)-2);
    omitted:=0; warm:=0; cool:=0; pool:='{}';
    for idx in select value::int from jsonb_array_elements_text(template) loop
      item:=candidates[idx+1];
      if item->>0=any(blocked) then
        if item->>1='main' then omitted:=omitted+1; end if;
        continue;
      end if;
      if item->>1='warm-up' then warm:=1; end if;
      if item->>1='cool-down' then cool:=1; end if;
      pool:=array_append(pool,item);
    end loop;
    if warm_count<>warm or cool_count<>cool or main_count>expected
      or main_count>cardinality(pool)-warm-cool
      or (not optional and main_count<expected-omitted) then continue; end if;
    foreach item in array keys_v loop
      pos:=array_position(pool,item);
      if pos is null and optional and item->>1='main' then
        -- Time-budget workouts may reduce sets, never the target per set.
        select i into pos from generate_subscripts(pool,1) i where pool[i]-4=item-4
          and (item->>4)::int between 1 and (pool[i]->>4)::int limit 1;
      end if;
      if pos is null then continue variants; end if;
      pool[pos]:=null;
    end loop;
    return true;
  end loop;
  return false;
end $$;
revoke execute on function public.valid_training_plan(text,text,boolean,jsonb,text[],jsonb,jsonb) from public,anon,authenticated;

create or replace function public.begin_training(payload jsonb) returns boolean language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); info jsonb:=payload->'session'; run_id text:=info->>'clientRunId';
  mission text:=info->>'missionId'; kind text:=info->>'workoutType'; tier_v text:=info->>'tier';
  optional boolean:=mission in ('general-training','focus-session');
  original training_plans%rowtype; blocks_v jsonb; limits_v text[]; tuning jsonb; practice jsonb;
  b jsonb; opt jsonb; allowed jsonb; choices jsonb:='[]'; target text;
begin
  perform 1 from progression_state where user_id=player for update;
  if not found or run_id is null or length(run_id) not between 1 and 128 then raise exception 'Missing hunter or session ID'; end if;
  if mission='exam' then raise exception 'Use a camera exam in the Arena'; end if;
  if mission is null or mission not in ('first-prescribed-session','daily-prescribed-session','weekly-strength-sessions',
    'weekly-cardio-sessions','general-training','focus-session')
    or (mission='weekly-cardio-sessions' and kind<>'cardio-endurance')
    or (mission='weekly-strength-sessions' and kind not in ('upper-body','lower-body','full-body'))
    or kind is null or kind='return' then raise exception 'Workout does not match this mission'; end if;
  if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks') not between 1 and 8
    then raise exception 'Missing workout blocks'; end if;
  blocks_v:=training_blocks(payload->'blocks');
  if exists(select from jsonb_array_elements(blocks_v) with ordinality as entries(e,n)
    where e->'blockIndex' is distinct from to_jsonb(n-1) or e->>'targetSets' is null or
      (e->>'targetSets') !~ '^[1-5]$' or jsonb_typeof(e->'targetSets')<>'number'
      or (e->>'phase'='warm-up' and n<>1) or (e->>'phase'='cool-down' and n<>jsonb_array_length(blocks_v)))
    then raise exception 'Invalid training sequence'; end if;
  select * into original from training_plans where hunter=player and run_key=run_id;
  if found then
    if original.header<>training_header(info) or original.blocks<>blocks_v then raise exception 'This workout is already locked'; end if;
    return true;
  end if;
  if exists(select from session_runs where user_id=player and client_run_id=run_id) then raise exception 'Workout already saved'; end if;
  select array(select area from movement_restrictions where user_id=player and cleared_at is null
    and reported_at>now()-interval '14 days') into limits_v;
  select next_session_tuning into tuning from adaptation_profile where user_id=player;
  if mission='daily-prescribed-session' then
    tuning:=coalesce(tuning,'{}')||jsonb_build_object('program',program_rules());
    -- An exam preparation block can have a smaller target only if it matches a recorded missed stage.
    with latest as (
      select distinct on (mode) mode,results,movements,passed,finished_at from arena_runs
      where user_id=player and finished_at is not null and not interrupted order by mode,finished_at desc,id desc
    ), focus as (
      select movements[cardinality(results)] move,greatest(1,floor(results[cardinality(results)]*.7)::int) amount,passed,finished_at
      from latest where (mode='rank' and not passed) or timezone('Asia/Manila',finished_at)::date>=timezone('Asia/Manila',now())::date-7
      order by (mode='rank' and not passed) desc,finished_at desc limit 1
    )
    select jsonb_build_array(case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end,
      'main',case when move='plank' then least(30,amount)::text||'s' else least(12,amount)::text end,45,1)
      into practice from focus where not passed and move is not null and not exists(
        select from session_runs r join session_blocks b on r.id=b.session_run_id
        where r.user_id=player and r.created_at>=focus.finished_at and r.blocks_done=r.total_blocks
          and b.done and b.phase='main'
          and b.exercise_name=case move when 'squat' then 'Bodyweight squats' when 'push' then 'Push-ups' else 'Plank' end
          and (case when move='plank' then b.completed_seconds else b.completed_reps end)>0
      );
  end if;
  if optional and kind='mobility-recovery' and blocks_v#>>'{0,exerciseName}'='Cat-cow stretch' and tier_v='foundation'
    then kind:='return'; end if;
  if not valid_training_plan(kind,tier_v,optional,blocks_v,limits_v,tuning,practice)
    then raise exception 'Training plan changed. Reopen Training to refresh your exercises and targets.'; end if;
  for b in select value from jsonb_array_elements(blocks_v) loop
    allowed:=jsonb_build_array(b);
    for opt in select o from training_moves m cross join lateral jsonb_array_elements(m.alternatives) o
      join training_moves alt on alt.movement=o->>0
      where m.movement=b->>'exerciseName' and not (alt.limits && limits_v)
        and (o->>2 is null or (payload->'equipment') ? (o->>2)) loop
      target:=opt->>1;
      if target ~ '^[0-9]+$' and b->>'targetReps' ~ '^[0-9]+$' then
        target:=least(target::int,(b->>'targetReps')::int)::text;
      end if;
      allowed:=allowed||jsonb_build_array(b||jsonb_build_object('exerciseName',opt->>0,'targetReps',target));
    end loop;
    choices:=choices||jsonb_build_array(allowed);
  end loop;
  insert into training_plans(hunter,run_key,header,blocks,choices) values(player,run_id,training_header(info),blocks_v,choices);
  return true;
end $$;

create or replace function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with latest_rank as (
    select finished_at from arena_runs where user_id=auth.uid() and mode='rank' and finished_at is not null
      and not interrupted order by finished_at desc,id desc limit 1
  ), measured as (
    select movement,score,finished_at,true as benchmark from movement_checks where user_id=auth.uid() and finished_at is not null
    union all
    select a.movements[i],a.results[i],a.finished_at,false from arena_runs a,generate_subscripts(a.results,1) i
      where a.user_id=auth.uid() and a.finished_at is not null and not a.interrupted
  ), records as (
    select movement,max(score) best,
      max(score) filter(where finished_at>=now()-interval '28 days') recent,
      max(score) filter(where finished_at>=now()-interval '28 days'
        and finished_at>(select finished_at from latest_rank)) recent_since_exam,
      max(finished_at) last_at,max(score) filter(where benchmark) as benchmark,
      max(score) filter(where finished_at>(select finished_at from latest_rank)) as since_exam,
      (array_agg(score order by finished_at desc) filter(where benchmark))[1] as latest,
      count(*) filter(where benchmark) as checks
    from measured group by movement
  )
  select arena_journal_v35()||jsonb_build_object('records',
    coalesce((select jsonb_object_agg(movement,to_jsonb(r)-'movement') from records r),'{}'))
$$;
revoke execute on function public.arena_journal() from public,anon;
grant execute on function public.arena_journal() to authenticated;

create or replace function public.training_day(payload jsonb) returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$
  with page as (
    select r.id,r.created_at,r.mission_title,r.awarded_xp,r.elapsed_seconds,r.blocks_done,r.total_blocks,
      r.completed,r.arena_mode
    from player_activity r
    where r.created_at >= (payload->>'day')::date::timestamp at time zone 'Asia/Manila'
      and r.created_at < ((payload->>'day')::date+1)::timestamp at time zone 'Asia/Manila'
      and (payload->>'id' is null or (r.created_at,r.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
    order by r.created_at desc,r.id desc limit 11
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('blocks',case when p.arena_mode is null then (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name',b.exercise_name,'target',b.target_reps,'sets',b.target_sets,'amounts',b.set_amounts,'weights',b.set_weights,'done',b.done
    ) order by b.block_index),'[]') from session_blocks b where b.session_run_id=p.id
  ) when p.arena_mode='benchmark' then (
    select jsonb_build_array(jsonb_build_object(
      'name',case movement when 'push' then 'Push-ups' when 'squat' then 'Squats' else 'Forearm plank' end,
      'target',score::text||case when movement='plank' then 's' else '' end,
      'sets',1,'amounts',jsonb_build_array(score),'done',true))
    from movement_checks where id=p.id
  ) else (
    select jsonb_agg(jsonb_build_object(
      'name',case a.movements[i] when 'push' then 'Push-ups' when 'squat' then 'Squats' else 'Forearm plank' end,
      'target',a.goals[i]::text||case when a.movements[i]='plank' then 's' else '' end,
      'sets',1,'amounts',case when a.results[i] is null then '[]'::jsonb else jsonb_build_array(a.results[i]) end,
      'done',coalesce(a.results[i]>=a.goals[i],false)
    ) order by i) from arena_runs a,generate_subscripts(a.goals,1) i where a.id=p.id and i<=p.total_blocks
  ) end) order by p.created_at desc,p.id desc),'[]') from page p
$$;

commit;
