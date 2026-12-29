// @vitest-environment node
import {readFile} from 'node:fs/promises'
import {test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('phase 80 keeps an active 30s run, separates records and averages only comparable attempts',async()=>{
  const db=await createLocalDatabase({through:'20270201_phase79_boxing_motion.sql'})
  try{
    const owner='00000000-0000-4000-8000-000000000001'
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    await db.query('insert into auth.users(id,email) values ($1,$2)',[owner,'example@example.org'])
    await db.exec('set role authenticated')
    await row('select complete_hunter_onboarding($1)',[{name:'Example',age:27,heightCm:165,weightKg:62,sex:'other',
      bodyProfile:'balanced',fitnessGoal:'strength',restrictions:[]}])
    const rpc=async(action,p={})=>(await row('select hunter_assessment($1) response',[{owner,action,protocol:'individual',...p}])).response
    const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
    const advance=seconds=>admin("update hunter_assessments set started=now()-interval '"+(seconds+1)+" seconds' where finished is null")
    const tomorrow=()=>admin("update hunter_assessments set finished=finished-interval '1 day' where finished is not null")
    const run=async(nonce,duration,reps,period)=>{
      const frames=Array.from({length:duration*8},(_,i)=>{
        const down=i<reps*period && i%period>=3 && i%period<7
        return [125*i,down?95:170,0,down?100:170,down?55:85]
      })
      await advance(duration/2)
      await rpc('checkpoint',{nonce,frames:frames.slice(0,4*duration+1)})
      await advance(duration)
      return rpc('submit',{nonce,frames,score:100})
    }
    const previous=await rpc('begin',{stage:4})
    await db.exec('reset role')
    await db.exec(await readFile(new URL('../migrations/20270202_phase80_rating_balance.sql',import.meta.url),'utf8'))
    await db.exec('set role authenticated')
    const old=await run(previous.stage.nonce,30,13,16)
    expect(old.records.speed.recent[0]).toMatchObject({rating:72,rules:1,raw:13})
    await expect(rpc('begin',{stage:4,speedSeconds:45})).rejects.toThrow(/today/)
    await tomorrow()
    const start=async()=>(await rpc('begin',{stage:4,speedSeconds:45})).stage.nonce
    const first=await run(await start(),45,20,16)
    expect(first.records.speed).toMatchObject({previousBest:13,best:20,count:2})
    expect(first.records.speed.recent[0]).toMatchObject({rating:57,rules:2,raw:20})
    await tomorrow()
    const next=await run(await start(),45,35,10)
    expect(next.records.speed.best).toBe(35)
    expect(next.history[0].measured.speed).toBe(100)
    expect(next.history[0].scores.speed).toBe(79)
    expect((await row('select speed from progression_state where user_id=auth.uid()')).speed).toBe(79)
  }finally{await db.close()}
},60000)
