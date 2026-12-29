// @vitest-environment node
import { test, expect } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('upgrades a phase 41 hunter, replays paid receipts and accepts the original pending plan',async()=>{
  const hunter = '00000000-0000-4000-8000-000000000042'
  const workout = id => ({
    session:{clientRunId:id,missionId:'general-training',elapsedSeconds:600,primaryStat:'strength',
      secondaryStat:'stamina',workoutType:'full-body',tier:'builder',pauseSeconds:30},
    blocks:[["World's greatest stretch",'warm-up','5',0],['Push-ups','main','12',45],['Deep breathing','cool-down','2 min',0]]
      .map(([exerciseName,phase,targetReps,restSeconds],blockIndex)=>({
        exerciseName,phase,targetReps,restSeconds,blockIndex,targetSets:1,completedSets:1,done:true,
        completedReps:blockIndex===2?0:Number(targetReps),completedSeconds:blockIndex===2?120:0,
        setAmounts:[blockIndex===2?120:Number(targetReps)],
      })),
    feedback:['just-right'],
  })
  const finish=async (db,id)=>(await db.query('select finalize_session_run($1) as receipt',[workout(id)])).rows[0].receipt
  let original
  const db=await createLocalDatabase({beforeMigration:async(db,file)=>{
    if(file!=='20270108_phase42_training.sql')return
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[hunter])
    await db.query("insert into auth.users(id,email) values($1,'upgrade@example.test')",[hunter])
    await db.exec(`update profiles set onboarding_completed_at=now() where id=auth.uid();
      update progression_state set level=21,xp=1,unlocked_title_modifiers='["Relentless"]',
        equipped_title_modifier='Relentless' where user_id=auth.uid();
      set role authenticated;`)
    for (const id of ['paid','pending']) await db.query('select begin_training($1)',[workout(id)])
    await db.exec("reset role; update training_plans set registered_at=now()-interval '10 minutes'; set role authenticated")
    original=await finish(db,'paid')
    await db.exec('reset role')
  }})
  try {
    expect(original?.sessionRunId).toBeTruthy()
    await db.exec('set role authenticated')
    const read=async()=>(await db.query('select * from progression_state where user_id=auth.uid()')).rows[0]
    const before=await read()
    expect(before.equipped_title_modifier).toBe('Relentless')
    expect(before.unlocked_title_modifiers.sort()).toEqual(['Focused','Relentless','Resolute'])
    expect(await finish(db,'paid')).toEqual(original)
    expect((await read()).xp).toBe(before.xp)
    const next=await finish(db,'pending')
    expect(next.sqsComponents.restTaken).toBeNull()
    expect(next.awardedXp).toBe(0) // A single main set is activity-only after phase 69.
    expect(next.trainingPaid).toBe(false)
    expect(next.completionRatio).toBe(1)
    expect(await finish(db,'pending')).toEqual(next)
    expect((await read()).xp).toBe(before.xp+next.awardedXp)
  }finally{await db.close()}
},30000)
