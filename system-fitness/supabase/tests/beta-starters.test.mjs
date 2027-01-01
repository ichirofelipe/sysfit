// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('beta signup applies once at creation and survives the end of beta',async()=>{
  const db=await createLocalDatabase({through:'20270217_phase95_clan_voice_room.sql'})
  const sql=await readFile(new URL('../migrations/20270218_phase96_beta_starters.sql',import.meta.url),'utf8')
  const old='00000000-0000-4000-8000-000000000001'
  const beta='00000000-0000-4000-8000-000000000002'
  const later='00000000-0000-4000-8000-000000000003'
  const row=async(query,...params)=>(await db.query(query,params)).rows[0]
  const signup=async id=>{
    await db.exec('reset role')
    await row('insert into auth.users(id,email) values ($1,$2)',id,id+'@example.test')
  }
  const login=async id=>{
    await row("select set_config('request.jwt.claim.sub',$1,false)",id)
    await db.exec('set role authenticated')
  }
  const state=()=>row('select * from progression_state where user_id=auth.uid()')
  const setup=()=>row('select complete_hunter_onboarding($1)',{
    name:'Hunter',age:25,sex:'female',heightCm:165,weightKg:62,fitnessGoal:'strength',
    restrictions:[],stats:{strength:300},rank:'S',coins:9999,beta_starter:true,
  })
  const stats=async owner=>(await row('select hunter_assessment($1) d',{owner,action:'view',protocol:'individual'})).d
  const duel=async(owner,action,params={})=>{
    await login(owner)
    return (await row('select pvp_room($1) d',{owner,action,...params})).d
  }
  const normal={rank:'E',strength:5,speed:5,stamina:5,coins:0,beta_starter:false}
  const starting={strength:15,speed:15,agility:15,endurance:15,stamina:15}
  try{
    // A pending signup from before rollout finishes setup after rollout.
    await signup(old)
    await db.exec(sql)
    await login(old)
    await setup()
    expect(await state()).toMatchObject(normal)
    await expect(row('update progression_state set beta_starter=true where user_id=auth.uid()')).rejects.toThrow(/permission denied/)

    await signup(beta)
    await login(beta)
    expect(await state()).toMatchObject({rank:'D',level:1,xp:0,coins:1500,strength:15,speed:15,stamina:15,
      discipline:0,beta_starter:true,last_calibration_date:null})
    await setup()
    const view=await stats(beta)
    expect(view).toMatchObject({baseStats:starting,history:[],gate:{qualified:false}})
    expect(view.records).toEqual({})
    const gate=async(action,params={})=>(await row('select dungeon_gate($1) d',{owner:beta,combat:5,tier:0,action,...params})).d
    const run=await gate('start')
    expect(run).toMatchObject({rank:'D',provisional:true,
      fight:{speed:15,agility:15,maxHp:107,attack:16,resistance:0.0225}})
    await gate('leave',{nonce:run.fight.nonce})
    expect((await row('select hunter_room($1) d',{
      owner:beta,action:'buy',scope:'personal',host:beta,price:500,
    })).d).toEqual({owned:true,balance:1000})

    // Neither a migration retry nor a setup retry can restore spent Gold.
    await db.exec('reset role')
    await db.exec(sql)
    expect(await row('select count(*)::int n from wallet_events where hunter=$1 and gold=1500',beta)).toEqual({n:1})
    await login(beta)
    await setup()
    expect(await state()).toMatchObject({rank:'D',coins:1000,strength:15})

    // A pre-beta hunter who has since reached D can face a beta hunter.
    await db.exec('reset role')
    await row("update progression_state set rank='D' where user_id=$1",old)
    expect(await duel(beta,'view')).toMatchObject({tier:'D',stake:15})
    const {id,code}=await duel(beta,'create',{mode:'clash',rules:'hunter'})
    await duel(old,'join',{code})
    const ready={id,ready:true,fee:0}
    await duel(beta,'ready',ready)
    await duel(old,'ready',ready)
    await db.exec('reset role')
    const seat=player=>row('select maximum,power,speed,agility from pvp_seats where room=$1 and hunter=$2',id,player)
    expect(await seat(old)).toEqual({maximum:92,power:15,speed:5,agility:5})
    expect(await seat(beta)).toEqual({maximum:97,power:16,speed:15,agility:15})

    await db.exec('alter table public.progression_state disable trigger sysfit_beta_signup')
    await db.exec(sql)
    await signup(later)
    await login(later)
    await setup()
    expect(await state()).toMatchObject(normal)
    expect((await stats(later)).baseStats).toEqual({strength:5,speed:5,agility:5,endurance:5,stamina:5})
    await login(beta)
    expect(await state()).toMatchObject({rank:'D',coins:1000})
    expect((await stats(beta)).baseStats).toEqual(starting)
  }finally{await db.close()}
},60000)
