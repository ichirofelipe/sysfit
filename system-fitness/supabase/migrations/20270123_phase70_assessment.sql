-- Hunter Assessment. Only submit angle samples. Raw frames and video are never stored.
begin;
set local lock_timeout='5s';
create table public.hunter_assessments(
  hunter uuid references auth.users on delete cascade, id uuid primary key default gen_random_uuid(),
  opened timestamptz not null default now(), finished timestamptz,
  ready timestamptz not null default now(), started timestamptz, nonce uuid, cues int[], checkpoint text, samples integer,
  results int[] not null default '{}', signatures text[] not null default '{}',
  measured jsonb, scores jsonb
);
create index on public.hunter_assessments(hunter,finished desc);
create unique index on public.hunter_assessments(hunter) where finished is null;
alter table public.hunter_assessments enable row level security;
revoke all on public.hunter_assessments from public,anon,authenticated;

-- Consistency only counts distinct camera clear days. Manual training never buys a point.
create function public.hunter_discipline(player uuid) returns int language sql stable set search_path=public,pg_temp as $$
  select least(100,5*count(distinct timezone('Asia/Manila',finished_at)::date))::int
  from arena_runs where user_id=player and passed and not interrupted and finished_at is not null
    and timezone('Asia/Manila',finished_at)::date between timezone('Asia/Manila',now())::date-29 and timezone('Asia/Manila',now())::date
$$;
create function public.assessment_gate(player uuid) returns jsonb language sql stable set search_path=public,pg_temp as $$
  with target as (
    select (array['D','C','B','A','S','SS','SSS','Monarch'])[1+sysfit_rank_index(rank)] tier
    from progression_state where user_id=player
  ), goal as (
    select tier,jsonb_build_object('strength',a,'speed',b,'stamina',a,'agility',b,'endurance',a) requirements
    from target join (values ('D',10,10),('C',20,20),('B',35,30),('A',50,45),('S',65,60),
      ('SS',75,70),('SSS',85,80),('Monarch',95,90)) t(tier,a,b) using(tier)
  ), latest as (select * from hunter_assessments where hunter=player and finished is not null order by finished desc limit 1)
  select jsonb_build_object('target',tier,'requirements',requirements,'qualified',
    coalesce(finished>now()-interval '60 days' and not exists(
      select from jsonb_each_text(requirements) r where coalesce((scores->>r.key)::int,-1)<r.value::int),false))
    from goal left join latest on true
$$;
create function public.require_assessment() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare g jsonb;
begin
  if new.mode='rank' and new.finished_at is null then
    g:=assessment_gate(new.user_id);
    if new.target is distinct from g->>'target' or (g->>'qualified')::boolean is not true then
      raise exception 'Complete the Hunter Assessment and meet your next exam requirements first';
    end if;
  end if;
  return new;
end $$;
create trigger check_assessment before insert on public.arena_runs for each row execute function public.require_assessment();
revoke execute on function public.require_assessment(),public.assessment_gate(uuid),public.hunter_discipline(uuid) from public,anon,authenticated;

-- Response drill. Score one controlled full squat per randomized cue, starting upright.
create function public.cue_score(frames jsonb,cues int[]) returns int language plpgsql immutable set search_path=public,pg_temp as $$
declare cue int; evidence jsonb; finish_ms int; score int:=0;
begin
  foreach cue in array cues loop
    if not exists(select from jsonb_array_elements(frames) e where (e->>0)::int between cue-400 and cue
      and (e->>1)::int>=155 and (e->>3)::int>=150 and (e->>4)::int>=60) then continue; end if;
    select jsonb_agg(e order by (e->>0)::int) into evidence from jsonb_array_elements(frames) e
      where (e->>0)::int between cue and cue+4500;
    if evidence is null or arena_score('squat',evidence)<1 then continue; end if;
    select min((e->>0)::int) into finish_ms from jsonb_array_elements(evidence) e
      where (e->>1)::int<=110 and (e->>3)::int<=130 and (e->>4)::int>=35;
    score:=score+least(100,greatest(20,100-greatest(0,finish_ms-cue-1600)/30));
  end loop;
  return round(score/3.0);
end $$;
revoke execute on function public.cue_score(jsonb,int[]) from public,anon,authenticated;

create function public.hunter_assessment(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  me uuid:=auth.uid(); cmd text:=payload->>'action'; a hunter_assessments%rowtype; prev hunter_assessments%rowtype;
  moves text[]:='{push,squat,plank,squat,squat}'; durations int[]:='{45,24,60,30,60}';
  idx int; duration int; frames jsonb; value_v int; signature text; current_time_v timestamptz;
  score jsonb; history jsonb; consistency int; day_v date:=timezone('Asia/Manila',now())::date;
  reward training_days_69%rowtype; decision text:=payload->>'choice'; mastery jsonb; boon jsonb;
begin
  if me is null or payload->>'owner' is distinct from me::text then raise exception 'Sign in again'; end if;
  perform 1 from progression_state where user_id=me for update;
  if not found or not exists(select from profiles where id=me and onboarding_completed_at is not null)
    then raise exception 'Finish onboarding first'; end if;
  current_time_v:=clock_timestamp();
  select * into prev from hunter_assessments where hunter=me and finished is not null order by finished desc limit 1;
  select * into a from hunter_assessments where hunter=me and finished is null;
  consistency:=hunter_discipline(me);
  if cmd in ('begin','submit','retry','checkpoint') then
    if exists(select from movement_restrictions where user_id=me and cleared_at is null and reported_at>now()-interval '14 days'
      and area in ('upper-body','lower-body','core-back')) then raise exception 'Review active movement restrictions'; end if;
    if prev.finished>now()-interval '14 days' then raise exception 'Assessment on cooldown'; end if;
    if a.opened<now()-interval '45 minutes' then
      if cmd<>'begin' then raise exception 'Assessment expired. Start again.'; end if;
      delete from hunter_assessments where id=a.id;
      a.id:=null;
    end if;
    if a.id is null then
      if cmd<>'begin' then raise exception 'No open assessment'; end if;
      insert into hunter_assessments(hunter) values(me) returning * into a;
    end if;
    idx:=cardinality(a.results)+1; duration:=durations[idx];
    if cmd='begin' then
      if a.ready>current_time_v or (payload->>'stage')::int is distinct from idx then raise exception 'Reload the assessment or finish recovery'; end if;
      if a.started+make_interval(secs=>duration+20)>current_time_v then raise exception 'Stage already running. Retry after tracking interruption.'; end if;
      update hunter_assessments set started=current_time_v,nonce=gen_random_uuid(),checkpoint=null,samples=null,
        cues=case when idx=2 then array[1800+floor(random()*1800)::int,9300+floor(random()*1800)::int,16800+floor(random()*1800)::int] end
        where id=a.id returning * into a;
    else
      if a.nonce is null or payload->>'nonce' is distinct from a.nonce::text then raise exception 'This test changed. Reload.'; end if;
      -- Commit a live prefix before the end. The full recording has to contain
      -- this exact prefix. Only the fingerprint is retained during the test.
      if cmd='checkpoint' then
        frames:=payload->'frames';
        if a.checkpoint is not null or current_time_v-a.started not between make_interval(secs=>duration*.5) and make_interval(secs=>duration*.5+8)
          or jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between duration*2 and duration*7
          or (frames#>>'{0,0}')::int is distinct from 0
          or (frames#>>'{-1,0}')::int not between duration*500 and duration*500+900
          then raise exception 'Missed live camera check. Retry on a stable connection.'; end if;
        perform arena_score(moves[idx],frames);
        update hunter_assessments set checkpoint=md5(frames::text),samples=jsonb_array_length(frames) where id=a.id;
        return '{"ok":true}'::jsonb;
      elsif cmd='retry' then
        update hunter_assessments set started=null,nonce=null,ready=current_time_v+interval '10 seconds' where id=a.id returning * into a;
      else
        frames:=payload->'frames';
        if current_time_v-a.started not between make_interval(secs=>duration) and make_interval(secs=>duration+20)
          or jsonb_typeof(frames) is distinct from 'array' or jsonb_array_length(frames) not between duration*4 and duration*13
          or (frames#>>'{0,0}')::int is distinct from 0
          or (frames#>>'{-1,0}')::int not between duration*1000-550 and duration*1000
          then raise exception 'Incomplete test window. Retry with continuous tracking.'; end if;
        if a.checkpoint is null or a.checkpoint is distinct from (
          select md5(jsonb_agg(e order by n)::text) from jsonb_array_elements(frames) with ordinality as t(e,n) where n<=a.samples
        ) then raise exception 'Live camera samples changed. Retry this test.'; end if;
        signature:=md5(frames::text);
        if exists(select from hunter_assessments where hunter=me and signature=any(signatures)) then raise exception 'Duplicate motion recording'; end if;
        value_v:=arena_score(moves[idx],frames);
        if idx=2 then value_v:=cue_score(frames,a.cues); end if;
        update hunter_assessments set results=array_append(results,value_v),signatures=array_append(signatures,signature),
          started=null,nonce=null,checkpoint=null,samples=null,ready=current_time_v+interval '45 seconds' where id=a.id returning * into a;
        if idx=5 then
          -- Game scores only. Preserve raw results and smooth using the last two measurements.
          score:=jsonb_build_object('strength',least(100,round(a.results[1]*100/30.0)),
            'agility',a.results[2],'endurance',least(100,round(a.results[3]*100/55.0)),
            'speed',least(100,round(a.results[4]*100/18.0)),'stamina',least(100,round(a.results[5]*100/32.0)));
          a.measured:=score;
          if prev.id is not null then
            select jsonb_object_agg(k,round((v::int+(prev.measured->>k)::int)/2.0)) into score from jsonb_each_text(a.measured) t(k,v);
          end if;
          score:=score||jsonb_build_object('discipline',consistency);
          update hunter_assessments set finished=current_time_v,measured=a.measured,scores=score where id=a.id returning * into prev;
          update progression_state set strength=(score->>'strength')::int,speed=(score->>'speed')::int,
            stamina=(score->>'stamina')::int,discipline=consistency,last_calibration_date=current_time_v,pending_calibration=false,
            stat_history=stat_history||jsonb_build_array(score||jsonb_build_object('recordedAt',current_time_v)) where user_id=me;
          a.id:=null;
        end if;
      end if;
    end if;
  elsif cmd='claim' then
    if decision is null or decision not in ('gold','buff') then raise exception 'Choose one reward'; end if;
    update training_days_69 set choice=decision,expires=now()+interval '24 hours',remaining=case when decision='buff' then 3 else 0 end
      where hunter=me and day=day_v and run_id::text=payload->>'run' and choice is null;
    if not found then raise exception 'Reward unavailable or already claimed'; end if;
    if decision='gold' then
      perform set_config('sysfit.reason','Training choice',true);
      update progression_state set coins=coins+10 where user_id=me;
    else
      update training_days_69 set remaining=0 where hunter=me and day<day_v and remaining>0;
    end if;
  elsif cmd is distinct from 'view' then raise exception 'Unknown assessment action'; end if;
  select * into reward from training_days_69 where hunter=me and day=day_v;
  select jsonb_build_object('kind',kind,'remaining',remaining,'expires',expires) into boon from training_days_69
    where hunter=me and remaining>0 and expires>now() order by day desc limit 1;
  select jsonb_object_agg(kind,n) into mastery from (select kind,count(*) n from training_days_69 where hunter=me group by kind) t;
  select jsonb_agg(r order by finished desc) into history from (select finished,results,measured,scores from hunter_assessments
    where hunter=me and finished is not null order by finished desc limit 12) r;
  return jsonb_build_object('history',coalesce(history,'[]'),'discipline',consistency,'gate',assessment_gate(me),
    'next',prev.finished+interval '14 days','serverTime',clock_timestamp(),'mastery',coalesce(mastery,'{}'),'buff',boon,
    'reward',case when reward.run_id is not null then jsonb_build_object('run',reward.run_id,'kind',reward.kind,'choice',reward.choice) end,
    'stage',case when a.id is not null and a.opened>now()-interval '45 minutes' then
      jsonb_build_object('index',1+cardinality(a.results),'ready',a.ready,'nonce',a.nonce,'cues',a.cues,'results',a.results,
        'expires',a.opened+interval '45 minutes','started',a.started) end);
end $$;
revoke execute on function public.hunter_assessment(jsonb) from public,anon;
grant execute on function public.hunter_assessment(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
