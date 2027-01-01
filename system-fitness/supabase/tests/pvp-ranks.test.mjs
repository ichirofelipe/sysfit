// @vitest-environment node
import { test, expect } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'

test('PvP rank, stakes, AI eligibility and settlement come from the server',async()=>{
  const db=await createLocalDatabase({betaSignups:false})
  const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0')
  const row=async(sql,args=[])=>(await db.query(sql,args)).rows[0]
  const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
  const send=async(i,action='view',params={})=>{
    const owner=uid(i)
    await row("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    return (await row('select pvp_room($1) result',[{owner,action,...params}])).result
  }
  const queue=(i,mode='clash',rules='hunter')=>send(i,'find',{mode,rules,paid:true,tier:'E',fee:1})
  const ai=id=>send(1,'ai',{id,fee:0})
  const wait=()=>admin("update pvp_seats set joined_at=now()-interval '21 seconds' where not dismissed")
  const advance=()=>admin("update pvp_rooms set starts=clock_timestamp()-interval '9 minutes' where status='playing'")
  try{
    for(let i=1;i<=4;i++)await row('insert into auth.users(id,email) values($1,$2)',[uid(i),'fixture'+i+'@example.test'])
    await admin("update profiles set onboarding_completed_at=now(); update progression_state set coins=500")
    for(const [rank,stake] of Object.entries({E:10,D:15,C:20,B:30,A:40,S:60,SS:80,SSS:100,Monarch:150})){
      await admin("update progression_state set rank='"+rank+"' where user_id='"+uid(1)+"'")
      expect(await send(1)).toMatchObject({tier:rank,stake})
    }
    await admin("update progression_state set rank='D';update progression_state set rank='C' where user_id='"+uid(3)+"'")
    await admin("insert into hunter_assessments(hunter,finished,scores) values ('"+uid(1)+"',now(),"+
      "'{\"strength\":40,\"stamina\":60,\"endurance\":82,\"speed\":72,\"agility\":25}')")
    expect(await send(1)).toMatchObject({tier:'C',stake:20,balance:500})
    const sevenDay=async i=>{
      await row("select set_config('request.jwt.claim.sub',$1,false)",[uid(i)])
      return (await row("select rival_hub('{\"action\":\"queue\"}') result")).result
    }
    expect((await sevenDay(1)).expires).toBeTruthy()
    expect((await sevenDay(2)).expires).toBeTruthy()
    expect(await sevenDay(3)).toMatchObject({tier:'C',ranked:true,expires:null})
    const invite=await send(1,'create',{mode:'clash',rules:'equal'})
    await expect(send(2,'join',{code:invite.code})).rejects.toThrow(/same PvP rank/)
    await wait()
    await expect(ai(invite.id)).rejects.toThrow(/waiting/)
    await send(1,'leave',{id:invite.id})
    const {id}=await queue(1)
    expect((await queue(2)).id).not.toBe(id)
    expect(await queue(3)).toMatchObject({id,fee:20,tier:'C',aiAt:null})
    await wait()
    await expect(ai(id)).rejects.toThrow(/waiting/)
    const ready={id,fee:20,ready:true}
    await send(1,'ready',ready)
    await admin("update progression_state set rank='B' where user_id='"+uid(3)+"'")
    await expect(send(3,'ready',ready)).rejects.toThrow(/rank changed/)
    expect((await send(1)).balance).toBe(500)
    await admin("update progression_state set rank='C' where user_id='"+uid(3)+"'")
    expect(await send(3,'ready',ready)).toMatchObject({status:'playing',balance:480})
    await admin("update pvp_seats set played=true,withdrawn=(seat=2),attack=1 where room='"+id+"'")
    await advance()
    expect(await send(1)).toMatchObject({champion:1,balance:520,credit:40})
    expect((await send(3)).balance).toBe(480)
    expect((await send(1)).balance).toBe(520)
    await send(1,'leave',{id})
    for(const [mode,rules,count] of [['clash','hunter',1],['royale','equal',7],['fitness','squat',1]]){
      const queued=await queue(1,mode,rules)
      expect(queued.aiAt).toBeTruthy()
      await expect(ai(queued.id)).rejects.toThrow(/waiting/)
      await wait()
      const match=await ai(queued.id)
      expect(match).toMatchObject({tier:'C',status:'playing',fee:0,balance:520})
      expect(match.players.filter(p=>p.bot)).toHaveLength(count)
      expect(match.players[1].name).toMatch(/^AI/)
      if(rules==='equal')expect(match.players.every(p=>p.max===115)).toBe(true)
      if(rules==='hunter'){
        expect(match.players[1].max).toBeGreaterThanOrEqual(107)
        expect(match.players[1].max).toBeLessThanOrEqual(122)
      }
      if(mode==='fitness'){
        expect(match.players[1].reps).toBeNull()
        const started=await send(1,'begin',{id:match.id})
        expect(started.nonce).toBeTruthy()
      }
      await advance()
      if(mode==='fitness')await admin("update pvp_rooms set expires=clock_timestamp()-interval '1 second' where status='playing'")
      const done=await send(1)
      expect(done).toMatchObject({status:'finished',fee:0,balance:520,credit:0})
      if(mode==='clash'||mode==='fitness')expect(done.champion).toBe(2)
      if(mode==='fitness')expect(done.players[1].reps).toBeGreaterThanOrEqual(15)
      await send(1,'leave',{id:match.id})
    }
    await admin("update progression_state set rank='B' where user_id='"+uid(1)+"'")
    const high=await queue(1)
    await wait()
    expect(high.aiAt).toBeNull()
    await expect(ai(high.id)).rejects.toThrow(/waiting/)
    await db.exec('reset role')
    expect(await row("select count(*)::int n from wallet_events where reason like 'PvP%'")).toEqual({n:3})
    await row("select set_config('request.jwt.claim.sub',$1,false)",[uid(2)])
    expect((await row("select arena_journal()->'goldLeft' as rewards")).rewards).toEqual({gates:30,recall:30})
    await row("insert into recall_state(hunter,played_on,earned) values (auth.uid(),timezone('Asia/Manila',now())::date,30)")
    await row("insert into dungeon_state(hunter,stamp,spent) values (auth.uid(),timezone('Asia/Manila',now())::date,1)")
    expect((await row("select arena_journal()->'goldLeft' as rewards")).rewards).toEqual({gates:0,recall:0})
  }finally{await db.close()}
},45000)
