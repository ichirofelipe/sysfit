// @vitest-environment node
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('multiplayer rooms, wallet settlement, combat, brackets and camera evidence',async()=>{
  const db=await createLocalDatabase({betaSignups:false})
  const user=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0')
  const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
  const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
  let id
  const send=async(i,action='view',p={})=>{
    const owner=user(i)
    await row("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    return (await row('select pvp_room($1) data',[{owner,action,id,...p}])).data
  }
  const ready=i=>send(i,'ready',{ready:true,fee:10})
  const queue=async(n,mode='clash',rules='equal')=>{
    for(let i=1;i<=n;i++){
      const r=await send(i,'find',{mode,rules,paid:true})
      if(i===1)id=r.id
      expect(r.id).toBe(id)
    }
    for(let i=1;i<n;i++)await ready(i)
    return ready(n)
  }
  const leave=async n=>{for(let i=1;i<=n;i++)await send(i,'leave')}
  const age=seconds=>admin("update pvp_rooms set starts=clock_timestamp()-interval '"+seconds+" seconds' where status='playing'")
  try{
    for(let i=1;i<=8;i++){
      await row('insert into auth.users(id,email) values ($1,$2)',[user(i),'player'+i+'@example.org'])
    }
    await admin("update profiles set onboarding_completed_at=now();update progression_state set coins=100")
    await expect(db.query('select * from pvp_seats')).rejects.toThrow(/permission denied/)
    await expect(send(1,'view',{owner:user(2)})).rejects.toThrow(/Sign in/)
    await expect(send(1,'create',{mode:'clash',rules:'hunter',paid:true})).rejects.toThrow(/free/)
    const invite=await send(1,'create',{mode:'clash',rules:'hunter'})
    id=invite.id
    await admin("insert into hunter_blocks values('"+user(1)+"','"+user(2)+"')")
    await expect(send(2,'join',{code:invite.code})).rejects.toThrow(/unavailable/)
    await admin('delete from hunter_blocks')
    await send(2,'join',{code:invite.code})
    await expect(send(3,'join',{code:invite.code})).rejects.toThrow(/full/)
    await send(1,'ready',{fee:0,ready:true})
    const free=await send(2,'ready',{fee:0,ready:true})
    expect(free).toMatchObject({status:'playing',balance:100,fee:0,meter:{span:1350}})
    await age(23)
    expect(await send(1)).toMatchObject({status:'finished',champion:null,balance:100})
    await leave(2)
    const opts={mode:'clash',rules:'equal',paid:true}
    id=(await send(1,'find',opts)).id
    await send(2,'find',opts)
    await expect(send(1,'ready',{ready:true,fee:0})).rejects.toThrow(/fee/)
    await ready(1)
    await admin("update progression_state set coins=0 where user_id='"+user(2)+"'")
    await expect(ready(2)).rejects.toThrow(/insufficient/)
    expect((await send(1)).balance).toBe(100)
    await admin('update progression_state set coins=100')
    expect(await ready(2)).toMatchObject({balance:90,status:'playing'})
    expect((await ready(2)).balance).toBe(90)
    await admin("update pvp_rooms set target=50,guard=50 where status='playing'")
    const turn={turn:1,stage:1}
    await age(.675)
    await send(1,'attack',turn)
    await expect(send(1,'attack',turn)).rejects.toThrow(/closed/)
    await age(5.675)
    await send(2,'defend',turn)
    await age(10.1)
    expect((await send(2)).feedback).toMatchObject({attack:null,taken:0,defense:1})
    expect((await send(2)).players[1].counter).toBe(true)
    await expect(send(1,'attack',turn)).rejects.toThrow(/ended/)
    await expect(send(1,'leave')).rejects.toThrow(/forfeit/)
    await send(1,'leave',{forfeit:true})
    await age(10.2)
    expect(await send(2)).toMatchObject({status:'finished',champion:2,balance:110,credit:20})
    expect((await send(2)).balance).toBe(110)
    await leave(2)
    await queue(2)
    await age(23)
    expect(await send(2)).toMatchObject({status:'finished',champion:null,balance:110,credit:10})
    await leave(2)

    await queue(8,'royale')
    for(let stage=1;stage<=3;stage++){
      await admin("update pvp_rooms set turn=10 where status='playing';update pvp_seats set played=true,attack=1,precision_sum=100-seat where out_at is null and room in(select id from pvp_rooms where status='playing')")
      await age(10.1)
      const view=await send(1)
      expect(view.results).toHaveLength([4,6,7][stage-1])
      if(stage<3)expect(view).toMatchObject({stage:stage+1,rival:1+(1<<stage),turn:1})
      else expect(view).toMatchObject({status:'finished',champion:1,credit:80,balance:160})
    }
    await leave(8)
    await queue(2,'fitness','squat')
    for(let i=1;i<=2;i++){
      const {nonce}=await send(i,'begin')
      await expect(send(i,'begin')).rejects.toThrow(/one attempt/)
      const frames=Array.from({length:600},(_,j)=>j<200/i && j%20>=5 && j%20<11?[100*j,95,0,100,55]:[100*j,170,0,170,85])
      await expect(send(i,'submit',{nonce,frames,score:100})).rejects.toThrow(/tracking/)
      const clock=secs=>admin("update pvp_seats set started=clock_timestamp()-interval '"+secs+" seconds' where hunter=auth.uid() and nonce is not null")
      await clock(31)
      await send(i,'checkpoint',{nonce,frames:frames.slice(0,301)})
      await clock(61)
      const edited=structuredClone(frames)
      edited[5][1]=97
      await expect(send(i,'submit',{nonce,frames:edited})).rejects.toThrow(/changed/)
      const result=await send(i,'submit',{nonce,frames,score:100})
      if(i===1)expect((await send(2)).players[0].reps).toBeNull()
      else expect(result.players.map(p=>p.reps)).toEqual([10,5])
    }
    expect(await send(1)).toMatchObject({champion:1,credit:20,status:'finished'})
    await leave(2)
    await queue(2)
    await admin("update pvp_rooms set starts=now()-interval '9 minutes',expires=now()-interval '1 minute' where status='playing'")
    await send(3)
    expect(await send(1)).toMatchObject({status:'finished',credit:10,balance:170})
    await db.exec('reset role')
    expect((await row("select count(*)::int n from wallet_events where reason='PvP entry'")).n).toBe(16)
    expect((await row("select count(*)::int n from wallet_events where reason='PvP entry refund'")).n).toBe(4)
    expect((await row("select count(*)::int n from wallet_events where reason='PvP victory'")).n).toBe(3)
    expect(Number((await row('select sum(coins) total from progression_state')).total)).toBe(800)
  }finally{await db.close()}
},60000)
