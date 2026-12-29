begin;

-- Resolve each missed day under the schedule in effect on that day.
create table public.training_schedules (
  hunter uuid not null references public.profiles(id) on delete cascade,
  effective date not null, weekdays int[] not null, primary key(hunter,effective)
);
alter table public.training_schedules enable row level security;
revoke all on public.training_schedules from public,anon,authenticated;
insert into public.training_schedules select user_id,'-infinity',weekdays from public.training_preferences;

create function public.record_training_schedule() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  insert into training_schedules values(new.user_id,timezone('Asia/Manila',now())::date,new.weekdays)
    on conflict(hunter,effective) do update set weekdays=excluded.weekdays;
  return new;
end $$;
create trigger save_schedule after insert or update of weekdays on public.training_preferences
  for each row execute function public.record_training_schedule();

create function public.was_planned_rest(player uuid,previous_day date,today date) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select today-previous_day between 2 and 7 and not exists(
    select from generate_series(1,least(6,today-previous_day-1)) i
    where extract(isodow from previous_day+i)::int=any(coalesce(
      (select weekdays from training_schedules where hunter=player and effective<=previous_day+i
        order by effective desc limit 1),array[1,2,4,5,6])))
$$;
revoke execute on function public.was_planned_rest(uuid,date,date) from public,anon,authenticated;

create or replace function public.refresh_training_streak() returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid();
  today date:=timezone('Asia/Manila',now())::date;
  previous_day date;
  days int;
begin
  select streak_days,timezone('Asia/Manila',last_session_date)::date into days,previous_day
    from progression_state where user_id=player for update;
  if not found or days=0 or previous_day in (today,today-1) then return days; end if;
  if previous_day=today-2 and exists(select from skill_equips where user_id=player and skill_id='streak-guard')
    then return days; end if;
  if was_planned_rest(player,previous_day,today) then return days; end if;
  update progression_state set streak_days=0 where user_id=player;
  return 0;
end $$;

create or replace function public.honor_rest_days() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if new.streak_days=1 and old.streak_days>0 and was_planned_rest(new.user_id,
    timezone('Asia/Manila',old.last_session_date)::date,timezone('Asia/Manila',new.last_session_date)::date)
  then new.streak_days:=old.streak_days+1; end if;
  return new;
end $$;

-- Logging full rest first is provisional. Undo only the actual reduction, once,
-- before the next measured effort on that same day. Sleep is independent.
create function public.fatigue_before_effort() returns int language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  value_now int:=(recover_fatigue_state()->>'fatigueValue')::int;
  restored int;
begin
  delete from recovery_entries where user_id=auth.uid() and day=timezone('Asia/Manila',now())::date
    and kind='rest' and choice='full-rest' returning reduction into restored;
  return least(100,value_now+coalesce(restored,0));
end $$;
revoke execute on function public.fatigue_before_effort() from public,anon,authenticated;

create or replace function public.log_recovery(payload jsonb) returns jsonb language plpgsql security definer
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
  if entry='rest' and selection='full-rest' and exists(
    select from fatigue_state where user_id=hunter and timezone('Asia/Manila',last_session_at)::date=today
  ) then raise exception 'Activity already recorded today. Choose active recovery or passive rest.'; end if;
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

create or replace function public.submit_arena_stage(payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare r arena_runs%rowtype; idx integer:=(payload->>'stage')::int; result jsonb;
  amount int; target int; fatigue int; duration_ms int;
begin
  perform 1 from progression_state where user_id=auth.uid() for update;
  select * into r from arena_runs where id=(payload->>'id')::uuid and user_id=auth.uid() for update;
  if not found or r.presence_at is null then raise exception 'Complete the live camera check first'; end if;
  if idx<=cardinality(r.results) then return submit_stage_v27(payload); end if;
  if coalesce((payload#>>'{frames,0,0}')::int,901)>900 then raise exception 'Camera tracking started too late'; end if;
  result:=submit_stage_v27(payload);
  if (result->'results'->>(idx-1))::int>=(result->'goals'->>(idx-1))::int then
    insert into stage_traces(fingerprint,run_id) values(md5((payload->'frames')::text),r.id)
      on conflict do nothing;
    if not found then raise exception 'Duplicate movement recording. Start a fresh trial.'; end if;
  end if;
  -- Only a newly accepted stage reaches here. Duplicate retries exit above, and
  -- failed transaction checks roll back the movement, fatigue and timer together.
  amount:=(result->'results'->>(idx-1))::int;
  target:=(result->'goals'->>(idx-1))::int;
  if amount>0 then
    duration_ms:=greatest(0,(payload#>>'{frames,-1,0}')::int-(payload#>>'{frames,0,0}')::int);
    update arena_runs set active_ms=active_ms+duration_ms where id=r.id;
    fatigue:=least(100,fatigue_before_effort()+ceil(6.0*amount/target)::int);
    update fatigue_state set fatigue_value=fatigue, fatigue_state=sysfit_fatigue_state_for_value(fatigue),
      recovery_speed=sysfit_fatigue_recovery_for_value(fatigue),last_session_at=now() where user_id=r.user_id;
    result:=result||jsonb_build_object('active_ms',r.active_ms+duration_ms);
  end if;
  return result;
end $$;

-- A hunter contributes once per UTC+8 date to the clan goal. A war uses the
-- best complete session for that date, including upgrades, in the same clan.
drop trigger credit_clan_session on public.session_runs;
drop trigger credit_war_session on public.session_runs;
drop function public.credit_clan_session();
drop function public.credit_war_session();
create table public.clan_training_days (
  hunter uuid not null references public.profiles(id) on delete cascade,
  day date not null, team text not null, primary key(hunter,day)
);
create table public.war_training_days (
  war uuid not null references public.clan_wars(id) on delete cascade,
  hunter uuid not null references public.profiles(id) on delete cascade,
  day date not null, points int not null, primary key(war,hunter,day)
);
alter table public.clan_training_days enable row level security;
alter table public.war_training_days enable row level security;
revoke all on public.clan_training_days,public.war_training_days from public,anon,authenticated;

create function public.credit_training_day() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  today date:=timezone('Asia/Manila',new.created_at)::date;
  monday date:=date_trunc('week',today::timestamp)::date;
  team_v text; tier text; battle record; score int; prior int;
begin
  select m.clan_id,p.rank into team_v,tier from clan_members m join progression_state p on p.user_id=m.user_id
    where m.user_id=new.user_id;
  if not found or sysfit_rank_index(tier)<2 then return new; end if;
  select case when sum(completed_sets)>=6 then 2 else 1 end into score from session_blocks
    where session_run_id=new.id and phase='main' and done having count(*)>0;
  if not found then return new; end if;
  insert into clan_training_days values(new.user_id,today,team_v) on conflict do nothing;
  if found then
    update clan_members set sessions=case when contribution_week=monday then sessions+1 else 1 end,
      contribution_week=monday,hunter_rank=tier where user_id=new.user_id and clan_id=team_v;
  end if;
  if sysfit_rank_index(tier)<3 or not exists(select from clan_training_days
    where hunter=new.user_id and day=today and clan_training_days.team=team_v)
    then return new; end if;
  for battle in select * from clan_wars where team_v in (home_id,away_id)
    and new.created_at>=starts_at and new.created_at<ends_at order by id for update loop
    select points into prior from war_training_days where hunter=new.user_id and war=battle.id and day=today;
    prior:=coalesce(prior,0);
    if score<=prior then continue; end if;
    insert into war_training_days values(battle.id,new.user_id,today,score)
      on conflict(war,hunter,day) do update set points=excluded.points;
    update clan_wars set home_score=home_score+(team_v=home_id)::int*(score-prior),
      away_score=away_score+(team_v=away_id)::int*(score-prior) where id=battle.id;
  end loop;
  return new;
end $$;
-- The first receipt is written after the blocks, before any daily/weekly bonus merge.
create trigger credit_training_day after update of receipt on public.session_runs for each row
  when (old.receipt is null and new.receipt is not null and new.blocks_done=new.total_blocks and new.total_blocks>0)
  execute function public.credit_training_day();

-- Preserve existing claims. Seed today's credit for a rollout in mid-week.
alter table public.mission_progress add column last_credit_day date;
update public.mission_progress m set last_credit_day=timezone('Asia/Manila',now())::date
where m.mission_id in ('weekly-strength-sessions','weekly-cardio-sessions')
  and m.weekly_key=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD')
  and exists(select from public.session_runs s where s.user_id=m.user_id and s.blocks_done=s.total_blocks
    and s.blocks_done>0 and timezone('Asia/Manila',s.created_at)::date=timezone('Asia/Manila',now())::date
    and (s.mission_id=m.mission_id or s.receipt->>'weeklyMission'=m.mission_id));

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
    earned:=earned+28*full_sets;
    normalized:=normalized||jsonb_build_array(b||jsonb_build_object('completedSets',full_sets,
      'loadPoints',ceil(6.0*volume/(dose*greatest(1,(b->>'targetSets')::int)))::int));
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
  -- Warm-up and cooldown sets still count for base XP and fatigue.
  v_gain := '{}'::jsonb;
  foreach v_stat in array array['strength','speed','stamina','discipline'] loop
    v_amount := case when v_stat = v_primary then ceil(v_main_sets * 0.25)
      when v_stat = v_secondary and v_main_ratio >= 0.6 then ceil(v_main_sets * 0.1) else 0 end;
    if v_stat='discipline' and (v_completion_ratio=1 or (v_session->>'disciplineFocus')::boolean) then
      v_amount := greatest(v_amount, ceil(v_main_sets * 0.075));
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
    update adaptation_profile set
      recent_too_easy_count=recent_too_easy_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-easy'),
      recent_too_hard_count=recent_too_hard_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='too-hard'),
      recent_just_right_count=recent_just_right_count+(select count(*) from jsonb_array_elements_text(v_feedback) f where f='just-right'),
      recent_completion_ratios=recent_completion_ratios || jsonb_build_array(v_completion_ratio),
      last_prescribed_workout_types=last_prescribed_workout_types || jsonb_build_array(v_workout_type),
      next_session_tuning='{}'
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
    'missionProgress',v_progress,'loadPoints',v_load,
    'weeklyRepeat',coalesce(not v_daily and v_completed and v_credited=v_today,false),'examPassed',false);
  update session_runs set client_run_id=v_key, receipt=v_result where id=v_session_run_id;
  return v_result;
end;
$$;
revoke execute on function public.finalize_training_v23(jsonb) from public,authenticated,anon;

-- The daily reward and direct weekly mission share the same per-category credit day.
create or replace function public.finalize_session_v27(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  hunter uuid:=auth.uid();
  result jsonb;
  workout text:=payload#>>'{session,workoutType}';
  mission text;
  week_key text:=to_char(date_trunc('week',timezone('Asia/Manila',now())),'YYYY-MM-DD');
  units numeric;
  today date:=timezone('Asia/Manila',now())::date;
  credited date;
  goal int;
  reward text;
  bonus int;
  lvl int;
  points int;
  strength_bonus int;
  stamina_bonus int;
begin
  if payload#>>'{session,missionId}'='exam' or payload#>>'{session,examTarget}' is not null then
    raise exception 'Use a camera exam in the Arena';
  end if;
  -- One transaction and one idempotent receipt for both daily and weekly credit.
  perform 1 from progression_state where user_id=hunter for update;
  select receipt into result from session_runs where user_id=hunter and client_run_id=payload#>>'{session,clientRunId}';
  if found then return result; end if;
  result:=finalize_training_v23(payload);
  if payload#>>'{session,missionId}' is distinct from 'daily-prescribed-session'
    or (result->>'awardedCoins')::int<>25 then return result; end if;
  if workout='cardio-endurance' then
    mission:='weekly-cardio-sessions'; goal:=2; bonus:=200;
  elsif workout in ('upper-body','lower-body','full-body') then
    mission:='weekly-strength-sessions'; goal:=3; bonus:=320;
  else return result; end if;
  reward:='mission-complete-'||mission||'-'||week_key;
  select coalesce(session_units,progress*goal),last_credit_day into units,credited from mission_progress
    where user_id=hunter and mission_id=mission and weekly_key=week_key;
  if units>=goal or credited=today then return result; end if;
  units:=least(goal,coalesce(units,0)+1);
  insert into mission_progress(user_id,mission_id,progress,session_units,weekly_key,last_credit_day,completed_at,claimed_at)
    values(hunter,mission,round(units/goal,4),units,week_key,today,case when units>=goal then now() end,case when units>=goal then now() end)
    on conflict(user_id,mission_id) do update set progress=excluded.progress,session_units=excluded.session_units,
      weekly_key=excluded.weekly_key,last_credit_day=excluded.last_credit_day,completed_at=excluded.completed_at,claimed_at=excluded.claimed_at;
  result:=result||jsonb_build_object('weeklyMission',mission,'weeklyUnits',units);
  if units>=goal then
    select level,xp+bonus,
      case when goal<>3 then 0 when sysfit_rank_index(rank)<6 then least(5,greatest(0,100-strength)) else 5 end,
      case when goal<>2 then 0 when sysfit_rank_index(rank)<6 then least(4,greatest(0,100-stamina)) else 4 end
      into lvl,points,strength_bonus,stamina_bonus from progression_state where user_id=hunter;
    while points>=sysfit_xp_for_level(lvl) loop
      points:=points-sysfit_xp_for_level(lvl); lvl:=lvl+1;
    end loop;
    update progression_state set xp=points,level=lvl,coins=coins+60,
      strength=strength+strength_bonus,stamina=stamina+stamina_bonus,
      stat_history=jsonb_set(stat_history,'{-1}',(stat_history->-1)||jsonb_build_object(
        'strength',strength+strength_bonus,'stamina',stamina+stamina_bonus)),
      claimed_reward_ids=claimed_reward_ids||jsonb_build_array(reward) where user_id=hunter;
    result:=result||jsonb_build_object('newLevel',lvl,'leveledUp',lvl>(result->>'prevLevel')::int,
      'missionXp',80+bonus,'awardedXp',(result->>'awardedXp')::int+bonus,'awardedCoins',85,
      'statDeltas',(result->'statDeltas')||jsonb_build_object(
        'strength',(result#>>'{statDeltas,strength}')::int+strength_bonus,
        'stamina',(result#>>'{statDeltas,stamina}')::int+stamina_bonus));
  end if;
  update session_runs set receipt=result,awarded_xp=(result->>'awardedXp')::int where id=(result->>'sessionRunId')::uuid;
  return result;
end $$;

commit;
