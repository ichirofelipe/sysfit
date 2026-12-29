// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('manual reset previews, refuses stale confirmation and resets eight hunters without losing social connections',async()=>{
  const db=await createLocalDatabase()
  const script=await readFile(new URL('../admin/reset_all_hunters.sql',import.meta.url),'utf8')
  const run=async (confirmation='PREVIEW')=>{
    const sql=script.replace("values ('PREVIEW')",`values ('${confirmation}')`)
    return (await db.exec(sql)).flatMap(result=>result.rows)[0]
  }
  const one=async sql=>(await db.query(sql)).rows[0]
  const [first,second,third]=[1,2,3].map(n=>'00000000-0000-4000-8000-00000000000'+n)
  try {
    await db.exec(`
      insert into auth.users(id,email)
        select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'p'||n||'@example.test' from generate_series(1,8) n;
      set request.jwt.claim.sub='${first}';
      update profiles set onboarding_completed_at=now(),share_game_stats=true;
      update progression_state set level=13,rank='C',xp=42,coins=100,hunter_tokens=3,iron_fragments=5,
        strength=80,last_session_date=now(),streak_days=7,total_sessions_completed=6;
      insert into clan_members(clan_id,user_id,display_name,hunter_rank,sessions)
        select 'c1',id,name,'C',2 from profiles;
      insert into social_follows values ('${first}','${second}',now()),('${second}','${first}',now());
      insert into hunter_blocks(owner_id,blocked_id) values ('${first}','${third}');
      insert into feed_posts(user_id,hunter_name,rank_key,content) values(auth.uid(),'Existing Hunter','C','Hello');
      insert into chat_messages(channel_type,channel_id,sender_id,sender_name,message)
        values('public','global',auth.uid(),'Hunter','Hello');
      insert into skill_equips(user_id,skill_id) values(auth.uid(),'stealth');
      insert into hunter_milestones(hunter,badge) values(auth.uid(),'first');
      insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,blocks_done,total_blocks,awarded_xp,sqs)
        values(auth.uid(),'general-training','Test','full-body','builder',1,1,42,87);
      insert into arena_duels(host,guest,starts_at,ends_at,ranked,host_score,guest_score,rating_delta)
        values ('${first}','${second}',now()-interval '18 days',now()-interval '11 days',true,2,1,16);
      insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,started_at,finished_at)
        values(auth.uid(),'rank','D','{push}','{3}','{3}',current_date,true,now()-interval '1 hour',now());
      insert into retired_team_weeks(team,monday,training_days,contributors) values('c1',current_date,6,2);
      insert into retired_season_scores values('2024-01','Open',10,1);
      insert into premium_subscriptions(user_id,plan_id) values(auth.uid(),'yearly');
      insert into dungeon_state(hunter,stamp,spent,fight) values(auth.uid(),current_date,1,'{"hp":42}');
      insert into hunter_assessments(hunter,finished,scores) values(auth.uid(),now(),'{"speed":40}');
      insert into training_days_69(hunter,day,kind,run_key) values(auth.uid(),current_date,'full-body','sample');
      insert into championship_entries(hunter,season,division) values(auth.uid(),'2025-03','Open'),(null,'2025-03','Open');
      insert into championship_attempts(entry,event,attempt,score,expires)
        select id,'strength',1,20,now() from championship_entries;
      insert into championship_activity(id,user_id,played,event,seconds,score,stages)
        values(gen_random_uuid(),auth.uid(),now(),'strength',60,20,0);
      insert into premium_item_ownership(user_id,item_id) values(auth.uid(),'em-ranked');
    `)
    const snapshot=async()=>one(`select
      (select jsonb_agg(id order by id) from auth.users) users,
      (select jsonb_agg(to_jsonb(f)) from social_follows f) follows,
      (select jsonb_agg(to_jsonb(b)) from hunter_blocks b) blocks,
      (select jsonb_agg(user_id order by user_id) from clan_members) members,
      (select jsonb_agg(to_jsonb(p)) from feed_posts p) posts,
      (select jsonb_agg(to_jsonb(m)) from chat_messages m) messages,
      (select jsonb_agg(to_jsonb(sub)) from premium_subscriptions sub) subscriptions,
      (select jsonb_agg(to_jsonb(i)) from premium_item_ownership i) cosmetics`)
    const before=await snapshot()
    const preview=await run()
    expect(preview).toMatchObject({accounts:8,previous_level_13_rank_c:8,verified_fresh:null,previous_workouts:1,
      previous_championship_attempts:2,previous_gold:800,previous_arena_attempts:1,previous_duels:1,clan_memberships:8,posts:1,messages:1,follows:2})
    expect(await one('select rival_rating(auth.uid()) score')).toEqual({score:1016})
    await db.exec('update progression_state set xp=xp+1 where user_id=auth.uid()')
    await expect(run(preview.next_confirmation)).rejects.toThrow(/changed roster/)
    await db.exec('rollback')
    expect(await one('select count(*)::int n from session_runs')).toEqual({n:1})

    // A failure late in the transaction must restore even the earliest deleted rows.
    await db.exec(`create function deny_test_reset() returns trigger language plpgsql as $$
      begin raise exception 'forced failure'; end $$;
      create trigger deny_reset before update on public.adaptation_profile for each row execute function deny_test_reset();`)
    const current=await run()
    await expect(run(current.next_confirmation)).rejects.toThrow(/forced failure/)
    await db.exec('rollback; drop trigger deny_reset on public.adaptation_profile')
    expect(await one('select rival_rating(auth.uid()) score')).toEqual({score:1016})
    expect(await one('select count(*)::int n from championship_attempts')).toEqual({n:2})
    const result=await run(current.next_confirmation)
    expect(result).toMatchObject({accounts:8,verified_fresh:8,next_confirmation:null})
    expect(result.backup_schema).toMatch(/^sysfit_reset_[0-9_]+$/)
    expect(await one(`select count(*)::int n from ${result.backup_schema}.championship_attempts`)).toEqual({n:2})
    expect(await one(`select has_schema_privilege('authenticated','${result.backup_schema}','USAGE') access`)).toEqual({access:false})
    expect(await snapshot()).toEqual(before)
    expect(await one('select count(*)::int n from clan_members where hunter_rank=\'E\' and sessions=0')).toEqual({n:8})
    expect(await one('select share_game_stats from profiles where id=auth.uid()')).toEqual({share_game_stats:false})
    expect(await one('select rival_rating(auth.uid()) score')).toEqual({score:1000})
    for(const table of ['championship_attempts','championship_entries','championship_activity','hunter_assessments',
      'dungeon_state','training_days_69','wallet_events','arena_runs','session_runs','arena_duels','duel_credits','retired_team_weeks',
      'retired_season_scores','skill_equips','hunter_milestones','clan_training_days']){
      expect(await one('select count(*)::int n from '+table)).toEqual({n:0})
    }
    await expect(run(current.next_confirmation)).rejects.toThrow(/changed roster/)
    await db.exec('rollback; set role authenticated')
    const {path}=await one('select hunter_path(null) path')
    expect(path.tasks.find(t=>t.id==='first')).toMatchObject({count:0,claimed:false})
    await expect(one("select start_arena('rank')")).rejects.toThrow(/Hunter Assessment/)
  } finally {
    await db.close()
  }
},30000)
