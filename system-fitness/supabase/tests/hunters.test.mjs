// @vitest-environment node
import {readFile} from 'node:fs/promises'
import {beforeAll,afterAll,test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

let db
const leader='00000000-0000-4000-8000-000000000050'
const second='00000000-0000-4000-8000-000000000051'
const other='00000000-0000-4000-8000-000000000052'
const query=async (sql,args=[]) => (await db.query(sql,args)).rows[0]
const actor=async id=>{
  await db.exec("reset role")
  await query("select set_config('request.jwt.claim.sub',$1,false)",[id])
  await db.exec("set role authenticated")
}
const rpc=async (name,arg)=>(await query('select '+name+'($1) result',[arg])).result
test('a phase 49 upgrade keeps existing players, balances and real starter-clan memberships',async()=>{
  const previous=await createLocalDatabase({through:'20270112_phase49_rune_recall.sql'})
  try{
    const migration=await readFile(new URL('../migrations/20270113_phase50_57_hunters.sql',import.meta.url),'utf8')
    await previous.query("insert into auth.users(id,email) values($1,'existing@example.test')",[leader])
    await previous.exec("update progression_state set coins=777;insert into clan_members(clan_id,user_id,display_name,hunter_rank) select 'c1',id,'Existing','C' from auth.users")
    await previous.exec(migration)
    expect((await previous.query('select display_name,coins from clan_members join progression_state using(user_id)')).rows)
      .toEqual([{display_name:'Existing',coins:777}])
    await expect(previous.exec(migration)).rejects.toThrow(/already detected/)
    await previous.exec('rollback')
  }finally{await previous.close()}
},30000)

beforeAll(async()=>{
  db=await createLocalDatabase()
  await db.exec(`
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,created_at timestamptz);
    create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',auth.uid()) $$;
    insert into auth.users(id,email) values ('${leader}','lead@example.test'),('${second}','member@example.test'),('${other}','other@example.test');
    update profiles set onboarding_completed_at=now(),name='Same display name',share_game_stats=true;
    update progression_state set rank='A',coins=900;
  `)
},30000)
afterAll(()=>db?.close())

test('starter clans have no fictional members and applications require their real leader',async()=>{
  expect((await query('select count(*)::int n from clan_members')).n).toBe(0)
  await actor(leader)
  const create=()=>query("select * from create_clan_with_cost('Test Squad','SQ','Training','invite-only')")
  await expect(create()).rejects.toThrow(/1000 Gold/)
  await db.exec("reset role; update progression_state set coins=1000 where user_id=auth.uid();set role authenticated")
  const {clan_id:team,remaining_coins:remaining}=await create()
  expect(remaining).toBe(0)
  await db.exec('reset role')
  expect(await query("select gold,balance from wallet_events where hunter=auth.uid() and reason='Clan creation'")).toEqual({gold:-1000,balance:0})
  await actor(leader)
  const action=(action,target,confirm)=>rpc('clan_office',{team,action,target,confirm})
  await actor(second)
  await action('apply')
  await expect(action('approve',second)).rejects.toThrow(/leader/)
  await actor(leader)
  expect((await action('view')).requests[0].id).toBe(second)
  await action('approve',second)
  await expect(action('approve',second)).rejects.toThrow(/pending/)
  await expect(action('transfer',other)).rejects.toThrow(/member/)
  await expect(action('disband',null,'SQ')).rejects.toThrow(/Transfer/)
  await expect(rpc('clan_office',{team,action:'decorate',style:3})).rejects.toThrow(/locked/)
  await db.exec('reset role')
  await db.query(`insert into clan_training_days(hunter,day,team)
    select p.id,date_trunc('week',timezone('Asia/Manila',now()))::date-i,$1 from profiles p,generate_series(-2,2) i
    where p.id in ($2,$3)`,[team,leader,second])
  await actor(leader)
  expect((await rpc('clan_office',{team,action:'decorate',style:1})).style).toBe(1)
  const rally=(await rpc('hunter_path',null)).tasks.at(-1)
  expect(rally.count).toBe(6)
  expect((await rpc('hunter_path',rally.id)).tasks.at(-1).claimed).toBe(true)
  await action('transfer',second)
  await action('leave')
  await actor(second)
  await expect(action('disband',null,'wrong')).rejects.toThrow(/tag/)
  await action('disband',null,'SQ')
  expect(await query('select count(*)::int n from clans where id=$1',[team])).toEqual({n:0})
})

test('XP remains cumulative across levels and by-rank results isolate the tier',async()=>{
  const score=async(lvl,xp)=>{
    await db.exec('reset role')
    await query('update progression_state set level=$1,xp=$2 where user_id=$3',[lvl,xp,second])
    await actor(second)
    return (await rpc('hunter_standings','all-time')).find(r=>r.isCurrentUser).score
  }
  const before=await score(20,1422)
  expect(await score(21,0)).toBe(before+1)
  await db.exec(`reset role;update progression_state set rank='C' where user_id='${other}'`)
  await actor(second)
  expect((await rpc('hunter_standings','by-rank')).some(r=>r.userId===other)).toBe(false)
})

test('old messages page through identical timestamps with chat visibility enforced',async()=>{
  await actor(leader)
  await db.exec("insert into chat_messages(channel_type,channel_id,sender_id,sender_name,message) select 'public','global',auth.uid(),'Hunter',n::text from generate_series(1,110) n")
  const page=m=>rpc('chat_history',{type:'public',channel:'global',before:m?.created_at,id:m?.id})
  const a=await page(),b=await page(a[0]),c=await page(b[0])
  expect([a.length,b.length,c.length]).toEqual([50,50,10])
  expect(new Set([...a,...b,...c].map(m=>m.id)).size).toBe(110)
  await actor(other)
  await rpc('moderate_content',{action:'block',id:leader})
  expect(await page()).toHaveLength(0)
})

test('season and journey claims use saved receipts and cannot pay twice',async()=>{
  await db.exec(`reset role;
   insert into season_scores values(to_char(timezone('Asia/Manila',now()),'YYYY-MM'),'${second}','Open',8,true);
   insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,blocks_done,total_blocks)
     values('${second}','general-training','Test','full-body','builder',1,2)`)
  await actor(second)
  await expect(rpc('hunter_path','first')).rejects.toThrow(/not yet/)
  const first=await rpc('hunter_path',null)
  const crest='season-'+first.season+'-1'
  const coins=async()=> (await query('select coins from progression_state where user_id=auth.uid()')).coins
  const before=await coins()
  expect((await rpc('hunter_path',crest)).collection).toContain(crest)
  await rpc('hunter_path',crest)
  expect(await coins()).toBe(before+50)
  await expect(rpc('hunter_path','season-'+first.season+'-3')).rejects.toThrow(/not yet/)
})

test('benchmarks compare personal baseline, current and best without other hunters',async()=>{
  await db.exec(`reset role;
    insert into movement_checks(user_id,movement,score,finished_at) values
    ('${leader}','push',5,now()-interval '2 months'),('${leader}','push',14,now()-interval '2 days'),
    ('${leader}','push',12,now()),('${second}','push',32,now())`)
  await actor(leader)
  expect((await query('select performance_record() r')).r.push).toMatchObject({baseline:5,latest:12,best:14,checks:3})
})

test('self deletion requires the current fresh session, correct owner and avatar cleanup',async()=>{
  await actor(other)
  const remove=(user=other,phrase='DELETE')=>query('select remove_my_account($1,$2) ok',[phrase,user])
  await expect(remove()).rejects.toThrow(/sign back in/)
  await db.exec(`reset role;insert into auth.sessions values('${other}','${other}',now());
    insert into storage.objects values('avatars','${other}/avatar.png')`)
  await actor(other)
  await expect(remove(leader)).rejects.toThrow(/sign back in/)
  expect((await remove(other,'preview')).ok).toEqual([other+'/avatar.png'])
  await expect(remove()).rejects.toThrow(/avatar/)
  await db.exec("reset role;delete from storage.objects where bucket_id='avatars'")
  await actor(other)
  expect((await remove()).ok).toBe(true)
  await db.exec('reset role')
  expect((await query('select count(*)::int n from auth.users')).n).toBe(2)
  expect(await query('select id from profiles where id=$1',[other])).toBeUndefined()
})
