// Run with node supabase/local/assessment-audit.mjs. No network or live credentials.
// The release bundle is tested in a fresh, in-memory Phase 68 database.
// FAIL indicates an open issue. REVIEW indicates a product rule that needs a decision.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createLocalDatabase } from './database.mjs'

const db=await createLocalDatabase({through:'20270121_phase68_timing.sql'})
const one=async (sql,params)=>(await db.query(sql,params)).rows[0]
const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
const bundle=await readFile(new URL('../SYSFIT-1.0.16-from-phase68.sql',import.meta.url),'utf8')
const user=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
let owner
async function login(n){
  owner=user(n)
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
  await db.query('insert into auth.users(id,email) values ($1,$2)',[owner,n+'@example.invalid'])
  await db.exec('set role authenticated')
  await one('select complete_hunter_onboarding($1)',[{name:'Test '+n,age:27,heightCm:165,weightKg:62,
    sex:'other',fitnessGoal:'strength',bodyProfile:'balanced',stats:{strength:30,speed:24,stamina:29},restrictions:[]}])
}
const rpc=async(action,args={})=>(await one('select hunter_assessment($1) r',[{owner,action,...args}])).r
const gate=async(action,nonce)=>(await one('select dungeon_gate($1) r',[{owner,action,nonce,combat:4,tier:0}])).r
const profile=()=>one('select strength,speed,stamina,rank,level,coins,xp from progression_state where user_id=auth.uid()')
const daily='daily-prescribed-session', weekly='weekly-strength-sessions'
async function workout(id,missionId){
  const drill=missionId==='general-training'
  const moves=[["World's greatest stretch",5,0],...drill?[['Push-ups',12,45]]:
    [['Burpees',5,60],['Push-ups',7,45],['Bodyweight squats',9,45],['Plank','18s',30]],['Deep breathing','2 min',0]]
  const blocks=moves.map(([exerciseName,target,restSeconds],blockIndex)=>{
    const phase=!blockIndex?'warm-up':blockIndex===moves.length-1?'cool-down':'main'
    const sets=drill||phase!=='main'?1:2
    const reps=typeof target==='number'
    const value=target==='2 min'?120:parseInt(target,10)
    return {exerciseName,phase,blockIndex,restSeconds,targetSets:sets,completedSets:sets,targetReps:String(target),
      completedReps:reps?value*sets:0,completedSeconds:reps?0:value*sets,setAmounts:Array(sets).fill(value),done:true}
  })
  const payload={session:{clientRunId:id,missionId,elapsedSeconds:1500,workoutType:'full-body',
    tier:drill?'builder':'foundation',primaryStat:'strength',secondaryStat:'stamina'},blocks,feedback:['just-right']}
  await one('select begin_training($1)',[payload])
  await admin("update training_plans set registered_at=now()-interval '30 minutes' where hunter=auth.uid()")
  return (await one('select finalize_session_run($1) r',[payload])).r
}
const clock=seconds=>admin(`update hunter_assessments set ready=now()-interval '1 second',
  started=case when nonce is not null then now()-interval '${seconds} seconds' end where hunter=auth.uid() and finished is null`)
const samples=(seconds,pose)=>Array.from({length:seconds*8},(_,i)=>[125*i,...pose(125*i)])
async function idleCheck(index,seconds){
  await clock(0)
  const {nonce}=(await rpc('begin',{stage:index})).stage
  const frames=samples(seconds,()=>[170,165+index,170,85])
  await clock(seconds/2+1)
  await rpc('checkpoint',{nonce,frames:frames.slice(0,seconds*4+1)})
  await clock(seconds+1)
  return rpc('submit',{nonce,frames})
}
function check(name,pass,detail,review=false){
  console.log(pass?'PASS':review?'REVIEW':'FAIL',name,JSON.stringify(detail))
  if(!pass&&!review)process.exitCode=1
}
async function compareOrder(first,second){
  const a=await workout('one',first), b=await workout('two',second)
  assert.equal(a.trainingPaid,true)
  assert.equal(b.trainingPaid,false)
  assert.equal(b.awardedXp+b.awardedCoins,0)
  return {xp:a.awardedXp+b.awardedXp,gold:a.awardedCoins+b.awardedCoins}
}

try{
  await login(1)
  await workout('old',daily)
  const old=await profile(), fight=(await gate('start')).fight
  await db.exec('reset role')
  await db.exec(bundle)
  await db.exec('set role authenticated')
  assert.deepEqual(await profile(),old)
  assert.deepEqual((await gate('view')).fight,fight)
  await gate('leave',fight.nonce)
  const duplicate=await workout('new',daily)
  assert.equal(duplicate.awardedCoins+duplicate.awardedXp,0)
  console.log('PASS Upgrade preserved progression, active fight and daily limit')

  await login(2)
  const prior={strength:80,speed:90,stamina:100,agility:70,endurance:100}
  await db.exec('reset role')
  await db.query("insert into hunter_assessments(hunter,finished,measured,scores) values(auth.uid(),now()-interval '80 days',$1,$1)",[prior])
  await db.exec('set role authenticated')
  assert.equal((await rpc('view')).gate.qualified,false)
  let r
  for(const [i,seconds] of [45,24,60,30,60].entries()) r=await idleCheck(i+1,seconds)
  assert.deepEqual(r.history[0].results,[0,0,0,0,0])
  let exam
  try{exam=(await one("select start_arena('rank') r")).r.target}
  catch(e){if(!e.message.includes('Hunter Assessment'))throw e}
  check('Expired scores cannot qualify a zero-movement retest',!r.gate.qualified&&!exam,{scores:r.history[0].scores,exam})
  check('No cooldown for an entirely unscored retest',!r.next,{next:r.next},true)

  await db.exec('reset role')
  const cues=[2000,10000,18000]
  async function drill(early){
    const frames=samples(24,t=>cues.some(c=>(early&&t>=c-250&&t<c+375)||(t>=c+3625&&t<c+4000))
      ?[95,165,110,55]:[170,165,170,80])
    return (await one('select cue_score($1::jsonb,$2::int[]) n',[JSON.stringify(frames),cues])).n
  }
  const late=await drill(false), premature=await drill(true)
  check('A false start cannot improve an identical late response',premature<=late,{late,premature})
  await login(3)
  const dailyFirst=await compareOrder(daily,weekly)
  await login(4)
  const weeklyFirst=await compareOrder(weekly,daily)
  check('Same workout rewards regardless of entry point',dailyFirst.xp===weeklyFirst.xp&&dailyFirst.gold===weeklyFirst.gold,
    {dailyFirst,weeklyFirst},true)

  await login(5)
  await assert.rejects(one("select set_skill_equipped('endurance-monk',true)"),/locked/i)
  for(let i=0;i<20;i++)assert.equal((await workout('short'+i,'general-training')).trainingPaid,false)
  let unlocked=true
  try{await one("select set_skill_equipped('endurance-monk',true)")}
  catch(e){if(!e.message.includes('locked'))throw e;unlocked=false}
  check('Activity-only sessions and skill credit',!unlocked,{unlocked,mastery:(await rpc('view')).mastery},true)

  await login(6)
  await admin(`insert into hunter_assessments(hunter,opened,ready,results)
    values(auth.uid(),now()-interval '44 minutes 45 seconds',now()-interval '1 second','{10,80,40,10}')`)
  const {stage} = await rpc('begin',{stage:5})
  const remaining=(Date.parse(stage.expires)-Date.parse(stage.started))/1000
  check('Enough time to finish an accepted final check',remaining>=60,{secondsLeft:remaining,required:60})

  await login(7)
  const {nonce}=(await rpc('begin',{stage:1})).stage
  const push=samples(45,t=>[170,t%2000>=500&&t%2000<1300?85:165,170,5])
  await clock(23)
  await rpc('checkpoint',{nonce,frames:push.slice(0,181)})
  await clock(46)
  let rejected=false
  try{await rpc('submit',{nonce,frames:push.slice(0,-4)})}
  catch(e){if(!e.message.includes('Incomplete test window'))throw e;rejected=true}
  check('Tracking tolerances agree at the end of the check',!rejected,{gapMs:625,clientLimitMs:900,rejected})
  await login(8)
  await admin(`insert into hunter_assessments(hunter,finished,scores)
    values(auth.uid(),now(),'{"speed":90,"strength":80,"stamina":100,"endurance":100,"agility":70}');
    insert into training_days_69(hunter,day,kind,run_key,run_id,choice,remaining,expires)
    values(auth.uid(),timezone('Asia/Manila',now())::date,'lower-body','fixture',gen_random_uuid(),'buff',3,now()+interval '1 hour')`)
  const start=await gate('start')
  assert.equal(start.remaining,2)
  const f=start.fight
  assert.equal(f.double,false)
  await admin("update dungeon_state set started=clock_timestamp()-interval '1 second' where hunter=auth.uid()")
  const {fight:incoming}=(await one('select dungeon_gate($1) r',[{owner,action:'move',move:'attack',nonce:f.nonce,combat:4}])).r
  await admin("update dungeon_state set started=clock_timestamp()-interval '6 seconds' where hunter=auth.uid()")
  const resolved=await gate('view')
  assert.equal(resolved.remaining,2)
  assert.equal(f.hp-resolved.fight.hp,incoming.defense.hit)
  // DungeonGates shows fight.hit before the strike and defense.hit when defending.
  check('Unshielded damage preview includes Endurance and training resistance',f.hit===incoming.defense.hit,
    {preview:f.hit,defense:incoming.defense.hit,lost:f.hp-resolved.fight.hp})
  await gate('leave',resolved.fight.nonce)
  await admin("update training_days_69 set expires=now()-interval '1 second' where hunter=auth.uid()")
  const expired=await gate('start')
  assert.equal(expired.fight.boost,null)
  console.log('PASS Buff expires and reloading does not spend charges')
}finally{await db.close()}
