-- SYSFIT 1.0.17. Apply after phase 71. Pending hits retain their saved timing.
begin;
set local lock_timeout='5s';
do $check$
begin
  if to_regclass('public.hunter_assessments') is null or
     position('hunter_assessments' in coalesce(pg_get_functiondef(to_regprocedure('public.dungeon_gate(jsonb)')),''))=0 then
    raise exception 'Apply SYSFIT through phase 71 first';
  end if;
end $check$;

create or replace function public.gate_window(f jsonb, incoming int, second boolean) returns jsonb
language plpgsql volatile set search_path=public,pg_temp as $$
declare
  wave int:=coalesce((f->>'wave')::int,2);
  pace numeric:=(f->>'pace')::numeric;
  -- Use the attack track's speed. Recompute because Frost can start or
  -- expire on this very move, before the next attack track is generated.
  ms_per_unit numeric:=(gate_timing(f)->>'span')::numeric/100;
  extent numeric:=(f->>'outerZone')::numeric;
  radius int:=round(extent*ms_per_unit);
  style int:=case when second then 3 when f->>'intent'='Feint' then 2
    when wave=2 and random()<.6 then 2 else 1+floor(random()*3)::int end;
  windup int:=(case when second then 1050 when f->>'intent'='Feint' then 1380
    when f->>'intent'='Crush' then 1560 else 1150 end)+floor(random()*180)::int;
  turns jsonb:=case style
    when 1 then '[[0,0],[47,44],[67,27]]'::jsonb
    when 2 then '[[0,0],[23,38],[41,18],[66,47],[78,32]]'::jsonb
    else '[[0,0],[33,31],[58,30],[75,14]]'::jsonb end;
  last_x numeric:=(turns#>>'{-1,0}')::numeric;
  last_y numeric:=(turns#>>'{-1,1}')::numeric;
  approach numeric;
  lead_ms int;
  path jsonb;
begin
  -- Existing clients scale 52 path units to the near edge at 68 - extent.
  -- Keep the jukes, then travel at exactly extent/radius from the final
  -- reversal through both scoring zones. Only the total lead is rounded.
  approach:=(52-last_y)*(68-extent)/52*radius/extent;
  lead_ms:=round((windup*pace+case when (f->>'chill')::int>0 then 300 else 0 end)*last_x/100+approach);
  select jsonb_agg(jsonb_build_array(
    (p->>0)::numeric*(lead_ms-approach)*100/(lead_ms*last_x),p->1) order by n)
    into path from jsonb_array_elements(turns) with ordinality as points(p,n);
  return jsonb_build_object('hit',incoming,'impact',650+lead_ms+radius,'radius',radius,
    'extent',extent,'perfect',round((f->>'goldZone')::numeric*ms_per_unit),
    'reverse',case when second then not (f#>>'{defense,reverse}')::boolean else random()<.45 end,
    'path',path||'[[100,52]]'::jsonb);
end $$;
revoke execute on function public.gate_window(jsonb,integer,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'SYSFIT phase 72 installed. Full-speed defense starts on the next incoming hit.' as result;
