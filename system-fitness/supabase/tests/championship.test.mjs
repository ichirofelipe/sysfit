// @vitest-environment node
import {test,beforeAll,afterAll} from 'vitest'
import assert from 'node:assert/strict'
import {createLocalDatabase} from '../local/database.mjs'

let db,owner,season
const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0]
const rpc=async(action='view',extra={})=>(await one('select championship($1) r',[{action,owner,season,...extra}])).r
async function asHunter(id){
  await db.exec('reset role')
  owner=id
  await one("select set_config('request.jwt.claim.sub',$1,false)",[id])
  await db.exec('set role authenticated')
}
async function hunter(){
  await db.exec('reset role')
  const id=crypto.randomUUID()
  await one("insert into auth.users(id,email) values($1,$2)",[id,id+'@example.org'])
  await asHunter(id)
  await one('select complete_hunter_onboarding($1)',[{name:'Challenger',age:27,heightCm:165,weightKg:62,sex:'other',bodyProfile:'balanced',fitnessGoal:'strength',stats:{strength:30,speed:24,stamina:29},restrictions:[]}])
  season=(await rpc()).season
  return id
}
beforeAll(async()=>{db=await createLocalDatabase()},30000)
afterAll(async()=>db.close())
const clock=async seconds=>db.exec(`reset role;update championship_attempts set started=now()-interval '${seconds} seconds'
  where not closed and entry in(select id from championship_entries where hunter=auth.uid());set role authenticated`)
const sample=(move,duration,tilt=10)=>Array.from({length:duration*5+1},(_,i)=>{
  const down=i%5===2||i%5===3
  return [i*200,...(move==='push'?[170,down?80:160,170,tilt]:move==='squat'?[down?90:170,170,down?110:170,75]:[170,90,170,tilt])]
})
async function live(nonce,frames,seconds=1){
  await clock(seconds)
  await rpc('checkpoint',{nonce,frames:frames.slice(0,seconds*5+1)})
}

test('server clocks, unmodified live prefix, counted scores, replay rejection and three starts',async()=>{
  await hunter()
  const begin=()=>rpc('begin',{event:'strength'})
  const {nonce}=await begin()
  await assert.rejects(begin(),/active attempt/)
  const frames=sample('push',60)
  await assert.rejects(rpc('submit',{nonce,frames}),/timing/)
  await live(nonce,frames,30)
  await clock(60)
  await assert.rejects(rpc('submit',{nonce,frames:sample('push',60,11)}),/changed live/)
  await assert.rejects(rpc('submit',{nonce,frames:frames.slice(0,-4)}),/60 seconds/)
  const board=await rpc('submit',{nonce,frames,score:999,division:'Open'})
  assert.equal(board.best.strength,60)
  assert.equal(board.attempts.strength,1)
  assert.equal(board.rows[0].place,1)
  assert.equal(board.best.overall,undefined)
  assert.equal((await one("select count(*)::int n from player_activity where arena_mode='championship'")).n,1)
  await assert.rejects(rpc('submit',{nonce,frames}),/expired or changed/)
  const second=await begin()
  await live(second.nonce,frames,30)
  await clock(60)
  await assert.rejects(rpc('submit',{...second,frames}),/Duplicate/)
  await rpc('stop',second)
  await rpc('stop',await begin())
  await assert.rejects(begin(),/three attempts/)
  await assert.rejects(one('select * from championship_attempts'),/permission denied/)
  assert.equal((await one("select arena_journal()->>'seasonPoints' pts")).pts,'0')
})
test('Speed checks restrictions, locks division and rejects a new month or a stale attempt',async()=>{
  await hunter()
  await one("select set_movement_limit('lower-body',true)")
  await assert.rejects(rpc('begin',{event:'speed'}),/restricted/)
  await assert.rejects(rpc('begin',{event:'survival'}),/restricted/)
  await one("select set_movement_limit('lower-body',false)")
  await assert.rejects(rpc('begin',{event:'speed',season:'2000-02'}),/Month changed/)
  const {nonce}=await rpc('begin',{event:'speed'})
  const frames=sample('squat',60)
  await live(nonce,frames,30)
  await clock(60)
  await db.exec("reset role;update progression_state set rank='S' where user_id=auth.uid();set role authenticated")
  const view=await rpc('submit',{nonce,frames})
  assert.equal(view.best.speed,60)
  assert.equal(view.division,'Open')
  assert.equal(view.attempts.speed,1)
  const second=await rpc('begin',{event:'speed'})
  await db.exec("reset role;update championship_attempts set expires=now()-interval '1 second' where not closed;set role authenticated")
  await assert.rejects(rpc('submit',{...second,frames}),/expired/)
  assert.equal((await rpc()).active,null)
})

test('plank segments bank only continuous verified seconds and cannot be replayed',async()=>{
  await hunter()
  const {nonce}=await rpc('begin',{event:'endurance'})
  const frames=sample('plank',30)
  await live(nonce,frames)
  await clock(30)
  const broken=structuredClone(frames)
  broken[50][3]=75
  await assert.rejects(rpc('submit',{nonce,frames:broken,more:true}),/interrupted/)
  const next=await rpc('submit',{nonce,frames,more:true})
  assert.equal(next.score,30)
  await clock(39)
  await assert.rejects(rpc('submit',{nonce:next.nonce,frames:sample('plank',9,13)}),/segment changed/)
  const end=await rpc('submit',{nonce:next.nonce,frames:sample('plank',9)})
  assert.equal(end.best.endurance,39)
  assert.equal(end.active,null)
})
test('Survival locks movements, rest and deadlines, keeping whole rounds on exit',async()=>{
  await hunter()
  let action=await rpc('begin',{event:'survival'})
  for(const [move,duration] of [['squat',5],['push',3],['plank',10]]){
    const frames=sample(move,duration,14)
    await live(action.nonce,frames)
    await clock(duration)
    const view=await rpc('submit',{nonce:action.nonce,frames})
    assert.equal(view.active.score,move==='plank'?1:0)
    const nonce=view.active.nonce
    await assert.rejects(rpc('continue',{nonce}),/Wait/)
    if(move==='plank'){
      assert.equal(view.active.goal,7)
      assert.equal((await rpc('stop',{nonce})).best.survival,1)
    }else{
      await db.exec("reset role; update championship_attempts set ready=now() where not closed;set role authenticated")
      action=await rpc('continue',{nonce})
    }
  }
})
test('balanced Overall, ties and permanent trophies survive deletion and cannot be pinned early',async()=>{
  const first=await hunter(),second=await hunter(),third=await hunter()
  await db.exec('reset role')
  for(const [id,values] of [[first,[40,30,100,5]],[second,[30,30,100,5]],[third,[30,30,100,5]]]){
    const entry=await one("insert into championship_entries(hunter,season,division) values($1,$2,'Open') returning id",[id,season])
    for(const [i,event] of ['strength','speed','endurance','survival'].entries()){
      await one('insert into championship_attempts(entry,event,attempt,score,closed,expires) values($1,$2,1,$3,true,now())',[entry.id,event,values[i]])
    }
  }
  await asHunter(first)
  const pin=()=>one('select pin_trophies($1)',[{items:['champ-overall']}])
  await assert.rejects(pin(),/earned trophies/)
  await db.exec('reset role')
  await one("update championship_entries set season='2001-01' where hunter in ($1,$2,$3)",[first,second,third])
  await asHunter(first)
  await pin()
  const board=async()=> (await rpc('view',{month:'2001-01'})).rows.filter(r=>r.event==='overall')
  assert.deepEqual((await board()).map(r=>[r.score,r.place]),[[4000,1],[3750,2],[3750,2]])
  assert.ok((await one("select arena_journal()->'collection' c")).c.earned.includes('champ-overall'))
  await asHunter(second)
  await one('select moderate_content($1)',[{action:'block',id:first}])
  assert.equal((await board()).find(r=>r.me).place,2)
  assert.equal((await board())[0].name,'Anonymous hunter')
  await db.exec('reset role')
  await one('delete from auth.users where id=$1',[first])
  await asHunter(second)
  assert.equal((await board()).find(r=>r.me).place,2)
  assert.equal((await board())[0].name,'Anonymous hunter')
  await assert.rejects(pin(),/earned trophies/)
})
