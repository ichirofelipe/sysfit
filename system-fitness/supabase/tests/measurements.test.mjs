// @vitest-environment node
import {test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('individual official measurements are reversible, scoped, server-scored and time limited',async()=>{
  // Phase 77 used a 24-second squat for Agility. Phase 78 is tested separately.
  const db=await createLocalDatabase({through:'20270130_phase77_free_reps.sql'})
  try{
    const owner='00000000-0000-4000-8000-000000000001'
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner])
    await db.query('insert into auth.users(id,email) values ($1,$2)',[owner,'example@example.org'])
    await db.exec('set role authenticated')
    await row('select complete_hunter_onboarding($1)',[{name:'Example',age:27,heightCm:165,weightKg:62,sex:'other',
      bodyProfile:'balanced',fitnessGoal:'strength',restrictions:[]}])
    const rpc=async(action,p={})=>(await row('select hunter_assessment($1) response',[{owner,action,protocol:'individual',...p}])).response
    const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
    const advance=seconds=>admin("update hunter_assessments set started=now()-interval '"+seconds+" seconds' where finished is null")
    const complete=async(stage,period=2000,variant=0)=>{
      const session=(await rpc('begin',{stage,...(stage===2?{agilityMode:'reps'}:{})})).stage
      const {nonce}=session
      expect(session).not.toHaveProperty('cues')
      const duration=[45,24,60,30,60][stage-1]
      const frames=Array.from({length:duration*8+1},(_,i)=>{
        const ms=i*125
        const down=period>0&&ms%period>=500&&ms%period<1300
        if(stage===1)return [ms,170,down?85:165,170,5+variant]
        if(stage===3)return [ms,170,90,170,4+variant]
        return [ms,down?94:170,171,down?95:170,down?50:85-variant]
      })
      await advance(duration/2+1)
      await rpc('checkpoint',{nonce,frames:frames.slice(0,duration*4+1)})
      await advance(duration+1)
      const edited=structuredClone(frames)
      edited[2][2]-=2
      await expect(rpc('submit',{nonce,frames:edited})).rejects.toThrow(/changed/)
      return rpc('submit',{nonce,frames,score:100})
    }
    expect((await rpc('view')).records).toEqual({})
    expect((await rpc('view')).agilityMode).toBe('reps')
    await expect(rpc('begin',{stage:2})).rejects.toThrow(/Update SYSFIT/)
    await expect(db.exec("select hunter_assessment_70('{}')")).rejects.toThrow(/permission denied/)
    await expect(rpc('begin',{stage:1,protocol:null})).rejects.toThrow(/Update/)
    const start=await rpc('begin',{stage:4})
    await expect(rpc('begin',{stage:2})).rejects.toThrow(/active/)
    await expect(rpc('submit',{nonce:start.stage.nonce,frames:[]})).rejects.toThrow(/evidence/)
    expect((await rpc('retry',{nonce:start.stage.nonce})).history).toHaveLength(0)
    const speed=await complete(4)
    expect(speed.records.speed.best).toBe(15)
    expect(speed.history[0].scores.strength).toBeUndefined()
    expect(speed.gate.qualified).toBe(false)
    await expect(rpc('begin',{stage:4})).rejects.toThrow(/today/)
    await admin(`insert into hunter_assessments(hunter,finished,test_index,cues,results,measured,scores)
      values(auth.uid(),now()-interval '120 days',2,'{2000,10000,18000}','{NULL,99,NULL,NULL,NULL}',
        '{"agility":99}','{"agility":99}')`)
    expect((await rpc('view')).records.agility).toMatchObject({legacy:true,best:99})
    for(const stage of [1,2,3,5])await complete(stage)
    const v=await rpc('view')
    expect(v.records.agility).toMatchObject({legacy:false,best:12,count:1,recent:[{raw:12,rating:86}]})
    expect(v.history[0].scores.agility).toBe(86)
    await expect(rpc('begin',{stage:2,agilityMode:'reps'})).rejects.toThrow(/today/)
    expect(v.gate.qualified).toBe(true)
    expect(v.history[0].scores.strength).toBe(73)
    const status=()=>row('select rank,level from progression_state where user_id=auth.uid()')
    const old=await status()
    await admin("update hunter_assessments set finished=finished-interval '3 days'")
    const low=await complete(1,0,1)
    expect(low.records.strength.best).toBe(22)
    expect(low.records.strength.recent[0].raw).toBe(0)
    expect(low.history[0].scores.strength).toBe(37)
    expect(low.history[0].scores.speed).toBe(v.history[0].scores.speed)
    await admin("update hunter_assessments set finished=finished-interval '1 day'")
    const up=await complete(1,1500,2)
    expect(up.history[0].scores.strength).toBe(50)
    expect(up.records.strength.best).toBe(30)
    expect(await status()).toEqual(old)
    await admin("update hunter_assessments set finished=finished-interval '61 days' where test_index=4")
    const stale=await rpc('view')
    expect(stale.gate.qualified).toBe(false)
    expect(stale.competitive).toBe(false)
    expect(stale.history[0].scores.speed).toBe(v.history[0].scores.speed)
    await expect(db.exec("select rival_hub(jsonb_build_object('action','queue'))")).rejects.toThrow(/Refresh/)
    const restored=await complete(4,2000,2)
    expect(restored.gate.qualified).toBe(true)
    expect(restored.competitive).toBe(true)
    // A previous full battery contributes to all five histories. It should
    // retain an older lifetime best without replacing newer current values.
    await admin(`insert into hunter_assessments(hunter,finished,results,measured,scores)
      values(auth.uid(),now()-interval '100 days','{41,100,45,20,39}',
        '{"strength":100,"agility":100,"endurance":82,"speed":100,"stamina":100}',
        '{"strength":100,"agility":100,"endurance":82,"speed":100,"stamina":100}')`)
    const mixed=await rpc('view')
    expect(mixed.records.strength.best).toBe(41)
    expect(mixed.records.strength.recent[0].rating).toBe(50)
    expect(mixed.records.stamina.best).toBe(39)
    expect(mixed.records.agility.best).toBe(12)
    expect(mixed.competitive).toBe(true)
    // A higher count still sets a raw personal best beyond the rating cap.
    // The new 100 and the previous rep rating of 86 average to 93.
    const quick=await complete(2,1500,2)
    expect(quick.records.agility).toMatchObject({count:2,best:16})
    expect(quick.records.agility.recent[0]).toMatchObject({rating:93,raw:16})
    expect(quick.records.agility.recent[1]).toMatchObject({rating:86,raw:12})
    // A dropout across the live check loses two partial cycles. The old
    // strict Arena scorer must still reject the identical recording.
    await admin("update hunter_assessments set finished=finished-interval '7 days' where test_index=1")
    const recovery=await rpc('begin',{stage:1})
    expect(recovery.pushRecoveryMs).toBe(3000)
    const nonce=recovery.stage.nonce
    const trace=Array.from({length:360},(_,i)=>{
      const ms=i*125
      return [ms,170,ms%2000>=500&&ms%2000<1300?85:165,170,11]
    }).filter(([ms])=>ms<21000||ms>=23000)
    await expect(row('select assessment_push_score($1,true)',[JSON.stringify(trace)])).rejects.toThrow(/permission denied/)
    await db.exec('reset role')
    await expect(row("select arena_score('push',$1)",[JSON.stringify(trace)])).rejects.toThrow(/interrupted/)
    await db.exec('set role authenticated')
    await advance(24)
    const prefix=trace.filter(([ms])=>ms<=23000)
    await expect(rpc('checkpoint',{nonce,frames:prefix.filter(([ms])=>ms<20000||ms>=23000)})).rejects.toThrow(/interrupted/)
    await rpc('checkpoint',{nonce,frames:prefix})
    await advance(46)
    await expect(rpc('submit',{nonce,frames:trace.filter(([ms])=>ms!==125)})).rejects.toThrow(/changed/)
    const tooMany=trace.filter(([ms])=>ms<27000||ms>=29000&&ms<33000||ms>=35000)
    await expect(rpc('submit',{nonce,frames:tooMany})).rejects.toThrow(/Too much tracking/)
    await expect(rpc('submit',{nonce,frames:trace.filter(([ms])=>ms<42000)})).rejects.toThrow(/window/)
    const resumed=await rpc('submit',{nonce,frames:trace.filter(([ms])=>ms<=44000),score:70})
    expect(resumed.records.strength.recent[0].raw).toBe(20)
    expect(resumed.records.strength.best).toBe(41)
    expect(await status()).toEqual(old)
    await admin("update profiles set onboarding_completed_at=now()-interval '90 days'")
    await admin("update hunter_assessments set finished=finished-interval '31 days' where test_index=2")
    expect((await rpc('view')).competitive).toBe(true)
    await admin("update hunter_assessments set finished=finished-interval '30 days' where test_index=2")
    expect((await rpc('view')).competitive).toBe(false)
    await admin("insert into championship_entries(hunter,season,division) values(auth.uid(),'2027-02','Open')")
    await expect(admin("insert into championship_attempts(entry,event,attempt,expires) select id,'speed',1,now()+interval '10 minutes' from championship_entries where hunter=auth.uid()")).rejects.toThrow(/Refresh/)
  }finally{await db.close()}
},60000)
