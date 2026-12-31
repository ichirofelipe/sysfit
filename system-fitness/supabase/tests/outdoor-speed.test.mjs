// @vitest-environment node
import {test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('official Speed shares one slot, validates live GPS evidence and keeps squat ratings capped and separate',async()=>{
  const db=await createLocalDatabase()
  try {
    const owner='00000000-0000-4000-8000-000000000001'
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    await db.query('insert into auth.users(id,email) values ($1,$2)',[owner,'runner@example.org'])
    await db.exec('set role authenticated')
    await row('select complete_hunter_onboarding($1)',[{name:'Runner',age:27,heightCm:165,weightKg:62,sex:'other',
      bodyProfile:'balanced',fitnessGoal:'strength',restrictions:[]}])
    const rpc=async(action,p={})=>(await row('select hunter_assessment($1) response',[{owner,action,protocol:'individual',...p}])).response
    const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
    const advance=seconds=>admin("update hunter_assessments set started=now()-interval '"+seconds+" seconds' where finished is null")
    const tomorrow=()=>admin("update hunter_assessments set finished=finished-interval '1 day' where finished is not null")
    const begin=async(speedMethod='run')=>(await rpc('begin',{stage:4,speedMethod,speedSeconds:speedMethod==='run'?60:45})).stage.nonce
    const samples=meters=>Array.from({length:61},(_,i)=>[i*1000,Math.round(meters*i*100/60),40])
    const trace=samples(210)
    expect((await rpc('view')).speedRun).toEqual({seconds:60,meters:300,squatCap:20})
    await expect(rpc('begin',{stage:4,speedSeconds:45})).rejects.toThrow(/Update SYSFIT/)
    await expect(rpc('begin',{stage:4,speedSeconds:45,speedMethod:'run'})).rejects.toThrow(/Update SYSFIT/)
    await expect(db.exec("select speed_run_metres('[]',true)")).rejects.toThrow(/permission denied/)
    const stopped=await begin()
    await expect(begin('squat')).rejects.toThrow(/active/)
    expect((await rpc('retry',{nonce:stopped})).records).toEqual({})
    const nonce=await begin()
    const half=trace.slice(0,31)
    await expect(rpc('checkpoint',{nonce,frames:half})).rejects.toThrow(/live GPS/)
    await advance(31)
    for (const bad of [[1000,7000,40],[1000,350,150],[0,350,40],[1000,-1,40],[1000,350,null],[1000,350,40,0]]) {
      const frames=half.slice()
      frames[1]=bad
      await expect(rpc('checkpoint',{nonce,frames})).rejects.toThrow(/GPS/)
    }
    await expect(rpc('checkpoint',{nonce,frames:half.slice(0,25)})).rejects.toThrow(/GPS/)
    await rpc('checkpoint',{nonce,frames:half})
    await expect(rpc('submit',{nonce,frames:trace})).rejects.toThrow(/Incomplete outdoor/)
    await advance(61)
    await expect(rpc('submit',{nonce,frames:samples(300)})).rejects.toThrow(/changed/)
    await expect(rpc('submit',{nonce,frames:trace.slice(0,56)})).rejects.toThrow(/GPS/)
    const first=await rpc('submit',{nonce,frames:trace,score:100,speedMethod:'squat'})
    expect(first.records.speed).toMatchObject({best:210,runBest:210,recent:[{raw:210,rating:210,rules:4,cap:300}]})
    expect((await row('select speed from progression_state where user_id=auth.uid()')).speed).toBe(210)
    await expect(begin('squat')).rejects.toThrow(/today/)
    await tomorrow()
    const squat=await begin('squat')
    const camera=Array.from({length:360},(_,i)=>i%10>=3 && i%10<7?[125*i,95,0,100,55]:[125*i,170,0,170,85])
    await advance(23)
    await rpc('checkpoint',{nonce:squat,frames:camera.slice(0,181)})
    await advance(46)
    const limited=await rpc('submit',{nonce:squat,frames:camera,score:100,speedMethod:'run'})
    expect(limited.records.speed).toMatchObject({best:36,runBest:210,squatBest:36})
    expect(limited.records.speed.recent[0]).toMatchObject({rating:20,rules:3})
    expect(limited.history[0].measured.speed).toBe(20)
    expect((await row('select speed from progression_state where user_id=auth.uid()')).speed).toBe(20)
    await expect(begin()).rejects.toThrow(/today/)
    await tomorrow()
    const run=async frames=>{
      const nonce=await begin()
      await advance(31)
      await rpc('checkpoint',{nonce,frames:frames.slice(0,31)})
      await advance(61)
      return rpc('submit',{nonce,frames})
    }
    const next=await run(samples(320))
    expect(next.history[0].measured.speed).toBe(300)
    expect(next.history[0].scores.speed).toBe(255)
    expect(next.records.speed).toMatchObject({count:3,best:320,squatBest:36,runBest:320})
    await tomorrow()
    await expect(run(trace)).rejects.toThrow(/Duplicate GPS/)
    await advance(81)
    expect((await rpc('view')).stage).toBeNull()
  }finally{await db.close()}
},60000)
