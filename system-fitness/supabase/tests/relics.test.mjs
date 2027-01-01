// @vitest-environment node
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'
import { PREMIUM_STORE_COSMETICS, PREMIUM_STORE_EMOTES } from '../../src/lib/premiumCatalog'

test('relic wallet, slot replacement, combat snapshots and equal matches',async()=>{
  const db=await createLocalDatabase({betaSignups:false})
  const player='00000000-0000-4000-8000-000000000001'
  const other='00000000-0000-4000-8000-000000000002'
  const row=async(sql,...params)=>(await db.query(sql,params)).rows[0]
  const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
  const login=owner=>row("select set_config('request.jwt.claim.sub',$1,false)",owner)
  const forge=async(action,item)=>(await row('select forge_hub($1) data',{owner:player,action,item})).data
  const duel=async(owner,action,params={})=>{
    await login(owner)
    return (await row('select pvp_room($1) data',{owner,action,...params})).data
  }
  const gates=async action=>(await row('select dungeon_gate($1) data',{owner:player,action,combat:5,tier:0})).data
  try{
    await row("insert into auth.users(id,email) values ($1,'a@example.org'),($2,'b@example.org')",player,other)
    await admin('update profiles set onboarding_completed_at=now();update progression_state set coins=50000')
    await login(player)
    await expect(row('select combat_gear($1)',player)).rejects.toThrow(/permission denied/)
    await expect(forge('buy','regent-head')).rejects.toThrow(/rank required/)
    await expect(forge('equip','brass-head')).rejects.toThrow(/Acquire/)
    const gear=(await forge('view')).items.filter(i=>i.bonus)
    expect(gear).toHaveLength(20)
    expect(new Set(gear.map(i=>i.art)).size).toBe(20)
    await forge('buy','brass-head')
    expect((await forge('buy','brass-head')).gold).toBe(49880)
    await forge('equip','brass-head')
    expect((await gates('view')).agility).toBe(6)
    await admin("update progression_state set rank='S'")
    await expect(forge('buy','regent-head')).rejects.toThrow(/Insufficient/)
    await admin('update progression_state set hunter_tokens=80')
    for(const item of gear.filter(i=>i.rarity==='Legendary')){
      await forge('buy',item.item)
      await forge('equip',item.item)
    }
    const kit=await forge('view')
    expect(kit.items.filter(i=>i.worn)).toHaveLength(5)
    expect(kit.tokens).toBe(0)
    const bonus={agility:4,speed:4,hp:4,guard:4,attack:4}
    expect((await gates('start')).fight).toMatchObject({gear:bonus,maxHp:106,attack:19,speed:9,agility:9,resistance:0.0475})
    for(const rules of ['equal','hunter']){
      const {id,code}=await duel(player,'create',{mode:'clash',rules})
      await duel(other,'join',{code})
      const ready={id,ready:true,fee:0}
      await duel(other,'ready',ready)
      const game=await duel(player,'ready',ready)
      expect(game.gear).toEqual(rules==='equal'?null:bonus)
      expect(game.players.map(p=>p.max)).toEqual(rules==='equal'?[115,115]:[96,92])
      if(rules==='hunter'){
        await forge('remove','regent-head')
        expect((await duel(player,'view')).gear).toEqual(bonus)
        expect(await gates('view')).toMatchObject({agility:5,fight:{gear:bonus,agility:9}})
      }
      await admin("update pvp_rooms set starts=clock_timestamp()-interval '25 seconds'")
      await duel(other,'leave',{id})
      await duel(player,'leave',{id})
    }
    let balance=kit.gold
    const listings=[...PREMIUM_STORE_COSMETICS,...PREMIUM_STORE_EMOTES].filter(i=>/-(brass|grove|tempest|regent)$/.test(i.id))
    expect(listings).toHaveLength(16)
    const equip=()=>row('select save_training_preferences($1::jsonb)',JSON.stringify({outfit:['name-tempest','sigil-regent','bg-grove']}))
    await expect(equip()).rejects.toThrow(/Cosmetic unavailable/)
    for(const item of listings){
      balance-=item.priceCoins
      for(let n=0;n<2;n++){
        expect(await row('select * from purchase_premium_store_item($1)',item.id)).toEqual({purchased_item_id:item.id,remaining_coins:balance})
      }
    }
    await equip()
    expect((await row('select outfit from training_preferences where user_id=$1',player)).outfit).toEqual(['name-tempest','sigil-regent','bg-grove'])
    expect(await row('select strength,speed,stamina from progression_state where user_id=$1',player)).toEqual({strength:5,speed:5,stamina:5})
  }finally{await db.close()}
},30000)
