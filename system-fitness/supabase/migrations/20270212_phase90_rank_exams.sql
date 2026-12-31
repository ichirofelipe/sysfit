-- Phase 89 reads this plan for new exams, assessment gates and dungeon waves.
-- Existing exam receipts, hunter ratings and active wave snapshots stay intact.
begin;
set local lock_timeout='5s';

create or replace function public.rank_exam_plan(target text)
returns table(physical int,quick int,goals int[])
language sql immutable set search_path=public,pg_temp as $$
  -- Circuits repeat in order of squats, push-ups and forearm plank seconds.
  select p.physical,p.quick,p.goals from (values
    ('D',15,15,array[10,5,15]),
    ('C',35,20,array[15,10,25]),
    ('B',65,55,array[25,15,40]),
    ('A',110,90,array[35,22,60]),
    ('S',180,140,array[35,25,60,45,30,90]),
    ('SS',220,180,array[40,30,75,55,40,105]),
    ('SSS',255,225,array[30,22,60,45,33,90,60,45,120]),
    ('Monarch',285,280,array[40,25,75,55,40,105,70,55,150])
  ) p(tier,physical,quick,goals) where tier=target
$$;
revoke execute on function public.rank_exam_plan(text) from public,anon,authenticated;

commit;
