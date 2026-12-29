// @vitest-environment node
import assert from 'node:assert/strict'
import { beforeAll as before, afterAll as after, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

let db
const uid = '00000000-0000-4000-8000-000000000001'
const row = async (sql, params) => (await db.query(sql, params)).rows[0]

before(async () => {
  // The legacy five-stage RPC is superseded by the individual measurement protocol.
  db = await createLocalDatabase({through:'20270127_phase74_championships.sql'})
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
  await db.query('insert into auth.users(id,email) values ($1,$2)', [uid, 'test@example.org'])
}, 30000)
after(() => db.close())

test('new players start with bodyweight', async () => {
  assert.equal((await row('select equipment_item_id from equipment_ownership')).equipment_item_id, 'bodyweight')
})

// Real bodyweight targets. The tests advance only the fixture's registration clock.
const session = (id, mission = 'daily-prescribed-session', count = 1, done = count, move = 'push', pushTarget=12) => {
  const custom=mission==='general-training'
  const cardio=mission==='weekly-cardio-sessions'
  const workoutType=cardio?'cardio-endurance':move==='squat'?'lower-body':'full-body'
  const targets=cardio
    ? [['Warm-up walk','3 min',0],['Run intervals','60s run / 60s walk',0],['High knees','18s',30],
       ['Jumping jacks','27s',30],['Bodyweight squats',9,30],['Cool-down walk','3 min',0]]
    : move==='squat'
    ? [['Leg swings','30s',0],['Bodyweight squats',9,60],['Single-leg deadlifts',7,60],
       ['Reverse lunges',7,60],['Glute bridges',9,45],['Standing quad stretch','45s',0]]
    : [["World's greatest stretch",5,0],...custom
        ? [move==='plank'?['Plank','30s',30]:['Push-ups',pushTarget,45]]
        : [['Burpees',5,60],['Push-ups',7,45],['Bodyweight squats',9,45],['Plank','18s',30]],
      ['Deep breathing','2 min',0]]
  const blocks=targets.map(([exerciseName,target,restSeconds],blockIndex)=>{
    const phase=blockIndex===0?'warm-up':blockIndex===targets.length-1?'cool-down':'main'
    const targetSets=custom || phase!=='main'?1:2
    const complete=blockIndex<Math.floor(targets.length*done/count)
    const timed=typeof target==='string'
    const amount=timed?[...target.matchAll(/(\d+)\s*(min|s)/g)].reduce((n,m)=>n+Number(m[1])*(m[2]==='min'?60:1),0):target
    const completedSets=complete?targetSets:0
    return {blockIndex,exerciseName,phase,targetSets,restSeconds,targetReps:String(target),done:complete,
      completedSets,setAmounts:Array(completedSets).fill(amount),completedSeconds:timed?completedSets*amount:0,
      completedReps:timed?0:completedSets*amount}
  })
  return {session:{clientRunId:id,missionId:mission,elapsedSeconds:1500,sqs:90,primaryStat:'strength',
    secondaryStat:'stamina',workoutType,tier:custom?'builder':'foundation'},blocks,feedback:['just-right']}
}
const register=payload=>row('select begin_training($1)',[payload])
const score=async payload=>(await row('select finalize_session_run($1) receipt',[payload])).receipt
async function finish(payload){
  const params=[payload.session.clientRunId]
  if(!await row('select id from session_runs where user_id=auth.uid() and client_run_id=$1',params)){
    await register(payload)
    await db.exec('reset role')
    await db.query("update training_plans set registered_at=now()-interval '30 minutes' where hunter=auth.uid() and run_key=$1",params)
    await db.exec('set role authenticated')
  }
  return score(payload)
}
const profile = () => row('select * from progression_state where user_id=auth.uid()')
const onboarding = { name:'Example', age:27, heightCm:165, weightKg:62, sex:'other',
  bodyProfile:'balanced', fitnessGoal:'strength', stats:{ strength:30, speed:24, stamina:29 }, restrictions:[] }


const rpc=async(action,params={})=>(await row('select hunter_assessment($1) response',[{owner:uid,action,...params}])).response
const clock=async seconds=>db.exec(`reset role; update hunter_assessments set ready=now()-interval '2 seconds',
  started=case when nonce is not null then now()-interval '${seconds} seconds' end where hunter=auth.uid() and finished is null; set role authenticated`)
const frames=(stage,cues,seconds,variant=0)=>Array.from({length:seconds*8+1},(_,i)=>{
  const ms=i*125
  const down=stage===2?cues.some(t=>ms>=t+600&&ms<t+1350):ms%2000>=500&&ms%2000<1300
  if(stage===1)return [ms,170,down?85:165,170,5+variant]
  if(stage===3)return [ms,170,90,170,4+variant]
  return [ms,down?94:170,171,down?95:170,down?50:85-variant]
})
test('manual entries cannot seed, replace, or qualify a hunter',async()=>{
  await db.exec('set role authenticated')
  await row('select complete_hunter_onboarding($1)',[onboarding])
  assert.equal((await profile()).strength,0)
  await assert.rejects(row('select complete_stat_calibration($1)',[{speed:100}]),/permission denied/)
  await assert.rejects(row("select start_arena('rank')"),/Hunter Assessment/)
  await assert.rejects(rpc('view',{owner:'someone'}),/Sign in/)
  await assert.rejects(rpc('submit',{scores:{strength:100}}),/No open/)
  const view=await rpc('view')
  assert.equal(view.gate.qualified,false)
  assert.deepEqual(view.history,[])
})
test('one full workout earns rewards and mastery per day and never changes stats',async()=>{
  const partial=await finish(session('part',undefined,2,1))
  assert.equal(partial.awardedXp,0)
  assert.equal((await rpc('view')).reward,null)
  const full=await finish(session('full'))
  assert.equal(full.trainingPaid,true)
  assert.equal(full.awardedCoins,40)
  assert.equal(full.weeklyUnits,1)
  assert.deepEqual(await finish(session('full')),full)
  const again=await finish(session('again','weekly-strength-sessions'))
  assert.equal(again.awardedCoins+again.awardedXp,0)
  assert.equal(again.trainingPaid,false)
  assert.equal((await profile()).strength,0)
  const claim={run:full.sessionRunId,choice:'buff'}
  const status=await rpc('claim',claim)
  assert.deepEqual(status.mastery,{'full-body':1})
  assert.equal(status.buff.remaining,3)
  await assert.rejects(rpc('claim',{...claim,choice:'gold'}),/unavailable/)
  const play=async (action,extras={})=>(await row('select dungeon_gate($1) d',[{action,owner:uid,combat:5,tier:0,...extras}])).d
  const start=await play('start')
  assert.equal(start.fight.boost,'full-body')
  assert.equal(start.fight.attack,17)
  assert.equal((await play('view')).remaining,2)
  await play('leave',{nonce:start.fight.nonce})
})
test('server clocks, recovery, angle evidence, results, exam gate and cooldown',async()=>{
  for(const [i,duration] of [45,24,60,30,60].entries()){
    const stage=i+1
    if(i){
      await assert.rejects(rpc('begin',{stage}),/recovery/)
      await clock(0)
    }
    let {nonce,cues}= (await rpc('begin',{stage})).stage
    if(!i){
      await assert.rejects(rpc('submit',{nonce,frames:frames(stage,cues,duration)}),/Incomplete/)
      await rpc('retry',{nonce})
      await clock(0)
      const retry=await rpc('begin',{stage})
      await assert.rejects(rpc('submit',{nonce}),/changed/)
      nonce=retry.stage.nonce
    }
    const evidence=frames(stage,cues,duration)
    await clock(duration+1)
    await assert.rejects(rpc('submit',{nonce,frames:evidence}),/Live camera/)
    await clock(duration/2+1)
    await rpc('checkpoint',{nonce,frames:evidence.slice(0,duration*4+1)})
    await clock(duration+1)
    const changed=structuredClone(evidence)
    changed[2][1]-=2
    await assert.rejects(rpc('submit',{nonce,frames:changed}),/Live camera/)
    await assert.rejects(rpc('submit',{nonce,frames:evidence.slice(16)}),/Incomplete/)
    const result=await rpc('submit',{nonce,frames:evidence,score:999})
    if(stage<5)assert.equal(result.history.length,0)
  }
  const r=await rpc('view')
  assert.equal(r.history.length,1)
  assert.deepEqual(r.history[0].results,[22,100,60,15,30])
  assert.equal(r.history[0].scores.strength,73)
  assert.equal((await profile()).strength,73)
  assert.equal(r.gate.qualified,true)
  await assert.rejects(rpc('begin',{stage:1}),/cooldown/)
  assert.equal((await row("select start_arena('rank') r")).r.target,'D')
  await db.exec("reset role; update hunter_assessments set finished=now()-interval '61 days'; set role authenticated")
  assert.equal((await rpc('view')).gate.qualified,false)
  const {stage}=await rpc('begin',{stage:1})
  await clock(23)
  await rpc('checkpoint',{nonce:stage.nonce,frames:frames(1,null,45).slice(0,181)})
  await clock(46)
  await assert.rejects(rpc('submit',{nonce:stage.nonce,frames:frames(1,null,45)}),/Duplicate/)
  const fresh=frames(1,null,45)
  fresh.at(-1)[2]-=1
  await rpc('submit',{nonce:stage.nonce,frames:fresh})
})

test('charges run out on entry, alternate Gold and mastery titles settle once',async()=>{
  const gate=async(action,nonce)=>(await row("select dungeon_gate($1) d",[{action,nonce,owner:uid,combat:5,tier:0}])).d
  for(const [remaining,expected] of [[1,'full-body'],[0,'full-body'],[0,null]]){
    const started=await gate('start')
    assert.equal(started.remaining,remaining)
    assert.equal(started.fight.boost,expected)
    await gate('leave',started.fight.nonce)
  }
  for(let n=1;n<=4;n++){
    await db.exec(`reset role; update training_days_69 set day=timezone('Asia/Manila',now())::date-${n}
      where hunter=auth.uid() and day=timezone('Asia/Manila',now())::date; set role authenticated`)
    const result=await finish(session('week'+n,'weekly-strength-sessions'))
    const before=await profile()
    const status=await rpc('claim',{run:result.sessionRunId,choice:'gold'})
    assert.equal(status.mastery['full-body'],n+1)
    assert.equal((await profile()).coins,before.coins+10)
    await assert.rejects(rpc('claim',{run:result.sessionRunId,choice:'buff'}),/already claimed/)
  }
  assert.ok((await profile()).unlocked_title_modifiers.includes('Vanguard I'))
  assert.equal((await profile()).strength,73)
})

test('discipline counts distinct checked days, ignores manual workouts and expires',async()=>{
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      select auth.uid(),'daily','Daily','{squat}','{6}','{6}',current_date-row_number() over ()::int,true,now()-i*interval '1 day'
      from unnest(array[0,0,1,31]) i;
    set role authenticated`)
  assert.equal((await rpc('view')).discipline,10)
  await assert.rejects(db.exec('select * from hunter_assessments'),/permission denied/)
  await assert.rejects(db.exec('select * from training_days_69'),/permission denied/)
})
