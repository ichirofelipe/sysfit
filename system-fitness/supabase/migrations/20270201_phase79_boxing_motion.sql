-- SYSFIT 1.0.38. Apply after phase 78. No account or score changes.
begin;
set local lock_timeout='5s';
do $$ begin
  if to_regprocedure('public.boxing_segment(jsonb,jsonb)') is null
    then raise exception 'Apply SYSFIT phase 78 first'; end if;
end $$;

-- Accept existing seven-field clients as well as the new motion evidence.
-- Lock each session to its first format, including across checkpoints.
create or replace function public.boxing_segment(state jsonb, frames jsonb) returns jsonb
language plpgsql immutable set search_path=public,pg_temp as $$
declare
  seed bigint:=(state->>'seed')::bigint; turn int:=coalesce((state->>'round')::int,0);
  opened int:=coalesce((state->>'opened')::int,0); prev int:=coalesce((state->>'last')::int,-1);
  hits int:=coalesce((state->>'hits')::int,0); misses int:=coalesce((state->>'misses')::int,0);
  armed boolean:=coalesce((state->>'armed')::boolean,false);
  resolved boolean:=coalesce((state->>'resolved')::boolean,false);
  ended int; deadline int; f jsonb; ms int; l int; r int; a int; b int; d int; h int;
  width int:=(state->>'width')::int;
  le int; lw int; re int; rw int; head int;
  lp boolean; rp boolean; duck boolean; action int;
begin
  if seed is null or seed not between 1 and 2147483646 or jsonb_typeof(frames) is distinct from 'array'
    or jsonb_array_length(frames) not between 1 and 280 then raise exception 'Invalid boxing segment'; end if;
  for f in select value from jsonb_array_elements(frames) loop
    width:=coalesce(width,jsonb_array_length(f));
    if ended is not null or jsonb_typeof(f)<>'array' or width not in (7,12) or jsonb_array_length(f)<>width or
       exists(select from jsonb_array_elements(f) v where jsonb_typeof(v)<>'number')
      then raise exception 'Invalid boxing frame'; end if;
    ms:=(f->>0)::int; l:=(f->>1)::int; r:=(f->>2)::int; a:=(f->>3)::int;
    b:=(f->>4)::int; d:=(f->>5)::int; h:=(f->>6)::int;
    le:=coalesce((f->>7)::int,0); lw:=coalesce((f->>8)::int,0);
    re:=coalesce((f->>9)::int,0); rw:=coalesce((f->>10)::int,0); head:=coalesce((f->>11)::int,0);
    if least(le,lw,re,rw)<0 or greatest(le,lw,re,rw)>200 or head not between -200 and 200
      then raise exception 'Invalid boxing motion'; end if;
    if (prev=-1 and ms<>0) or (prev>=0 and ms-prev not between 32 and 600)
      or least(l,r)<0 or greatest(l,r)>180 or least(a,b,d,h)<-200 or greatest(a,b,d,h)>200
      then raise exception 'Tracking interrupted. Retry shadow boxing.'; end if;
    deadline:=opened+750+41250/(25+turn);
    if ms>=deadline then
      if not resolved then
        misses:=misses+1;
        if misses=3 then ended:=deadline; end if;
      end if;
      if ended is null then
        seed:=seed*48271%2147483647; turn:=turn+1; opened:=deadline; resolved:=false;
      end if;
    end if;
    lp:=(l>=138 and a>=42) or (l>=115 and a>=78);
    rp:=(r>=138 and b>=42) or (r>=115 and b>=78);
    -- A front-facing punch can hide the forearm. Require a rapid rise
    -- in the elbow and simultaneous wrist excursion on the same arm.
    lp:=lp or (l>=35 and d<14 and ((le>=20 and lw>=15) or (le>=14 and lw>=28)
      or (le>=30 and lw>=8) or (l>=90 and le>=14 and lw>=16)));
    rp:=rp or (r>=35 and d<14 and ((re>=20 and rw>=15) or (re>=14 and rw>=28)
      or (re>=30 and rw>=8) or (r>=90 and re>=14 and rw>=16)));
    duck:=(d>=31 and h>=15) or (d>=17 and head>=33);
    action:=case when lp::int+rp::int+duck::int>1 then 3 when duck then 2 when lp then 0 when rp then 1
      when l between 20 and 126 and r between 20 and 126 and a<31 and b<31 and le<12 and re<12 and abs(d)<=18 and abs(h)<=20 then -1 else -2 end;
    if prev=-1 and action<>-1 then raise exception 'Start with both hands in guard'; end if;
    if action=-1 then armed:=true;
    elsif action>=0 then
      if armed and not resolved and ended is null then
        resolved:=true;
        if ms-opened<120 or action<>seed%3 then
          misses:=misses+1;
          if misses=3 then ended:=ms; end if;
        else hits:=hits+1; end if;
      end if;
      armed:=false;
    end if;
    prev:=ms;
  end loop;
  return jsonb_build_object('width',width,'seed',seed,'round',turn,'opened',opened,'last',prev,
    'armed',armed,'resolved',resolved,'hits',hits,'misses',misses,'ended',ended);
end $$;
revoke execute on function public.boxing_segment(jsonb,jsonb) from public,anon,authenticated;

-- Advertise motion support without duplicating the assessment transaction.
alter function public.hunter_assessment(jsonb) rename to hunter_assessment_78;
revoke execute on function public.hunter_assessment_78(jsonb) from public,anon,authenticated;
create function public.hunter_assessment(payload jsonb) returns jsonb
language sql security definer set search_path=public,pg_temp as $$
  select public.hunter_assessment_78(payload) ||
    case when payload->>'action'='checkpoint' then '{}'::jsonb else '{"boxingMotion":true}'::jsonb end
$$;
revoke execute on function public.hunter_assessment(jsonb) from public,anon;
grant execute on function public.hunter_assessment(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
