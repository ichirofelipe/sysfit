// @vitest-environment node
import {expect,test} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'
import {gatePerks,skillStats} from '../../src/lib/mechanicalSkills'

test('skill previews match gate scouting and fights keep their original skill snapshot',async()=>{
  const db=await createLocalDatabase({betaSignups:false})
  const owner='00000000-0000-4000-8000-000000000001'
  const row=async(sql,...params)=>(await db.query(sql,params)).rows[0]
  const equip=(skill,enabled=true)=>row('select set_skill_equipped($1,$2)',skill,enabled)
  const gate=async(action,body={})=>(await row('select dungeon_gate($1) data',{owner,action,combat:5,tier:0,...body})).data
  try{
    await row("insert into auth.users(id,email) values ($1,'a@example.org')",owner)
    await row("select set_config('request.jwt.claim.sub',$1,false)",owner)
    await db.exec("update profiles set onboarding_completed_at=now(); update progression_state set rank='S',level=30")
    for(const id of Object.keys(gatePerks)){
      await row('insert into skill_equips(user_id,skill_id) values ($1,$2)',owner,id)
      expect((await row('select dungeon_skills($1) skills',owner)).skills).toEqual(skillStats([id]))
      await db.exec('delete from skill_equips')
    }
    await db.exec('set role authenticated')
    await expect(row('select dungeon_skills($1)',owner)).rejects.toThrow(/permission denied/)
    await expect(equip('wanderer')).rejects.toThrow(/locked/)
    const plain=await gate('start',{skills:{attack:999}})
    expect(plain.fight.skills).toEqual(skillStats([]))
    await gate('leave',{nonce:plain.fight.nonce})
    const skills=['iron-body','steel-body','quick-step','endurance-core','velocity-boost']
    for(const id of skills)await equip(id)
    const scout=await gate('view')
    expect(scout.skills).toEqual(skillStats(skills))
    expect(scout.speed).toBe(plain.speed+4)
    expect(scout.agility).toBe(plain.agility+8)
    const {fight}=await gate('start')
    expect(fight.attack).toBe(plain.fight.attack+2)
    expect(fight.hp).toBe(plain.fight.hp+15)
    expect(fight.maxHp).toBe(fight.hp)
    expect(fight.resistance).toBeCloseTo(plain.fight.resistance+.05)
    for(const id of skills)await equip(id,false)
    const resumed=await gate('view')
    expect(resumed.skills).toEqual(skillStats([]))
    expect(resumed.fight.skills).toEqual(scout.skills)
    expect(resumed.fight.attack).toBe(fight.attack)
    expect((await row("select speed from progression_state where user_id=auth.uid()")).speed).toBe(5)
  }finally{await db.close()}
},60000)
