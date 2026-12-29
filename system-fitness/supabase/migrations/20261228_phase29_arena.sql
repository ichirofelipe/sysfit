begin;
-- The existing camera checks, receipt lock and unique daily/weekly rewards apply to every scored mode.
alter table public.arena_runs drop constraint arena_runs_mode_check,
  add constraint arena_runs_mode_check check(mode in ('rank','daily','weekly','raid','survival')),
  add column raid_clan text;
create index arena_finished on public.arena_runs(user_id,finished_at desc,id desc) where finished_at is not null;
create index arena_raid_week on public.arena_runs(raid_clan,period) where mode='raid' and passed;

-- Keep the existing last three stages. Add short opening tests for elite ranks.
create function public.elite_openers() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if new.target='SS' then
    new.movements:=array['squat']||new.movements;
    new.goals:=array[6]||new.goals;
  elsif new.target='SSS' then
    new.movements:=array['push','plank']||new.movements;
    new.goals:=array[3,10]||new.goals;
  end if;
  return new;
end $$;
create trigger z_elite_openers before insert on public.arena_runs for each row
  when (new.mode='rank' and cardinality(new.movements)=3) execute function public.elite_openers();

alter function public.start_arena(text) rename to start_arena_v28;
revoke execute on function public.start_arena_v28(text) from public,anon,authenticated;
create function public.start_arena(kind text) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid(); player progression_state%rowtype; run arena_runs%rowtype;
  today date:=timezone('Asia/Manila',now())::date;
  moves text[]; goals_v int[]; target_v text; team text;
begin
  select * into player from progression_state where user_id=hunter for update;
  if not found or player.pending_calibration or not exists(select from profiles where id=hunter and onboarding_completed_at is not null)
    then raise exception 'Finish calibration first'; end if;
  if kind='rank' and player.rank='SSS' then
    if (select count(distinct period) from arena_runs where user_id=hunter and mode='weekly' and passed)<3
      then raise exception 'Clear three weekly trials to qualify for Monarch'; end if;
    target_v:='Monarch';
    moves:=array['squat','push','plank','squat','push','plank'];
    goals_v:=array[6,3,10,35,30,75];
  elsif kind='survival' then
    target_v:='Survival';
    moves:=array['squat','push','plank','squat','push','plank','squat','push','plank'];
    goals_v:=array[4,2,8,8,4,15,12,6,25];
  elsif kind='raid' then
    select clan_id into team from clan_members where user_id=hunter;
    if team is null then raise exception 'Join a clan to raid'; end if;
    target_v:='Raid';
    if ((today-date '2020-01-06')/7)%2=0 then
      moves:=array['push','squat','plank']; goals_v:=array[5,10,15];
    else
      moves:=array['plank','squat','push']; goals_v:=array[20,8,5];
    end if;
  else return start_arena_v28(kind); end if;
  if kind<>'rank' and exists(select from arena_runs where user_id=hunter and mode=kind and period=today and passed)
    then raise exception 'Already cleared today. Try practice instead.'; end if;
  delete from arena_runs where user_id=hunter and finished_at is null;
  insert into arena_runs(user_id,mode,target,movements,goals,period,raid_clan)
    values(hunter,kind,target_v,moves,goals_v,today,team) returning * into run;
  return to_jsonb(run);
end $$;

create function public.validate_raid() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not exists(select from clan_members where user_id=new.user_id and clan_id=new.raid_clan)
    or timezone('Asia/Manila',new.finished_at)::date<>new.period then
    raise exception 'Clan or raid day changed. Start a new raid.';
  end if;
  return new;
end $$;
create trigger validate_raid_clear before update of passed on public.arena_runs
  for each row when (new.mode='raid' and new.passed) execute function public.validate_raid();

-- Only expose the current clan's cooperative total and the viewer's own participation.
create function public.raid_progress() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with team as (select c.id,c.name from clan_members m join clans c on c.id=m.clan_id where m.user_id=auth.uid()),
  hits as (
    select user_id from arena_runs join team on team.id=raid_clan
    where mode='raid' and passed and period>=date_trunc('week',timezone('Asia/Manila',now()))::date
  )
  select jsonb_build_object('clan',(select name from team),'damage',count(*)*2,'hunters',count(distinct user_id),
    'mine',count(*) filter(where user_id=auth.uid())*2) from hits
$$;

-- Lifetime stats are independent of the page size. Never return camera evidence or other players' attempts.
create function public.attempt_page(cursor_key jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by finished_at desc,id desc),'[]') from (
    select id,mode,target,movements,goals,results,period,passed,finished_at from arena_runs
    where user_id=auth.uid() and finished_at is not null and (cursor_key is null or
      (finished_at,id)<((cursor_key->>'finished_at')::timestamptz,(cursor_key->>'id')::uuid))
    order by finished_at desc,id desc limit 9
  ) r
$$;

create function public.arena_journal() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with history as materialized (
    select id,mode,target,movements,goals,results,period,passed,finished_at,raid_clan
    from arena_runs where user_id=auth.uid() and finished_at is not null
  ), latest as (
    select distinct on (mode) * from history order by mode,finished_at desc,id desc
  ), stages as (
    select movements[i] movement,max(results[i]) best from history,generate_subscripts(results,1) i group by 1
  ), training as (
    select case b.exercise_name when 'Push-ups' then 'push' when 'Bodyweight squats' then 'squat' when 'Plank' then 'plank' end movement,
      max(s.created_at) last_at
    from session_runs s join session_blocks b on b.session_run_id=s.id
    where s.user_id=auth.uid() and b.phase='main' and b.done and s.blocks_done=s.total_blocks and s.blocks_done>0
      and b.exercise_name in ('Push-ups','Bodyweight squats','Plank')
      and (b.completed_reps>0 and b.exercise_name<>'Plank' or b.completed_seconds>0 and b.exercise_name='Plank')
    group by 1
  ), seasons as (
    select to_char(timezone('Asia/Manila',finished_at),'YYYY-MM') season,count(*) clears from history where passed group by 1
  ), raids as (
    select distinct raid_clan,date_trunc('week',period::timestamp)::date monday from history where mode='raid' and passed
  ), victories as (
    select r.monday from raids r join arena_runs a on a.raid_clan=r.raid_clan and a.period between r.monday and r.monday+6
      and a.mode='raid' and a.passed group by r.monday,r.raid_clan having count(*)>=3 and count(distinct a.user_id)>=2
  )
  select jsonb_build_object(
    'recent',attempt_page(null),
    'latest',coalesce((select jsonb_agg(to_jsonb(l)-'raid_clan' order by finished_at desc,id desc) from latest l),'[]'),
    'promotions',coalesce((select jsonb_agg(target order by finished_at,id) from history where mode='rank' and passed),'[]'),
    'clears',(select count(*) from history where passed),
    'weekly',(select count(distinct period) from history where mode='weekly' and passed),
    'best',coalesce((select jsonb_object_agg(movement,best) from stages),'{}'),
    'practiced',coalesce((select jsonb_object_agg(movement,last_at) from training),'{}'),
    'season',to_char(timezone('Asia/Manila',now()),'YYYY-MM'),
    'seasonClears',coalesce((select clears from seasons where season=to_char(timezone('Asia/Manila',now()),'YYYY-MM')),0),
    'medals',coalesce((select jsonb_agg(season order by season desc) from seasons where clears>=8),'[]'),
    'raidWins',(select count(*) from victories),
    'raid',raid_progress(),
    'survivalBest',coalesce((select max(cardinality(results)-case when passed then 0 else 1 end) from history where mode='survival'),0)
  )
$$;

-- Inner scorer remains callable only through the phase 28 verification wrapper.
create or replace function public.submit_stage_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  run arena_runs%rowtype;
  idx int:=(payload->>'stage')::int;
  frames jsonb:=payload->'frames';
  score int; cleared boolean; elapsed int;
  current_tier text;
begin
  select rank into current_tier from progression_state where user_id=hunter for update;
  select * into run from arena_runs where id=(payload->>'id')::uuid and user_id=hunter for update;
  if not found or idx is null or idx<1 or idx>cardinality(run.results)+1 then raise exception 'Invalid stage'; end if;
  if idx<=cardinality(run.results) then return to_jsonb(run); end if;
  if run.finished_at is not null then raise exception 'Attempt ended'; end if;
  elapsed:=floor(extract(epoch from clock_timestamp()-run.ready_at)*1000);
  if elapsed not between 0 and 270000 or frames is null or (frames->-1->>0)::int>elapsed+250
    or (frames->-1->>0)::int<elapsed-25000 or (frames->0->>0)::int>10000
    then raise exception 'Stage timing expired. Please retry.'; end if;
  score:=arena_score(run.movements[idx],frames);
  cleared:=score>=run.goals[idx];
  run.results:=array_append(run.results,least(score,run.goals[idx]));
  if not cleared or idx=cardinality(run.goals) then
    run.finished_at:=clock_timestamp();
    run.passed:=cleared;
    if cleared and run.mode='rank' then
      if sysfit_rank_index(run.target)<>sysfit_rank_index(current_tier)+1 then raise exception 'Rank changed'; end if;
      update progression_state set rank=run.target,coins=coins+75 where user_id=hunter;
    elsif cleared then
      update progression_state set coins=coins+case run.mode when 'daily' then 10 when 'raid' then 10 when 'survival' then 20 else 40 end where user_id=hunter;
    end if;
  end if;
  update arena_runs set results=run.results,passed=run.passed,finished_at=run.finished_at,
    ready_at=clock_timestamp()+interval '45 seconds' where id=run.id returning * into run;
  return to_jsonb(run);
end $$;

-- Phase 28 checks individual sets before calling the training scorer through finalize_session_v27.
-- Keep XP for completed work, but do not add partial attempts together for mission rewards.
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
    select coalesce(session_units, progress * v_goal) into v_units from mission_progress
      where user_id = v_user_id and mission_id = v_mission
        and (case when v_daily then daily_key else weekly_key end) = v_period;
    -- Repeating the same easy blocks must never stand in for a complete workout.
    v_units := case
      when v_daily then greatest(coalesce(v_units,0),v_completion_ratio)
      when v_completed then least(v_goal,coalesce(v_units,0)+1)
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
    insert into mission_progress(user_id,mission_id,progress,session_units,daily_key,weekly_key,completed_at,claimed_at)
      values(v_user_id,v_mission,v_progress,v_units,case when v_daily then v_period end,
        case when not v_daily then v_period end,case when v_progress=1 then now() end,case when v_progress=1 then now() end)
      on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
        daily_key=excluded.daily_key, weekly_key=excluded.weekly_key,
        completed_at=excluded.completed_at,claimed_at=excluded.claimed_at
      where mission_progress.progress < 1 or coalesce(mission_progress.daily_key,mission_progress.weekly_key) is distinct from v_period;
  end if;
  if v_prev.claimed_reward_ids ? v_reward then
    v_reward := null;
    v_coins := 0;
    v_bonus := 0;
    v_reward_stat := null;
  end if;

  v_fatigue := (recover_fatigue_state()->>'fatigueValue')::int;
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

  -- Match computeSessionStatDeltas, then add any once-per-period mission bonus.
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_amount := case when v_stat = v_primary then ceil(v_blocks_done * 0.5)
      when v_stat = v_secondary and v_completion_ratio >= 0.6 then ceil(v_blocks_done * 0.2) else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_amount := greatest(v_amount, ceil(v_blocks_done * 0.15));
    end if;
    if v_stat = v_reward_stat then
      v_amount := v_amount + case v_goal when 1 then 2 when 2 then 4 else 5 end;
    end if;
    if sysfit_rank_index(v_prev.rank) < 6 then
      v_amount := least(v_amount, greatest(0, 100 - (to_jsonb(v_prev)->>v_stat)::int));
    end if;
    v_gain := v_gain || jsonb_build_object(v_stat, v_amount);
  end loop;

  if v_blocks_done > 0 then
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
    v_fatigue := least(100,v_fatigue + v_blocks_done*6);
    update fatigue_state set fatigue_value=v_fatigue, fatigue_state=sysfit_fatigue_state_for_value(v_fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(v_fatigue),last_session_at=now() where user_id=v_user_id;
    update adaptation_profile set
      recent_too_easy_count=recent_too_easy_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-easy'),
      recent_too_hard_count=recent_too_hard_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-hard'),
      recent_just_right_count=recent_just_right_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right'),
      recent_completion_ratios=recent_completion_ratios || jsonb_build_array(v_completion_ratio),
      last_prescribed_workout_types=last_prescribed_workout_types || jsonb_build_array(v_workout_type),
      next_session_tuning='{}'
      where user_id=v_user_id;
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
    'missionProgress',v_progress,'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- Page before joining identities. Cursor uses both timestamp and ID so ties are stable.
create index feed_page_order on public.feed_posts(created_at desc,id desc);
create index feed_discussion_order on public.feed_comments(parent_post,created_at desc,id desc);
create function public.feed_page(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  with page as (
    select p.* from feed_posts p where
      (payload->>'id' is null or (p.created_at,p.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
      and case payload->>'filter'
        when 'following' then exists(select from social_follows where follower_user_id=auth.uid() and following_user_id=p.user_id)
        when 'mine' then p.user_id=auth.uid()
        when 'clan' then p.is_clan
        when 'public' then not p.is_clan and p.user_id<>auth.uid()
        when 'all' then true else false end
    order by p.created_at desc,p.id desc limit 13
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object(
    'comments_count',(select count(*) from feed_comments where parent_post=p.id),
    'liked',exists(select from feed_reactions where post_id=p.id and user_id=auth.uid())
  ) order by p.created_at desc,p.id desc),'[]') from page p
$$;
create function public.discussion_page(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id desc),'[]') from (
    select id,post_id,user_id,hunter_name,rank_key,text,created_at from feed_comments
    where parent_post=(payload->>'post_id')::uuid and
      (payload->>'id' is null or (created_at,id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
    order by created_at desc,id desc limit 21
  ) r
$$;
create function public.profile_likes(hunter uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('total',(select count(*) from feed_reactions r join feed_posts p on p.id=r.post_id where p.user_id=hunter),
    'recent',coalesce((select jsonb_agg(to_jsonb(t) order by created_at desc) from (
      select r.post_id,r.user_id,r.created_at,left(p.content,35) content from feed_reactions r join feed_posts p on p.id=r.post_id
        where p.user_id=hunter order by r.created_at desc limit 50
    ) t),'[]'))
$$;

revoke execute on function public.start_arena(text),public.arena_journal(),public.attempt_page(jsonb),public.raid_progress(),
 public.feed_page(jsonb),public.discussion_page(jsonb),public.profile_likes(uuid) from public,anon;
grant execute on function public.start_arena(text),public.arena_journal(),public.attempt_page(jsonb),public.raid_progress(),
 public.feed_page(jsonb),public.discussion_page(jsonb),public.profile_likes(uuid) to authenticated;
commit;
