// @vitest-environment node
import { test, expect } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('Tokens require a qualifying clear or real public win and pay once per source per week',async()=>{
  const db=await createLocalDatabase()
  const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0')
  const row=async(sql,args=[])=>(await db.query(sql,args)).rows[0]
  const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
  const as=i=>row("select set_config('request.jwt.claim.sub',$1,false)",[uid(i)])
  const receipts=async()=>(await row('select weekly_tokens() as r')).r
  const owner=uid(1)
  const gate=async(action,params={})=>(await row('select dungeon_gate($1) as r',[{owner,action,combat:5,...params}])).r
  const clear=async tier=>{
    const {fight}=await gate('start',{tier})
    await admin(`update dungeon_state set started=clock_timestamp()-interval '500 milliseconds',
      fight=fight||'{"wave":2,"span":1000,"path":[[0,0],[100,100]],"target":50,"boss":1,"shade":0}'
      where hunter=auth.uid()`)
    const {fight:result}=await gate('move',{nonce:fight.nonce,move:'attack'})
    expect(result.status).toBe('won')
    return result
  }
  const send=async(i,action,params={})=>{
    await as(i)
    return (await row('select pvp_room($1) r',[{owner:uid(i),action,...params}])).r
  }
  const win=async(privateGame=false,paid=false)=>{
    const game={mode:'clash',rules:'equal',paid}
    const {id,code,fee}=await send(1,privateGame?'create':'find',game)
    expect((await send(2,privateGame?'join':'find',privateGame?{code}:game)).id).toBe(id)
    for(const i of [1,2]) await send(i,'ready',{id,fee,ready:true})
    await admin(`update pvp_seats set hp=case when seat=2 then 1 else hp end,played=true,
      attack=case when seat=1 then 1 else 0 end where room='${id}';
      update pvp_rooms set starts=clock_timestamp()-interval '11 seconds' where id='${id}'`)
    expect(await send(1,'view',{id})).toMatchObject({champion:1,status:'finished'})
    for(const i of [2,1])await send(i,'leave',{id})
    return id
  }
  try {
    for(const i of [1,2])await row('insert into auth.users(id,email) values($1,$2)',[uid(i),'test'+i+'@example.test'])
    await admin("update profiles set onboarding_completed_at=now(); update progression_state set rank='D',coins=500")
    await as(1)
    await expect(db.exec('select * from hunter_token_awards')).rejects.toThrow(/permission/)
    expect((await clear(0)).loot).toBe(30)
    expect((await clear(1)).loot).toBe(0)
    expect(await receipts()).toEqual({})
    await admin('update dungeon_state set spent=0')
    const dungeon=(await clear(1)).nonce
    expect(await receipts()).toEqual({dungeon})
    await admin('update dungeon_state set spent=0')
    await clear(2)
    expect(await receipts()).toEqual({dungeon})
    // Even an A-tier queue requires the winner to have passed the A exam.
    await admin(`update progression_state set rank='A' where user_id='${uid(2)}';
      insert into hunter_assessments(hunter,finished,scores) values(auth.uid(),now(),
        '{"strength":110,"agility":110,"stamina":110,"speed":110,"endurance":110}')`)
    await win()
    expect(await receipts()).toEqual({dungeon})
    await admin("update progression_state set rank='A'")
    await win(true)
    expect(await receipts()).toEqual({dungeon})
    const pvp=await win(false,true)
    expect(await receipts()).toEqual({dungeon,pvp})
    await win()
    expect(await receipts()).toEqual({dungeon,pvp})
    await as(2)
    expect(await receipts()).toEqual({})
    await admin('update hunter_token_awards set week_of=week_of-7')
    const next=await win()
    expect(await receipts()).toEqual({pvp:next})
    await db.exec('reset role')
    expect(await row('select hunter_tokens from progression_state where user_id=auth.uid()')).toEqual({hunter_tokens:3})
    expect(await row('select sum(tokens)::int n from wallet_events where hunter=auth.uid()')).toEqual({n:3})
  }finally{await db.close()}
},45000)
