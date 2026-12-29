// @vitest-environment node
import {readFile} from 'node:fs/promises'
import {beforeAll,afterAll,beforeEach,afterEach,test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

let db
const [a,b,c,d]=[1,2,3,4].map(i=>'00000000-0000-4000-8000-00000000006'+i)
const q=async(sql,args=[]) => (await db.query(sql,args)).rows[0]
const actor=async id=>{
  await db.exec('reset role')
  await q("select set_config('request.jwt.claim.sub',$1,true)",[id])
  await db.exec('set local role authenticated')
}
const remove=async id=>{
  await actor(id)
  expect(await q("select remove_my_account('DELETE',auth.uid()) gone")).toEqual({gone:true})
  await db.exec('reset role')
}
const objective=async key=>(await q('select hunter_path(null) path')).path.tasks.find(t=>t.id.startsWith(key))
const expired=`insert into arena_duels(host,guest,starts_at,ends_at,ranked)
  values ('${c}','${d}',now()-interval '10 days',now()-interval '3 days',true)`

beforeAll(async()=>{
  db=await createLocalDatabase({through:'20270113_phase50_57_hunters.sql'})
  await db.exec(`
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,created_at timestamptz);
    create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',auth.uid()) $$;
    insert into auth.users(id,email) values ${[a,b,c,d].map((id,i)=>`('${id}','p${i}@example.test')`).join(',')};
    insert into auth.sessions select id,id,now() from auth.users;
    update progression_state set rank='S', level=10-right(user_id::text,1)::int,streak_days=10-right(user_id::text,1)::int;
    update profiles set name='Hunter',onboarding_completed_at=now(),share_game_stats=true;
    insert into arena_duels(host,guest,starts_at,ends_at,ranked,host_score,guest_score,rating_delta)
      values ('${a}','${b}',now()-interval '18 days',now()-interval '11 days',true,2,1,16);
  `)
  await db.exec(await readFile(new URL('../migrations/20270114_phase60_61_integrity.sql',import.meta.url),'utf8'))
},30000)
beforeEach(async()=>{await db.exec('begin')})
afterEach(async()=>{await db.exec('rollback')})
afterAll(async()=>{await db.close()})

test('upgrade backfills both sides and deleting the opponent keeps the surviving rating and rival trophy',async()=>{
  expect(await q('select rival_rating($1) winner,rival_rating($2) loser',[a,b])).toEqual({winner:1016,loser:984})
  await remove(b)
  expect(await q('select rival_rating($1) rating,(select count(*)::int from arena_duels) matches,(select count(*)::int from duel_credits) credits',[a]))
    .toEqual({rating:1016,matches:0,credits:1})
  await actor(a)
  expect((await q("select rival_hub($1) hub",[{action:'list'}])).hub).toMatchObject({rating:1016,history:[]})
  expect((await q("select arena_journal()->'collection'->'earned' earned")).earned).toContain('rival')
  expect(await objective('duel')).toMatchObject({count:1})
})

test('an expired, unopened match settles before deletion and a scoring guest gets exactly one reward',async()=>{
  await db.exec(`${expired};
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,started_at,finished_at)
      select guest,'daily','Daily','{push}','{3}','{3}',timezone('Asia/Manila',starts_at)::date,true,
        starts_at+interval '1 hour',starts_at+interval '2 hours' from arena_duels where host='${c}'`)
  await remove(c)
  expect(await q('select rival_rating($1) rating',[d])).toEqual({rating:1016})
  await actor(d)
  const wallet=()=>q('select coins from progression_state where user_id=auth.uid()')
  const {coins}=await wallet()
  await q("select hunter_path('duel')")
  await q("select hunter_path('duel')")
  expect(await wallet()).toEqual({coins:coins+50})
})

test('a 0–0 draw cannot pay out even on direct claim',async()=>{
  await db.exec(expired)
  await actor(c)
  expect(await objective('duel')).toMatchObject({count:0,claimed:false})
  const wallet=()=>q('select coins from progression_state where user_id=auth.uid()')
  const before=await wallet()
  await db.exec('savepoint invalid_claim')
  await expect(q("select hunter_path('duel')")).rejects.toThrow(/not yet complete/)
  await db.exec('rollback to invalid_claim')
  expect(await wallet()).toEqual(before)
  await actor(d)
  expect(await objective('duel')).toMatchObject({count:0})
})

test('only personal points count, even when the other hunter scored',async()=>{
  await db.exec(`${expired};update arena_duels set host_score=0,guest_score=1,rating_delta=-16 where host='${c}'`)
  await actor(c)
  expect(await objective('duel')).toMatchObject({count:0})
  await actor(d)
  expect(await objective('duel')).toMatchObject({count:1})
  await remove(d)
  expect(await q('select rival_rating($1) rating',[c])).toEqual({rating:984})
})

test('a cancelled duel or an open match gives no reward and no rating change',async()=>{
  await db.exec(`${expired};update arena_duels set cancelled=true where host='${c}';
    insert into arena_duels(host,guest,starts_at,ends_at,ranked)
      values ('${c}','${d}',now()-interval '1 day',now()+interval '6 days',true)`)
  await actor(c)
  expect(await objective('duel')).toMatchObject({count:0})
  await remove(d)
  expect(await q('select rival_rating($1) rating',[c])).toEqual({rating:1000})
  await actor(c)
  expect(await objective('duel')).toMatchObject({count:0})
})

test('tied champions retain both slots after deletion while the open month stays live',async()=>{
  await db.exec(`
    insert into season_scores(season,hunter,division,clears,entered)
      select month,id,arena_division('S'),case when id='${c}' then 2 else 5 end,true
      from profiles cross join (values ('2024-01'),(to_char(timezone('Asia/Manila',now()),'YYYY-MM'))) s(month)
      where id<>'${d}';
  `)
  const places=async()=> (await db.query('select place::int from season_places where hunter=$1 order by season',[c])).rows.map(r=>r.place)
  expect(await places()).toEqual([3,3])
  await remove(a)
  expect(await places()).toEqual([3,2])
  await db.query('delete from auth.users where id=$1',[b])
  expect(await places()).toEqual([3,1])
  await actor(c)
  const {record}=await q("select arena_journal()->'seasonRecord' record")
  expect(record.podiums).toMatchObject([{place:3,month:'2024-01'}])
  expect(record.champions).toEqual([])
})

test('the same clan progress survives deletion in HQ, weekly objective and one-time payout',async()=>{
  await db.exec(`
    insert into clan_members(clan_id,user_id,display_name,hunter_rank) select 'c1',user_id,'Hunter',rank from progression_state;
    insert into clan_training_days(hunter,day,team)
      select p.id,date_trunc('week',timezone('Asia/Manila',now()))::date+i,'c1' from profiles p,generate_series(0,2) i
      where p.id in ('${a}','${b}');
  `)
  for(const pass of [1,2]){
    if(pass===2) await remove(b)
    await actor(a)
    expect(await q("select clan_training_total('c1') total,clan_office($1) office",[{action:'view',team:'c1'}]))
      .toMatchObject({total:6,office:{days:6,hunters:2,mine:3,lifetime:6}})
    expect(await objective('hall-')).toMatchObject({count:6,claimed:false})
  }
  const wallet=()=>q('select iron_fragments iron from progression_state where user_id=auth.uid()')
  const {iron}=await wallet()
  const {id}=await objective('hall-')
  await q('select hunter_path($1)',[id])
  await q('select hunter_path($1)',[id])
  expect(await wallet()).toEqual({iron:iron+3})
  await actor(c)
  expect(await objective('hall-')).toMatchObject({count:0})
})

test('a missing teammate cannot break a three-phase raid before a survivor opens the forge',async()=>{
  await db.exec(`
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,started_at,finished_at,raid_clan,boss_phase)
      select (case when i=1 then '${b}' else '${a}' end)::uuid,'raid','Raid','{push}','{3}','{3}',
        date_trunc('week',timezone('Asia/Manila',now()))::date-7+i,true,now()-interval '8 days',now()-interval '7 days','c1',i
      from generate_series(0,2) i
  `)
  await remove(b)
  await actor(a)
  expect(await q("select arena_journal()->'raidWins' journal,forge_hub('{}')->'wins' forge")).toEqual({journal:1,forge:1})
})

test('blocked hunters remain in the order but are hidden both ways on all leaderboards',async()=>{
  await db.exec(`
    update profiles set share_game_stats=false where id='${d}';
    insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,blocks_done,total_blocks,awarded_xp,sqs)
      select user_id,'general-training','Test','full-body','builder',1,1,level*10,level*10 from progression_state;
  `)
  await actor(c)
  for(const blocked of [false,true]){
    if(blocked) await q('select moderate_content($1)',[{action:'block',id:a}])
    for(const period of ['weekly','all-time','by-rank']){
      const {rows}=await q('select hunter_standings($1) rows',[period])
      expect(rows.map(r=>r.userId)).toEqual(blocked?[b,c]:[a,b,c])
      expect(rows.find(r=>r.isCurrentUser).rank).toBe(3)
    }
    const hall=(await db.query('select id,rank_place::int,streak_place::int,sqs_place::int from hall_of_fame order by rank_place')).rows
    expect(hall.map(r=>r.id)).toEqual(blocked?[b,c]:[a,b,c])
    expect(hall.at(-1)).toEqual({id:c,rank_place:3,streak_place:3,sqs_place:3})
  }
  await actor(a)
  expect((await q("select hunter_standings('all-time') rows")).rows.map(r=>r.userId)).toEqual([a,b])
  for(const relation of ['competition_pool','retired_team_weeks','retired_season_scores','duel_credits']){
    expect(await q("select has_table_privilege(current_user,$1,'SELECT') allowed",[relation])).toEqual({allowed:false})
  }
})
