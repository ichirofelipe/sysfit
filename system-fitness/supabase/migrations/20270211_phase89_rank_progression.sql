-- Apply after phase 88, before releasing the new rank previews.
begin;
set local lock_timeout='5s';

-- Single source for the exam, assessment thresholds and same-rank monster pace.
-- Each triple is squats, push-ups, then seconds of forearm plank.
create function public.rank_exam_plan(target text)
returns table(physical int,quick int,goals int[])
language sql immutable set search_path=public,pg_temp as $$
  select p.physical,p.quick,p.goals from (values
    ('D',10,10,array[6,3,10]),
    ('C',30,20,array[12,7,20]),
    ('B',55,50,array[20,12,35]),
    ('A',85,80,array[28,18,50]),
    ('S',120,115,array[10,6,15,30,20,55]),
    ('SS',165,155,array[18,11,30,34,23,65]),
    ('SSS',210,200,array[26,18,45,40,28,80]),
    ('Monarch',260,250,array[16,10,30,26,18,45,44,32,90])
  ) p(tier,physical,quick,goals) where tier=target
$$;
revoke execute on function public.rank_exam_plan(text) from public,anon,authenticated;

-- The phase 75 wrapper also checks that all five measurements are current.
create or replace function public.assessment_gate_70(player uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  with target as (
    select (array['D','C','B','A','S','SS','SSS','Monarch'])[1+sysfit_rank_index(rank)] tier
    from progression_state where user_id=player
  ), goal as (
    select tier,jsonb_build_object('strength',physical,'speed',quick,'stamina',physical,
      'agility',quick,'endurance',physical) requirements
    from target cross join lateral rank_exam_plan(tier)
  ), latest as (
    select finished,scores from hunter_assessments where hunter=player and finished is not null order by finished desc limit 1
  )
  select jsonb_build_object('target',tier,'requirements',requirements,'qualified',
    coalesce(finished>now()-interval '60 days' and not exists(
      select from jsonb_each_text(requirements) r where coalesce((scores->>r.key)::int,-1)<r.value::int),false))
    from goal left join latest on true
$$;

-- Leave the existing eligibility checks and non-rank formats intact. PostgreSQL
-- fires these triggers in name order. Apply the final plan after zy_arena_format
-- and zy_encounter_rules, before zz_trial_movements checks restrictions.
drop trigger if exists z_elite_openers on public.arena_runs;
drop function if exists public.elite_openers();

create function public.apply_rank_exam_plan() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  select goals into strict new.goals from public.rank_exam_plan(new.target);
  new.movements:=array(select (array['squat','push','plank'])[1+(i-1)%3]
    from generate_subscripts(new.goals,1) i order by i);
  return new;
end $$;
revoke execute on function public.apply_rank_exam_plan() from public,anon,authenticated;

create trigger zy_rank_exam_plan before insert on public.arena_runs
  for each row when (new.mode='rank' and new.finished_at is null)
  execute function public.apply_rank_exam_plan();

-- Keep completed tests and in-flight measurements on the original scale.
-- rating_version still distinguishes run vs squat and earlier durations.
alter table public.hunter_assessments add column rating_cap smallint not null default 100
  check (rating_cap in (100,300));

create function public.hunter_rating(idx int, amount int, outdoor boolean) returns int
language sql immutable strict set search_path=public,pg_temp as $$
  select case when idx=4 and not outdoor then least(20,amount)
    else least(300,round(300.0*amount/(array[45,60,55,300,50])[idx])::int) end
$$;
revoke execute on function public.hunter_rating(int,int,boolean) from public,anon,authenticated;

-- Install the complete functions. Equivalent older expressions, SQL editor
-- formatting and line endings do not affect the upgrade.

CREATE OR REPLACE FUNCTION public.measurement_records(player uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with history as (
    select k,finished,rating_cap,results[i] raw,(scores->>k)::int rating,
      (i=2 and boxing is null) legacy,
      case when i in (2,4) then rating_version end rules
    from hunter_assessments
    cross join unnest(array['strength','agility','endurance','speed','stamina']) with ordinality keys(k,i)
    where hunter=player and finished is not null and (test_index is null or i=test_index)
      and scores->>k is not null
  ), events as (
    select *,row_number() over(partition by k order by finished desc) n
    from history h where not legacy or not exists(
      select from history r where r.k=h.k and not r.legacy
    )
  ), records as (
    select k,jsonb_build_object(
      'legacy',bool_or(legacy),'finished',max(finished),'count',count(*),
      -- The latest method determines the displayed best. Never compare metres with reps.
      'best',case when k<>'speed' then max(raw)
        when max(rules) filter(where n=1)=4 then max(raw) filter(where rules=4)
        when max(rules) filter(where n=1) in (2,3) then max(raw) filter(where rules in (2,3))
        else max(raw) filter(where rules=1) end,
      'previousBest',case when k='speed' and max(rules)>1 then max(raw) filter(where rules=1) end,
      'squatBest',case when k='speed' then max(raw) filter(where rules in (2,3)) end,
      'runBest',case when k='speed' then max(raw) filter(where rules=4) end,
      'next',(((max(finished) at time zone 'Asia/Manila')::date+1)::timestamp at time zone 'Asia/Manila'),
      'recent',jsonb_agg(jsonb_build_object('at',finished,'raw',raw,'rating',rating,'rules',rules,'cap',rating_cap) order by n) filter(where n<=12)
    ) record from events group by k
  ) select coalesce(jsonb_object_agg(k,record),'{}') from records
$function$;

CREATE OR REPLACE FUNCTION public.hunter_assessment_78(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  replay jsonb; elapsed int; segment_ms int; sample_count int;
  names text[]:='{strength,agility,endurance,speed,stamina}'; moves text[]:='{push,squat,plank,squat,squat}';
  durations int[]:='{45,24,60,45,60}'; limits int[]:='{30,44,55,35,32}';
  t timestamptz; idx int; duration int; k text; frames jsonb; signature text; raw int; rating int; raw_score int;
  outdoor boolean:=false;
  current_scores jsonb; prior_raw int; result jsonb; consistency int; records jsonb;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  perform 1 from progression_state where user_id=me for update;
  if not found or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  t:=clock_timestamp();
  select * into a from hunter_assessments where hunter=me and finished is null;
  if a.id is not null and a.test_index is null and a.opened>t-interval '45 minutes' then
    -- A pending legacy battery cannot start a new reaction stage.
    if cardinality(a.results)=1 and cmd in ('begin','submit','checkpoint') then
      raise exception 'Previous assessment format expired. Start individual tests after the session expires.';
    end if;
    return hunter_assessment_70(payload);
  end if;
  if a.id is not null and (a.test_index is null or t>a.started+make_interval(secs=>case
    when a.rating_version=4 then 80
    when a.test_index=4 and a.rating_version=1 then 50
    when a.boxing is null then durations[a.test_index]+20
    else coalesce((a.boxing->>'last')::int,0)/1000.0+35 end)) then
    delete from hunter_assessments where id=a.id;
    a.id:=null;
  end if;
  if a.id is not null and a.rating_version=1 then
    durations[4]:=30; limits[4]:=18; limits[2]:=40;
  end if;
  outdoor:=a.id is not null and a.rating_version=4;
  if cmd in ('begin','submit','checkpoint','retry') then
    if cmd='begin' then
      idx:=(payload->>'stage')::int;
      if payload->>'protocol' is distinct from 'individual' or idx is null or idx not between 1 and 5
        then raise exception 'Update SYSFIT to choose an individual assessment'; end if;
      if a.id is not null then raise exception 'Another check is active. Reload to reset it.'; end if;
      if idx=4 then
        outdoor:=coalesce(payload->>'speedMethod'='run',false);
        if coalesce(payload->>'speedMethod','') not in ('run','squat')
          or payload->>'speedSeconds' is distinct from (case when outdoor then '60' else '45' end)
          then raise exception 'Update SYSFIT and choose the outdoor run or 45-second squat test'; end if;
      end if;
      if idx=2 and payload->>'agilityMode' is distinct from 'boxing' then
        raise exception 'Update SYSFIT to measure Agility with shadow boxing';
      end if;
    else
      if a.id is null or a.nonce is null or payload->>'nonce' is distinct from a.nonce::text
        then raise exception 'Test expired or changed. Reload and try again.'; end if;
      idx:=a.test_index;
      if idx=2 and a.boxing is null and cmd<>'retry' then
        raise exception 'Reset the interrupted Agility check and start again';
      end if;
    end if;
    duration:=case when outdoor then 60 else durations[idx] end; k:=names[idx];
    if cmd='retry' then
      delete from hunter_assessments where id=a.id;
      a.id:=null;
    else
      if exists(select from movement_restrictions where user_id=me and cleared_at is null
        and reported_at>t-interval '14 days' and (
          (area='upper-body' and idx in (1,2,3)) or (area='lower-body' and idx in (2,4,5))
          or (area='general-fatigue' and outdoor)
          or (area='core-back' and idx in (2,3)))) then raise exception 'Review active movement restrictions'; end if;
      if exists(select from hunter_assessments where hunter=me and (test_index is null or test_index=idx)
        and (finished at time zone 'Asia/Manila')::date=(t at time zone 'Asia/Manila')::date)
        then raise exception 'Already assessed today. Try private practice.'; end if;
      if cmd='begin' then
        insert into hunter_assessments(hunter,test_index,rating_cap,results,started,nonce,rating_version,boxing)
          values(me,idx,300,array_fill(null::int,array[5]),t,gen_random_uuid(),
            case when outdoor then 4 when idx=4 then 3 else 2 end,
            case when idx=2 then jsonb_build_object('seed',1+floor(random()*2147483646)::bigint) end)
          returning * into a;
      else
        frames:=payload->'frames';
        if outdoor then
          raw:=speed_run_metres(frames,cmd='checkpoint');
          if cmd='checkpoint' then
            if a.checkpoint is not null or t-a.started not between interval '30 seconds' and interval '42 seconds'
              then raise exception 'Missed live GPS check. Retry with a stable connection.'; end if;
            update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if t-a.started not between interval '60 seconds' and interval '80 seconds'
            then raise exception 'Incomplete outdoor run'; end if;
          if a.checkpoint is null or a.checkpoint is distinct from (
            select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as f(e,n) where n<=a.samples
          ) then raise exception 'Live GPS samples missing or changed'; end if;
          signature:=md5(frames::text);
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate GPS recording'; end if;
        elsif idx=2 then
          replay:=boxing_segment(a.boxing,frames);
          elapsed:=(replay->>'last')::int;
          segment_ms:=elapsed-coalesce((a.boxing->>'last')::int,0);
          sample_count:=coalesce(a.samples,0)+jsonb_array_length(frames);
          if segment_ms>8600 or t-a.started not between make_interval(secs=>elapsed/1000.0)
            and make_interval(secs=>elapsed/1000.0+12)
            then raise exception 'Missed live boxing check. Retry on a stable connection.'; end if;
          signature:=md5(coalesce(a.checkpoint,'')||frames::text);
          if cmd='checkpoint' then
            if segment_ms<8000 or replay->>'ended' is not null or jsonb_array_length(frames)*250<segment_ms
              then raise exception 'Incomplete live boxing check'; end if;
            update hunter_assessments set boxing=replay,checkpoint=signature,samples=sample_count where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if replay->>'ended' is null or (replay->>'misses')::int<>3 or sample_count*250<elapsed then
            raise exception 'Boxing requires continuous tracking until three misses'; end if;
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate motion recording'; end if;
          raw:=(replay->>'ended')::int/1000;
        else
          if jsonb_typeof(frames) is distinct from 'array' or (frames#>>'{0,0}')::int is distinct from 0
            then raise exception 'Missing camera evidence'; end if;
          if cmd='checkpoint' then
            if a.checkpoint is not null or t-a.started not between make_interval(secs=>duration*.5) and make_interval(secs=>duration*.5+8)
              or jsonb_array_length(frames) not between duration*2 and duration*7
              or (frames#>>'{-1,0}')::int not between duration*500 and duration*500+(case when idx=1 then 3000 else 900 end)
              then raise exception 'Missed live camera check. Retry on a stable connection.'; end if;
            if idx=1 then perform assessment_push_score(frames,false);
            else perform arena_score(moves[idx],frames); end if;
            update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
            return '{"ok":true}'::jsonb;
          end if;
          if t-a.started not between make_interval(secs=>duration) and make_interval(secs=>duration+20)
            or jsonb_array_length(frames) not between duration*4 and duration*13
            or (frames#>>'{-1,0}')::int not between duration*1000-(case when idx=1 then 3000 else 550 end) and duration*1000
            then raise exception 'Incomplete test window. Retry with continuous tracking.'; end if;
          if a.checkpoint is null or a.checkpoint is distinct from (
            select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as f(e,n) where n<=a.samples
          ) then raise exception 'Live camera samples changed. Retry this test.'; end if;
          signature:=md5(frames::text);
          if exists(select from hunter_assessments where signature=any(signatures))
            then raise exception 'Duplicate motion recording'; end if;
          raw:=case when idx=1 then assessment_push_score(frames,true) else arena_score(moves[idx],frames) end;
          perform check_relative_trace(frames);
        end if;
        select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
        -- Start a new rating history independent of previous formats.
        if a.rating_cap=300 then
          select (measured->>k)::int into prior_raw from hunter_assessments
            where hunter=me and test_index=idx and rating_cap=a.rating_cap
              and rating_version=a.rating_version and finished is not null
            order by finished desc limit 1;
        elsif idx in (2,4) then
          select (measured->>k)::int into prior_raw from hunter_assessments
            where hunter=me and test_index=idx and rating_version=a.rating_version
              and (idx<>2 or boxing is not null) and finished is not null
            order by finished desc limit 1;
        else
          prior_raw:=(prev.measured->>k)::int;
        end if;
        -- The personal best is survival time. Only successful moves award
        -- rating credit, so deliberately timing out never earns points.
        raw_score:=case when a.rating_cap=300 then
            hunter_rating(idx,case when idx=2 then (replay->>'hits')::int else raw end,outdoor)
          when outdoor then least(100,raw*100/300)
          when a.rating_version=3 then least(20,raw)
          when idx=2 then least(100,round((replay->>'hits')::int*100.0/limits[2]))
          else least(100,round(raw*100.0/limits[idx])) end;
        rating:=coalesce(round((raw_score+prior_raw)/2.0)::int,raw_score);
        consistency:=hunter_discipline(me);
        current_scores:=coalesce(prev.scores,'{}')||jsonb_build_object(k,rating,'discipline',consistency);
        update hunter_assessments set finished=t,boxing=replay,results[idx]=raw,signatures=array[signature],
          measured=coalesce(prev.measured,'{}')||jsonb_build_object(k,raw_score),scores=current_scores,
          started=null,nonce=null,checkpoint=null,samples=null where id=a.id;
        update progression_state set strength=coalesce((current_scores->>'strength')::int,strength),
          speed=coalesce((current_scores->>'speed')::int,speed),stamina=coalesce((current_scores->>'stamina')::int,stamina),
          discipline=consistency,last_calibration_date=t,pending_calibration=false,
          stat_history=coalesce(stat_history,'[]')||jsonb_build_array(current_scores||jsonb_build_object('recordedAt',t))
          where user_id=me;
        a.id:=null;
      end if;
    end if;
  elsif cmd is null or cmd not in ('view','claim') then raise exception 'Unknown assessment action'; end if;
  result:=hunter_assessment_70(case when cmd='claim' then payload else jsonb_build_object('owner',me,'action','view') end);
  records:=measurement_records(me);
  return result||jsonb_build_object('agilityMode','boxing','speedSeconds',45,'speedTarget',20,'agilityTarget',60,'ratingCap',300,
    'speedRun',jsonb_build_object('seconds',60,'meters',300,'squatCap',20),
    'pushRecoveryMs',3000,'records',records,'competitive',measurement_competitive(me),'next',null,
    'stage',case when a.id is not null then jsonb_build_object('index',a.test_index,'ready',a.ready,
      'nonce',a.nonce,'started',a.started,'results','[]'::jsonb,
      'seed',(a.boxing->>'seed')::bigint,
      'expires',a.started+make_interval(secs=>case when outdoor then 80 when a.boxing is null then durations[a.test_index]+20
        else coalesce((a.boxing->>'last')::int,0)/1000.0+35 end)) end);
end $function$;

revoke execute on function public.hunter_assessment_78(jsonb),public.measurement_records(uuid)
  from public,anon,authenticated;

-- Scouting, timed attacks and defensive chains all use this same snapshot.
-- A starter faces one hit at 5 Speed. Monster stats have no hunter ceiling.
create or replace function public.gate_enemy(tier int,wave int,higher boolean,hunter_speed int) returns jsonb
language plpgsql stable set search_path=public,pg_temp as $$
declare
  base int:=case when tier=0 then 6 else (select quick from rank_exam_plan(
    (array['D','C','B','A','S','SS','SSS','Monarch'])[tier])) end;
  speed int:=ceil(base*(1+wave*.12));
  hp int:=gate_hp(tier,wave,higher);
begin
  return jsonb_build_object('wave',wave,'boss',hp,'maxBoss',hp,'enemySpeed',speed,'fast',speed>hunter_speed,
    'hunterHits',gate_hits(hunter_speed,speed),'enemyHits',gate_hits(speed,hunter_speed),'swing',1,
    'hit',gate_hit((case wave when 0 then 17 when 1 then 32 else 24 end)+2*tier,wave,higher),
    'intent',case wave when 0 then 'Feint' when 1 then 'Crush' else 'Strike' end);
end $$;

-- Let Strength and Stamina contribute through 300. Gear and skill bonuses
-- still apply to the derived combat attributes, never to exam eligibility.

CREATE OR REPLACE FUNCTION public.dungeon_gate(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid:=auth.uid(); today date:=timezone('Asia/Manila',now())::date;
  cmd text:=payload->>'action'; move text:=payload->>'move'; p progression_state%rowtype;
  state dungeon_state%rowtype; f jsonb; kit text[]; buddy text; power int:=0; tier int;
  hp int; boss int; attack int; guard int:=0; incoming int; damage int; turn_no int;
  familiar int; elapsed numeric; cursor_pos numeric; diff numeric; grade int;
  trained boolean; quota int; loot int:=0; pair boolean; rage boolean; next_hit int; intent text;
  reset_due boolean; chill int; shade int; previous_hp int;
  defense jsonb; impact numeric; radius numeric; block text; expired boolean;
  wave int; higher boolean; target int; style int; path jsonb; first_point jsonb; point jsonb;
  travel numeric; mid_combo boolean:=false; speed int;
  swing int; strike int; strikes int; prior_damage int; followup int;
  events text:=''; poison int; ready boolean; empowered boolean:=false; crit boolean:=false; assisted boolean;
  skills jsonb; gear jsonb; assessed jsonb; boost training_days_69%rowtype; resistance numeric;
  overdue boolean:=false; upgrade boolean:=false; agility int;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  if payload->>'combat' is distinct from '5' then raise exception 'Update SYSFIT to 1.0.21 or later for chain combat.'; end if;
  select * into strict p from progression_state where user_id=me for update;
  insert into dungeon_state(hunter,stamp) values(me,today) on conflict do nothing;
  select * into strict state from dungeon_state where hunter=me for update;
  reset_due:=state.stamp<>today;
  if reset_due then state.spent:=0; state.stamp:=today; end if;
  trained:=exists(select from training_days_69 where hunter=me and day=today);
  quota:=1+trained::int;
  f:=state.fight;
  select scores into assessed from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
  -- Provisional hunters all use the same starter kit. Old personal records stay intact.
  p.speed:=coalesce((assessed->>'speed')::int,(public.starter_ratings()->>'speed')::int);
  p.stamina:=coalesce((assessed->>'stamina')::int,(public.starter_ratings()->>'stamina')::int);
  p.strength:=coalesce((assessed->>'strength')::int,(public.starter_ratings()->>'strength')::int);
  agility:=coalesce((assessed->>'agility')::int,(public.starter_ratings()->>'agility')::int);
  gear:=public.combat_gear(me);
  skills:=public.dungeon_skills(me);
  p.speed:=p.speed+(skills->>'speed')::int;
  agility:=agility+(skills->>'agility')::int;
  p.speed:=p.speed+(gear->>'speed')::int;
  agility:=agility+(gear->>'agility')::int;
  p.speed:=least(300,p.speed);
  agility:=least(300,agility);
  select * into boost from training_days_69 where hunter=me and remaining>0 and expires>now() order by day desc limit 1;
  wave:=coalesce((f->>'wave')::int,2);
  higher:=coalesce((f->>'higher')::boolean,false);
  -- Give pre-update hunters a full first attack timer. Keep live defense clocks.
  if f->>'status'='active' and not f ? 'attackLimit' then
    upgrade:=true;
    f:=(f-'crit'-'skillCd')||jsonb_build_object('agility',agility,
      'speed',coalesce((f->>'speed')::int,p.speed),'enemySpeed',coalesce((f->>'enemySpeed')::int,10+10*(f->>'tier')::int),
      'counter',false,'dodges',0);
    f:=f||gate_timing(f);
    if not f ? 'defense' then state.started:=clock_timestamp(); end if;
  end if;
  -- Preserve the deadline and damage of an already-issued attack. Old
  -- split strikes finish as issued. The next volley uses the new speeds.
  if f->>'status'='active' and not f ? 'hunterHits' then
    upgrade:=true;
    f:=(f-array['double','energy','recovery'])||jsonb_build_object(
      'hunterHits',gate_hits((f->>'speed')::int,(f->>'enemySpeed')::int),
      'enemyHits',gate_hits((f->>'enemySpeed')::int,(f->>'speed')::int),'swing',1);
    if f ? 'defense' then
      strike:=case when f ? 'firstHit' then 2 else 1 end;
      f:=jsonb_set(f,'{defense}',(f->'defense')||jsonb_build_object(
        'index',strike,'count',strike+case when (f#>>'{defense,followup}')::int>0 then 1 else 0 end));
    end if;
  end if;
  defense:=f->'defense';
  elapsed:=extract(epoch from clock_timestamp()-state.started)*1000;
  if defense is not null then
    impact:=(defense->>'impact')::numeric; radius:=(defense->>'radius')::numeric;
    expired:=elapsed>impact+radius;
    if cmd='view' and expired then cmd:='timeout';
    elsif cmd in ('move','leave') and payload->>'nonce'=f->>'nonce' then
      raise exception 'Defend before your next move.';
    end if;
  end if;
  if defense is null and f->>'status'='active' and (f->>'boss')::int>0
    and elapsed>=(f->>'attackLimit')::numeric and cmd in ('view','move') then
    overdue:=true;
    if cmd='view' then
      cmd:='move';
      payload:=payload||jsonb_build_object('nonce',f->>'nonce');
    end if;
    move:='attack';
  end if;
  if cmd='timeout' and (defense is null or expired is not true) then raise exception 'No expired hit'; end if;
  if cmd='start' then
    if f->>'status'='active' then raise exception 'Resume your active gate'; end if;
    tier:=(payload->>'tier')::int;
    if tier is null or tier not between 0 and least(8,sysfit_rank_index(p.rank)+1) then raise exception 'Rank required'; end if;
    select coalesce(array_agg(item),'{}') into kit from forge_inventory where hunter=me and worn;
    select item,case when ascended is not null then 4 when awakened is not null then 3 when juvenile is not null then 2 else 1 end
      into buddy,power from forge_inventory where hunter=me and worn and slot='Companion';
    if boost.hunter is not null then
      update training_days_69 set remaining=remaining-1 where hunter=me and day=boost.day returning * into boost;
    end if;
    hp:=100+least(150,p.stamina/2);
    attack:=15+least(30,p.strength/10);
    hp:=round(hp*case boost.kind when 'cardio-endurance' then 1.10 when 'full-body' then 1.04 else 1 end);
    attack:=round(attack*case boost.kind when 'upper-body' then 1.08 when 'full-body' then 1.04 else 1 end);
    resistance:=coalesce((assessed->>'endurance')::int,(public.starter_ratings()->>'endurance')::int)*.0015+case when boost.kind='lower-body' then .08 else 0 end;
    hp:=hp+(gear->>'hp')::int;
    attack:=attack+(gear->>'attack')::int;
    resistance:=resistance+(gear->>'guard')::numeric/100;
    hp:=hp+(skills->>'hp')::int;
    attack:=attack+(skills->>'attack')::int;
    resistance:=resistance+(skills->>'guard')::numeric/100;
    higher:=tier>sysfit_rank_index(p.rank);
    speed:=p.speed;
    wave:=0;
    f:=jsonb_build_object('status','active','tier',tier,'turn',1,'hp',hp,'maxHp',hp,'speed',speed,'higher',higher,
      'skills',skills,'gear',gear,'boost',boost.kind,'resistance',resistance,'attack',attack,'agility',agility,'dodges',0,
      'kit',kit,'buddy',buddy,'power',coalesce(power,0),'petCd',0,
      'poison',0,'counter',false,'revive',buddy is not distinct from 'phoenix',
      'warden',kit @> array['helm','plate','blade'],'rewarded',state.spent<quota,
      'timedOut',false)||gate_enemy(tier,wave,higher,speed);
  elsif cmd in ('advance','leave','move','defend','timeout') then
    if f is null or (cmd<>'timeout' and payload->>'nonce' is distinct from f->>'nonce') or f->>'status'<>'active'
      then raise exception 'Turn changed. Reload the fight.'; end if;
    if cmd='leave' then f:=null;
    elsif cmd='advance' then
      if wave>=2 or (f->>'boss')::int<>0 or defense is not null then raise exception 'Finish this wave first'; end if;
      wave:=wave+1; tier:=(f->>'tier')::int;
      -- Keep actual HP, gear and cooldowns. Clear only encounter state.
      f:=(f-array['block','effects','grade','damage','attackType','firstHit','events','timedOut','empowered','guard','lastTaken'])||
        jsonb_build_object('poison',0,'shade',0,'taken',0)||gate_enemy(tier,wave,higher,(f->>'speed')::int);
    elsif cmd='move' then
      if (f->>'boss')::int=0 then raise exception 'Continue to the next wave'; end if;
      if move is distinct from 'attack' then raise exception 'Choose an action'; end if;
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      previous_hp:=boss;
      shade:=coalesce((f->>'shade')::int,0);
      chill:=greatest(0,coalesce((f->>'chill')::int,0)-1);
      attack:=(f->>'attack')::int; incoming:=(f->>'hit')::int;
      turn_no:=(f->>'turn')::int; familiar:=(f->>'petCd')::int;
      buddy:=f->>'buddy'; power:=(f->>'power')::int; poison:=(f->>'poison')::int;
      pair:=(f->>'warden')::boolean;
      swing:=(f->>'swing')::int;
      cursor_pos:=100-abs(100-mod(elapsed*100.0/(f->>'span')::numeric,200));
      if f ? 'path' then
        travel:=cursor_pos;
        first_point:=f#>'{path,0}';
        for point in select value from jsonb_array_elements(f->'path') loop
          if (point->>0)::numeric>(first_point->>0)::numeric and travel<=(point->>0)::numeric then
            cursor_pos:=(first_point->>1)::numeric+(travel-(first_point->>0)::numeric)*
              ((point->>1)::numeric-(first_point->>1)::numeric)/((point->>0)::numeric-(first_point->>0)::numeric);
            exit;
          end if;
          first_point:=point;
        end loop;
      end if;
      diff:=abs(cursor_pos-(f->>'target')::int);
      grade:=case when overdue then 0 when diff<=(f->>'goldZone')::numeric then 2
        when diff<=(f->>'outerZone')::numeric then 1 else 0 end;
      assisted:=buddy is not null and familiar=0 and grade>0;
      familiar:=greatest(0,familiar-1);
      empowered:=(f->>'counter')::boolean and grade=2;
      damage:=attack+case when f->'kit' ? 'blade' then 6 when f->'kit' ? 'arc' then 3 else 0 end;
      if grade=0 then
        damage:=0;
        events:=case when overdue then 'Turn expired. ' else 'Miss. ' end;
      elsif assisted then
        familiar:=3;
        damage:=damage+4+power*2;
        case buddy
          when 'ember' then damage:=damage+6+3*power;
          when 'frost' then chill:=2; guard:=incoming*(55+power*10)/100;
          when 'storm' then crit:=true;
          when 'abyss' then poison:=3;
          when 'shadow' then damage:=damage+8+power*3; guard:=6;
          when 'phoenix' then hp:=least((f->>'maxHp')::int,hp+10+power*3);
          when 'leviathan' then guard:=incoming;
          when 'eternal' then chill:=2+power;
          when 'sentinel' then guard:=12+2*power;
          else raise exception 'Unknown companion';
        end case;
      end if;
      if empowered and pair then
        guard:=incoming; events:='Warden counter. ';
      elsif empowered then events:='Power attack! '; end if;
      if crit then events:=events||'Critical! '; end if;
      if poison>0 then
        if grade>0 then damage:=damage+5+power; events:=events||'Venom. '; end if;
        poison:=poison-1;
      end if;
      damage:=round(damage*(case when empowered then 2 when grade=2 then 1 when grade=1 then .5 else 0 end)
        *(case when crit then 1.5 else 1 end));
      if shade>0 and grade>0 then
        if assisted and buddy='shadow' then
          shade:=0; events:=events||'Shade burned. ';
        else
          shade:=shade-damage;
          damage:=greatest(0,-shade); shade:=greatest(0,shade);
          events:=events||'Shade hit. ';
        end if;
      end if;
      boss:=greatest(0,boss-damage);
      if wave=2 and tier>=2 and boss>0 and previous_hp*2>(f->>'maxBoss')::int and boss*2<=(f->>'maxBoss')::int then
        shade:=12;
      end if;
      -- A shield earned early in a hunter chain protects the next enemy
      -- volley. Keep the strongest one, without stacking multiple guards.
      guard:=greatest(guard,coalesce((f->>'guard')::int,0));
      f:=(f-array['block','effects','firstHit','guard','lastTaken'])||jsonb_build_object('hp',hp,'boss',boss,'chill',chill,
        'shade',shade,'timedOut',overdue,'empowered',empowered,
        'counter',false,'petCd',familiar,'poison',poison,
        'grade',grade,'events',events,'damage',damage,'taken',0,'attackType',case when assisted then 'pet' else 'attack' end);
      -- Companion slows affect both the incoming blade and the next attack.
      incoming:=greatest(0,round(incoming*(1-coalesce((f->>'resistance')::numeric,0)))-guard);
      if boss=0 and wave<2 then
        f:=f||jsonb_build_object('turn',turn_no+1,'loot',0);
      elsif boss=0 then
        if (f->>'rewarded')::boolean and state.spent<quota then
          loot:=30; state.spent:=state.spent+1;
          perform set_config('sysfit.reason','Dungeon Gates',true);
          update progression_state set coins=coins+loot where user_id=me;
        end if;
        if f ? 'wave' then
          state.wave_bests:=state.wave_bests||jsonb_build_object(tier::text,least(turn_no-1,(state.wave_bests->>tier::text)::int));
        else
          state.records:=state.records||jsonb_build_object(tier::text,least(turn_no-1,(state.records->>tier::text)::int));
        end if;
        f:=f||jsonb_build_object('status','won','turn',turn_no+1,'loot',loot);
      elsif not overdue and swing<(f->>'hunterHits')::int then
        -- Each swing gets a new target, deadline and nonce below. A timeout
        -- forfeits the rest of this sequence. A kill always ends it immediately.
        f:=f||jsonb_build_object('swing',swing+1,'guard',guard);
      elsif incoming=0 then
        block:='shield';
      else
        f:=f||jsonb_build_object('defense',gate_window(f,incoming,false)||
          jsonb_build_object('index',1,'count',f->'enemyHits'));
      end if;
    else
      if defense is null then raise exception 'No attack to defend'; end if;
      incoming:=(defense->>'hit')::int;
      diff:=abs(elapsed-impact);
      if diff<=(defense->>'perfect')::numeric then
        incoming:=0; block:='perfect';
      elsif diff<=radius then
        incoming:=0; block:='dodge';
      else
        block:=case when elapsed<impact then 'early' else 'miss' end;
      end if;
    end if;

    -- Only the end of a volley advances the turn. No per-hit arrays:
    -- store the running damage and use a fresh server clock for each blade.
    if block is not null then
      tier:=(f->>'tier')::int; hp:=(f->>'hp')::int; boss:=(f->>'boss')::int;
      turn_no:=(f->>'turn')::int+1; ready:=(f->>'revive')::boolean;
      strike:=coalesce((defense->>'index')::int,1);
      strikes:=coalesce((defense->>'count')::int,1);
      prior_damage:=case when strike>1 then coalesce((f->>'taken')::int,0) else 0 end;
      events:='';
      if wave=2 and tier in (1,8) and incoming>0 and block in ('early','miss')
          and f->>'intent'='Crush' and prior_damage=0 then
        boss:=least((f->>'maxBoss')::int,boss+10); events:='Drained. ';
      end if;
      hp:=greatest(0,hp-incoming);
      if hp=0 and ready then hp:=20+(f->>'power')::int*5; ready:=false; events:=events||'Reborn! '; end if;
      mid_combo:=strike<strikes and hp>0;
      if mid_combo then
        followup:=coalesce((defense->>'followup')::int,(defense->>'hit')::int);
        f:=f||jsonb_build_object('defense',gate_window(f,followup,true)||
          jsonb_build_object('index',strike+1,'count',strikes));
        turn_no:=turn_no-1;intent:=f->>'intent';next_hit:=(f->>'hit')::int;
      else
        f:=(f-'defense'-'firstHit')||jsonb_build_object('swing',1);
        rage:=wave=2 and boss*2<=(f->>'maxBoss')::int;
        intent:=case when f->>'intent'<>'Crush' and random()<.4 then 'Crush'
          when random()<.56 then 'Feint' else 'Strike' end;
        next_hit:=(case intent when 'Crush' then 40 when 'Strike' then 21 else 15 end)+2*tier+case when rage then 6 else 0 end;
        if wave=2 and tier=5 and intent='Feint' then next_hit:=next_hit+6; end if;
        if wave=2 and tier=6 and intent='Crush' and hp*2<(f->>'maxHp')::int then next_hit:=next_hit+10; end if;
        if tier=7 and intent='Strike' and rage then next_hit:=next_hit*2; end if;
        next_hit:=gate_hit(next_hit,wave,higher);
      end if;
      f:=f||jsonb_build_object('turn',turn_no,'hp',hp,'boss',boss,'intent',intent,'hit',next_hit,
        'counter',block='perfect' or (f->>'counter')::boolean,'revive',ready,
        'parries',coalesce((f->>'parries')::int,0)+(block='perfect')::int,
        'dodges',coalesce((f->>'dodges')::int,0)+(block='dodge')::int,
        'block',block,'lastTaken',incoming,'taken',prior_damage+incoming,'loot',0,
        'effects',case when strike>1 then coalesce(f->>'effects','') else '' end||events,'status',case when hp=0 then 'lost' else 'active' end);
    end if;
  elsif cmd='view' then
    null;
  else raise exception 'Unknown gate command'; end if;
  if cmd in ('start','advance','move','defend','timeout') then
    f:=f||jsonb_build_object('nonce',gen_random_uuid());
    if not f ? 'defense' and (f->>'boss')::int>0 and f->>'status'='active' then
      f:=f||gate_timing(f);
      style:=case when wave=2 and random()<.5 then 2 else 1+floor(random()*3)::int end;
      target:=42+floor(random()*31)::int;
      path:=gate_path(style,target);
      f:=f||jsonb_build_object('target',target,'path',path);
    end if;
    state.started:=clock_timestamp();
  end if;
  if cmd<>'view' or reset_due or upgrade then
    update dungeon_state set stamp=state.stamp,spent=state.spent,records=state.records,wave_bests=state.wave_bests,fight=f,started=state.started where hunter=me;
  end if;
  return jsonb_build_object('provisional',not (coalesce(assessed,'{}'::jsonb) ?&
    array['strength','speed','stamina','agility','endurance']),'skills',skills,'gear',gear,'boost',boost.kind,'remaining',coalesce(boost.remaining,0),'speed',p.speed,'agility',agility,
    'scouting',case when f->>'status' is distinct from 'active' then (
      select jsonb_agg(jsonb_build_array(e->'maxBoss',e->'enemySpeed',e->'enemyHits',10+16*t+case w when 0 then 6 when 1 then 0 else 12 end,e->'hunterHits') order by t,w)
      from generate_series(0,8) t cross join generate_series(0,2) w
      cross join lateral (select gate_enemy(t,w,t>sysfit_rank_index(p.rank),p.speed) e) info
    ) end,'combat',5,'expired',cmd='timeout' or overdue,'rank',p.rank,'keys',quota-state.spent,'trained',trained,'records',state.wave_bests,'soloRecords',state.records,'fight',f,
    'elapsed',coalesce(extract(epoch from clock_timestamp()-state.started)*1000,0));
end $function$;

-- Keep the phase 83 gear snapshot. Limit hunter Speed and Agility after gear.

CREATE OR REPLACE FUNCTION public.pvp_room(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; game text:=payload->>'mode'; variant text:=payload->>'rules';
  cost int:=case when payload->>'paid'='true' then 10 else 0 end;
  r pvp_rooms%rowtype; a pvp_seats%rowtype; b pvp_seats%rowtype;
  t timestamptz; i int; elapsed numeric; sweep numeric; dist numeric; grade numeric; meter jsonb;
  frames jsonb; n int; last_ms int; score int; roster jsonb; st jsonb; pos int;
begin
  if me is null or payload->>'owner' is distinct from me::text or not exists(
    select from profiles where id=me and onboarding_completed_at is not null) then raise exception 'Sign in and finish setup'; end if;
  -- Settle abandoned games even if neither player returns. This bounded sweep
  -- runs on lobby traffic and needs no privileged scheduler or client timer.
  if cmd='view' and not exists(select from pvp_seats where hunter=me and not dismissed) then
    for r in select * from pvp_rooms where status in ('waiting','playing') and expires<now()
      order by expires limit 4 for update skip locked loop
      perform pvp_tick(r,clock_timestamp());
      if r.status='waiting' then delete from pvp_rooms where id=r.id; end if;
    end loop;
    r:=null;
  end if;
  if cmd in ('create','join','find') then
    perform pg_advisory_xact_lock(820081);
    if exists(select from pvp_seats where hunter=me and not dismissed) then raise exception 'Return to your current room'; end if;
    if cmd='join' then
      select * into r from pvp_rooms where code=upper(trim(payload->>'code')) and not matchmaking for update;
      if r.id is null then raise exception 'Check your invitation code'; end if;
    else
      if game is null or variant is null or game not in ('clash','fitness','royale')
        or (game='fitness' and variant not in ('squat','push'))
        or (game<>'fitness' and variant not in ('hunter','equal')) then raise exception 'Choose a valid mode'; end if;
      if cmd='create' and cost>0 then raise exception 'Private rooms are free'; end if;
      if cmd='find' then
        select * into r from pvp_rooms q where matchmaking and mode=game and rules=variant and fee=cost
          and status='waiting' and expires>clock_timestamp()+interval '10 seconds'
          and (select count(*) from pvp_seats where room=q.id and seen>clock_timestamp()-interval '45 seconds')<seats
          and not exists(select from pvp_seats where room=q.id and social_blocked(hunter))
          order by expires limit 1 for update;
      end if;
      if r.id is null then
        insert into pvp_rooms(mode,rules,matchmaking,seats,fee)
          values(game,variant,cmd='find',case when game='royale' then 8 else 2 end,cost) returning * into r;
      end if;
    end if;
    r:=pvp_tick(r,clock_timestamp());
    if r.status<>'waiting' or exists(select from pvp_seats where room=r.id and social_blocked(hunter))
      then raise exception 'Room unavailable'; end if;
    if not exists(select from progression_state where user_id=me and coins>=r.fee) then raise exception 'Not enough Gold'; end if;
    select min(x) into pos from generate_series(1,r.seats) x where not exists(
      select from pvp_seats where room=r.id and seat=x);
    if pos is null then raise exception 'Room full'; end if;
    insert into pvp_seats(room,seat,hunter) values(r.id,pos,me);
    cmd:='view';
  else
    select q.* into r from pvp_rooms q join pvp_seats s on s.room=q.id
      where s.hunter=me and not s.dismissed for update of q;
    if cmd is distinct from 'view' and (r.id is null or payload->>'id' is distinct from r.id::text)
      then raise exception 'Room changed. Refresh to continue.'; end if;
  end if;
  if r.id is null then return jsonb_build_object('relics',true,'balance',(select coins from progression_state where user_id=me)); end if;
  t:=clock_timestamp();
  r:=pvp_tick(r,t);
  select * into a from pvp_seats where room=r.id and hunter=me and not dismissed;
  if a.seat is null then return jsonb_build_object('relics',true,'balance',(select coins from progression_state where user_id=me)); end if;
  if cmd='leave' then
    if r.status='waiting' then
      delete from pvp_seats where room=r.id and hunter=me;
      update pvp_seats set ready=false where room=r.id;
      if not found then delete from pvp_rooms where id=r.id; end if;
    elsif r.status='playing' and a.out_at is null and not a.withdrawn then
      if payload->>'forfeit' is distinct from 'true' then raise exception 'Match started. Confirm forfeit.'; end if;
      if a.reps is not null then raise exception 'Your result is saved. Wait for your rival.'; end if;
      update pvp_seats set withdrawn=true where room=r.id and hunter=me;
      r:=pvp_tick(r,t);
    else
      update pvp_seats set dismissed=true where room=r.id and hunter=me;
    end if;
    if not exists(select from pvp_seats where hunter=me and room=r.id and not dismissed) then
      return jsonb_build_object('relics',true,'balance',(select coins from progression_state where user_id=me)); end if;
  elsif cmd='ready' and r.status='waiting' then
    if payload->>'fee' is distinct from r.fee::text then raise exception 'Confirm the displayed entry fee'; end if;
    if exists(select from pvp_seats where room=r.id and social_blocked(hunter)) then raise exception 'Room unavailable'; end if;
    update pvp_seats set ready=(payload->>'ready')='true',seen=t where hunter=me and room=r.id;
    if (select count(*) from pvp_seats where room=r.id and ready and seen>t-interval '15 seconds')=r.seats then
      if exists(select from hunter_blocks h join pvp_seats s on s.hunter=h.owner_id join pvp_seats o on o.hunter=h.blocked_id
        where s.room=r.id and o.room=r.id) then raise exception 'Room unavailable'; end if;
      perform 1 from progression_state where user_id in (select hunter from pvp_seats where room=r.id) order by user_id for update;
      if (select count(*) from progression_state where coins>=r.fee and user_id in
        (select hunter from pvp_seats where room=r.id))<>r.seats then raise exception 'Someone has insufficient Gold. Leave or try again.'; end if;
      if r.rules in ('push','squat') and exists(select from movement_restrictions m join pvp_seats s on s.hunter=m.user_id
        where s.room=r.id and m.cleared_at is null and m.reported_at>t-interval '14 days'
        and ((r.rules='push' and area='upper-body') or (r.rules='squat' and area='lower-body')))
        then raise exception 'A movement restriction prevents this duel'; end if;
      for i in 1..r.seats loop
        st:=starter_ratings();
        if r.rules='hunter' then
          st:=st||coalesce((select h.scores from hunter_assessments h join pvp_seats s on s.hunter=h.hunter
            where s.room=r.id and s.seat=i and h.finished is not null order by h.finished desc limit 1),'{}');
        elsif r.rules='equal' then
          st:='{"strength":50,"stamina":50,"speed":50,"agility":50,"endurance":50}';
        end if;
        update pvp_seats set maximum=90+(st->>'stamina')::int/2,hp=90+(st->>'stamina')::int/2,
          power=15+(st->>'strength')::int/10,resistance=(st->>'endurance')::int*.0015,
          speed=(st->>'speed')::int,agility=(st->>'agility')::int where room=r.id and seat=i;
        if r.rules='hunter' then
          select public.combat_gear(s.hunter) into st from pvp_seats s where s.room=r.id and s.seat=i;
          update pvp_seats set gear=st, hp=hp+(st->>'hp')::int,maximum=maximum+(st->>'hp')::int,
            power=power+(st->>'attack')::int,resistance=resistance+(st->>'guard')::numeric/100,
            agility=least(300,agility+(st->>'agility')::int),speed=least(300,speed+(st->>'speed')::int)
            where room=r.id and seat=i;
        end if;
      end loop;
      if r.fee>0 then
        for i in 1..r.seats loop
          perform set_config('sysfit.reason','PvP entry',true);
          update progression_state set coins=coins-r.fee where user_id=(select hunter from pvp_seats where room=r.id and seat=i);
        end loop;
      end if;
      update pvp_rooms set status='playing',paid=r.fee>0,starts=t+case when mode='fitness' then interval '0' else interval '5 seconds' end,
        expires=t+case when mode='fitness' then interval '145 seconds' else interval '8 minutes' end,
        target=30+floor(random()*41)::int,guard=30+floor(random()*41)::int where id=r.id returning * into r;
    end if;
  elsif cmd in ('attack','defend') and r.status='playing' and r.mode<>'fitness' then
    if payload->>'turn' is distinct from r.turn::text or payload->>'stage' is distinct from r.stage::text
      or a.out_at is not null or a.withdrawn then raise exception 'Exchange ended'; end if;
    select * into b from pvp_seats where room=r.id and seat<>a.seat and out_at is null
      and (seat-1)/(1<<r.stage)=(a.seat-1)/(1<<r.stage);
    if b.seat is null then raise exception 'Waiting for the next round'; end if;
    meter:=pvp_meter(a,b);
    elapsed:=extract(epoch from t-r.starts)*1000-case when cmd='defend' then 5000 else 0 end;
    if elapsed<0 or elapsed>=5000 or (cmd='attack' and a.attack is not null) or (cmd='defend' and a.defense is not null)
      then raise exception 'Timing window closed'; end if;
    sweep:=100-abs(100-mod(100*elapsed/(meter->>'span')::numeric,200));
    dist:=abs(sweep-case when cmd='attack' then r.target else r.guard end);
    grade:=case when dist<=(meter->>'gold')::numeric then 1 when dist<=(meter->>'blue')::numeric then .5 else 0 end;
    update pvp_seats set attack=case when cmd='attack' then grade else attack end,
      defense=case when cmd='defend' then grade else defense end,played=true,
      precision_sum=precision_sum+100-dist where room=r.id and hunter=me;
  elsif cmd in ('begin','checkpoint','submit','stop') then
    if r.status<>'playing' or r.mode<>'fitness' or a.withdrawn or a.reps is not null then raise exception 'Attempt closed'; end if;
    if cmd='begin' then
      if a.started is not null then raise exception 'Only one attempt per duel'; end if;
      if exists(select from movement_restrictions where user_id=me and cleared_at is null
        and reported_at>t-interval '14 days' and ((r.rules='push' and area='upper-body') or (r.rules='squat' and area='lower-body')))
        then raise exception 'Check active movement restrictions'; end if;
      update pvp_seats set started=t,nonce=gen_random_uuid(),played=true where room=r.id and hunter=me returning * into a;
      return jsonb_build_object('nonce',a.nonce);
    end if;
    if a.nonce is null or payload->>'nonce' is distinct from a.nonce::text then raise exception 'Attempt changed'; end if;
    if cmd='stop' then
      update pvp_seats set withdrawn=true where room=r.id and hunter=me;
    else
      frames:=payload->'frames'; elapsed:=extract(epoch from t-a.started)*1000;
      if jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between 120 and 780
        or (frames#>>'{0,0}')::int is distinct from 0 then raise exception 'Incomplete camera evidence'; end if;
      n:=jsonb_array_length(frames); last_ms:=(frames#>>'{-1,0}')::int;
      if last_ms is null or last_ms>60000 or n*250<last_ms or elapsed-last_ms not between 0 and 8000
        then raise exception 'Keep tracking for the entire duel'; end if;
      score:=arena_score(r.rules,frames);
      if cmd='checkpoint' then
        if a.checkpoint is not null or last_ms not between 30000 and 30900 then raise exception 'Missed live camera check'; end if;
        update pvp_seats set checkpoint=md5(frames::text),samples=n where room=r.id and hunter=me;
        return '{"ok":true}'::jsonb;
      end if;
      if elapsed<60000 or last_ms<59450 or a.checkpoint is null or a.checkpoint is distinct from
        (select md5(jsonb_agg(f order by j)::text) from jsonb_array_elements(frames) with ordinality e(f,j) where j<=a.samples)
        then raise exception 'Missing or changed live camera samples'; end if;
      perform check_relative_trace(frames);
      update pvp_seats set reps=score,signature=md5(frames::text),nonce=null where room=r.id and hunter=me;
    end if;
    r:=pvp_tick(r,t);
  elsif cmd not in ('view','ready') or cmd is null then raise exception 'Unknown action'; end if;
  update pvp_seats set seen=t where room=r.id and hunter=me returning * into a;
  select jsonb_agg(jsonb_build_object('seat',s.seat,'name',case when s.hunter is null or social_blocked(s.hunter)
      then 'Hunter' else coalesce(p.name,'Hunter') end,'ready',s.ready,'hp',s.hp,'max',s.maximum,'counter',s.counter,
    'out',s.out_at,'withdrawn',s.withdrawn,'started',s.started,'done',s.reps is not null,
    'reps',case when s.hunter=me or r.status='finished' then s.reps end) order by s.seat)
    into roster from pvp_seats s left join profiles p on p.id=s.hunter where s.room=r.id;
  if r.status='playing' and r.mode<>'fitness' and a.out_at is null and not a.withdrawn then
    select * into b from pvp_seats where room=r.id and seat<>a.seat and out_at is null
      and (seat-1)/(1<<r.stage)=(a.seat-1)/(1<<r.stage);
    if b.seat is not null then meter:=pvp_meter(a,b); end if;
  end if;
  return jsonb_build_object('id',r.id,'code',case when not r.matchmaking then r.code end,
    'mode',r.mode,'rules',r.rules,'fee',r.fee,'seats',r.seats,'status',r.status,'me',a.seat,
    'balance',(select coins from progression_state where user_id=me),'credit',a.credit,'gear',case when r.status='waiting' and r.rules='hunter'
      then public.combat_gear(me) else a.gear end,
    'starts',r.starts,'now',clock_timestamp(),'expires',r.expires,'turn',r.turn,'stage',r.stage,
    'target',r.target,'guard',r.guard,'rival',b.seat,'meter',meter,
    'attacked',a.attack is not null,'defended',a.defense is not null,'feedback',a.feedback,
    'players',roster,'champion',r.champion,'results',r.results);
end $function$;

revoke execute on function public.dungeon_gate(jsonb), public.pvp_room(jsonb) from public,anon;
grant execute on function public.dungeon_gate(jsonb), public.pvp_room(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
