// @vitest-environment node
import {expect,test} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('starter ratings unlock immediate play without creating assessment credit',async()=>{
  const old='00000000-0000-4000-8000-000000000001'
  const owner='00000000-0000-4000-8000-000000000002'
  const profile={name:'Starter',age:27,heightCm:165,weightKg:62,sex:'other',fitnessGoal:'strength',
    restrictions:[],stats:{strength:99,agility:99,speed:99,stamina:99,endurance:99}}
  const db=await createLocalDatabase({betaSignups:false,beforeMigration:async(db,file)=>{
    if(!file.includes('phase81_'))return
    await db.query('insert into auth.users(id,email) values ($1,$2)',[old,'older@example.org'])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[old])
    await db.query('select complete_hunter_onboarding($1)',[profile])
    await db.exec(`insert into hunter_assessments(hunter,finished,test_index,results,measured,scores)
      values(auth.uid(),now()-interval '2 days',4,'{NULL,NULL,NULL,0,NULL}',
        '{"speed":0}','{"speed":0}');
      update progression_state set last_calibration_date=now() where user_id=auth.uid()`)
  }})
  try{
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    const state=()=>row('select * from progression_state where user_id=auth.uid()')
    const assess=async(action,params={})=>(await row('select hunter_assessment($1) d',[{owner,action,protocol:'individual',...params}])).d
    const gate=async(action,params={})=>(await row('select dungeon_gate($1) d',[{owner,combat:5,action,...params}])).d
    expect(await state()).toMatchObject({strength:5,speed:0,stamina:5})
    await row('insert into auth.users(id,email) values ($1,$2)',[owner,'starter@example.org'])
    await row("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    await db.exec('set role authenticated')
    expect(await state()).toMatchObject({strength:5,speed:5,stamina:5})
    await row('select complete_hunter_onboarding($1)',[profile])
    expect(await state()).toMatchObject({rank:'E',strength:5,speed:5,stamina:5,discipline:0,
      pending_calibration:false,last_calibration_date:null})
    const view=await assess('view')
    expect(view).toMatchObject({boxingMotion:true,history:[],gate:{qualified:false},competitive:true})
    expect(view.baseStats).toEqual({strength:5,speed:5,agility:5,endurance:5,stamina:5})
    expect(view.records).toEqual({})
    await expect(row("select start_arena('rank')")).rejects.toThrow(/Hunter Assessment/)
    const run=(await row("select start_arena('daily') d")).d
    expect(run).toBeTruthy()
    const fight=await gate('start',{tier:0})
    expect(fight).toMatchObject({rank:'E',provisional:true,speed:5,agility:5,
      fight:{speed:5,agility:5,maxHp:102,attack:15,resistance:0.0075}})
    await gate('leave',{nonce:fight.fight.nonce})

    // A first official Speed result replaces only Speed, even with zero reps.
    const {stage}=await assess('begin',{stage:4,speedSeconds:45,speedMethod:'squat'})
    const trace=Array.from({length:450},(_,i)=>[100*i,170,0,170,85])
    const advance=seconds=>db.exec("reset role; update hunter_assessments set started=now()-interval '"
      +seconds+" seconds' where finished is null; set role authenticated")
    await advance(23)
    await assess('checkpoint',{nonce:stage.nonce,frames:trace.slice(0,226)})
    await advance(46)
    const result=await assess('submit',{nonce:stage.nonce,frames:trace})
    expect(Object.keys(result.records)).toEqual(['speed'])
    expect(result.records.speed.recent[0].rating).toBe(0)
    expect(result.gate.qualified).toBe(false)
    await row('select complete_hunter_onboarding($1)',[profile])
    expect(await state()).toMatchObject({speed:0,strength:5,stamina:5})
    expect(await gate('start',{tier:0})).toMatchObject({provisional:true,fight:{speed:0,agility:5}})
  }finally{await db.close()}
},60000)
