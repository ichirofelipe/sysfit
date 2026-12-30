// @vitest-environment node
import { PREMIUM_STORE_COSMETICS } from '../../src/lib/premiumCatalog'
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'
import { hunterRanks,iconPath,rankArt,portraits,portraitSets,resolveArt,sets,variants } from '../../src/lib/hunterArt'

test('every portrait and thumbnail ships and auto selection respects a saved variant',async()=>{
  for(const key of Object.keys(portraits)){
    for(const path of [portraits[key],iconPath(key)]){
      const data=await readFile(new URL('../../public'+path,import.meta.url))
      expect(data.toString('ascii',8,12)).toBe('WEBP')
    }
  }
  expect(resolveArt(undefined,'A','female')).toBe('rank-A-female')
  expect(resolveArt('auto-male','Monarch','female')).toBe('rank-Monarch-male')
  expect(resolveArt('rank-C-female','SS','male')).toBe('rank-C-female')
  expect(resolveArt('rank-C-female','E','male')).toBe('rank-E-female')
  expect(resolveArt('ember','B','male')).toBe('ember')
})

test('upgrading keeps favorites, checks every rank, respects privacy and sells each pair once',async()=>{
  const db=await createLocalDatabase({through:'20270114_phase60_61_integrity.sql'})
  const owner='00000000-0000-4000-8000-000000000081'
  const viewer='00000000-0000-4000-8000-000000000082'
  const run=async(sql,args=[])=>(await db.query(sql,args)).rows[0]
  const change=async(sql)=>{
    await db.exec('reset role')
    await db.exec(sql)
    await db.exec('set role authenticated')
  }
  const actor=id=>run("select set_config('request.jwt.claim.sub',$1,false)",[id])
  const card=()=>run('select avatar_url,display_mode,hunter_art from hunter_directory d left join hunter_styles s using(id) where d.id=$1',[owner])
  const art=value=>run('select set_hunter_art($1)',[value])
  const icon=value=>run('select set_hunter_icon($1)',[value])
  const buy=id=>run('select * from purchase_premium_store_item($1)',[id])
  try{
    await db.exec(`
      insert into auth.users(id,email) values ('${owner}','hunter@example.test'),('${viewer}','viewer@example.test');
      update profiles set sex='female',share_game_stats=true,onboarding_completed_at=now();
      update progression_state set rank='D';
      set request.jwt.claim.sub='${owner}';
      select set_hunter_art('silver');
    `)
    for(const file of ['20270115_phase62_portraits.sql','20270116_phase63_cosmetics.sql']){
      await db.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'))
    }
    await db.exec('set role authenticated')
    expect(await run('select hunter_art from training_preferences where user_id=auth.uid()')).toEqual({hunter_art:'silver'})
    expect((await card()).avatar_url).toBe(iconPath('rank-D-female'))
    await actor(viewer)
    expect(await card()).toMatchObject({avatar_url:null,hunter_art:null})
    await actor(owner)
    await run('select set_showcase(true)')
    await art('auto-male')
    for(const [i,rank] of hunterRanks.entries()){
      await change("update progression_state set rank='"+rank+"' where user_id=auth.uid()")
      expect(await card()).toMatchObject({hunter_art:rankArt(rank,'male'),avatar_url:iconPath(rankArt(rank,'female'))})
      for(const variant of variants){
        if(i+1<hunterRanks.length){
          await expect(art(rankArt(hunterRanks[i+1],variant))).rejects.toThrow(/Reach this rank/)
          await expect(icon(rankArt(hunterRanks[i+1],variant))).rejects.toThrow(/Reach this rank/)
        }
      }
    }
    await icon('rank-C-male')
    await art('rank-E-female')
    await actor(viewer)
    expect(await card()).toMatchObject({hunter_art:'rank-E-female',avatar_url:iconPath('rank-C-male')})
    await actor(owner)
    await change("update profiles set avatar_url='https://example.test/pic.webp',display_mode='avatar' where id=auth.uid()")
    await art('auto-female')
    expect((await card()).avatar_url).toBe('https://example.test/pic.webp')
    await icon('badge')
    expect((await card()).display_mode).toBe('rank')
    await expect(icon('rank-Unknown-male')).rejects.toThrow(/Unknown hunter artwork/)
    await expect(buy('portrait-jade')).rejects.toThrow(/Not enough Gold/)
    await change('update progression_state set coins=20000 where user_id=auth.uid()')
    let gold=20000
    for(const id of sets){
      await expect(art(id+'-female')).rejects.toThrow(/Unlock/)
      await expect(icon(id+'-male')).rejects.toThrow(/Unlock/)
      gold-=portraitSets[id].price
      expect((await buy(id)).remaining_coins).toBe(gold)
      expect((await buy(id)).remaining_coins).toBe(gold)
      await art(id+'-female')
      await icon(id+'-male')
      expect(await card()).toMatchObject({hunter_art:id+'-female',avatar_url:iconPath(id+'-male')})
    }
    const outfit=['frame-solar','bg-aurora','sigil-oni','name-frost']
    const equip=()=>run('select save_training_preferences($1::jsonb)',[JSON.stringify({outfit})])
    await expect(equip()).rejects.toThrow(/Cosmetic unavailable/)
    // This upgrade fixture intentionally stops at phase 63. Phase 83 offers
    // are purchased and equipped against the current schema in relics.test.mjs.
    const phase63=PREMIUM_STORE_COSMETICS.filter(item=>!sets.includes(item.id)&&!/(brass|grove|tempest|regent)$/.test(item.id))
    for(const {id,priceCoins} of phase63){
      gold-=priceCoins
      expect((await buy(id)).remaining_coins,id).toBe(gold)
      expect((await buy(id)).remaining_coins,id).toBe(gold)
    }
    await equip()
    expect((await run('select outfit from training_preferences where user_id=auth.uid()')).outfit).toEqual(outfit)
    await change("insert into season_scores values(to_char(timezone('Asia/Manila',now()),'YYYY-MM'),auth.uid(),'Open',1,true)")
    await run(`select save_training_preferences('{"publish":true}')`)
    expect((await run('select arena_board() b')).b[0].sigil).toBe('sigil-oni')
    await run('select set_showcase(false)')
    expect((await run('select arena_board() b')).b[0].sigil).toBeNull()
    await actor(viewer)
    await expect(equip()).rejects.toThrow(/Cosmetic unavailable/)
    await expect(art('portrait-jade-male')).rejects.toThrow(/Unlock/)
    await actor(owner)
    await run('select set_showcase(true)')
    await icon('rank-SSS-male')
    await change("update progression_state set rank='E' where user_id=auth.uid()")
    expect(await card()).toMatchObject({hunter_art:sets.at(-1)+'-female',avatar_url:iconPath('rank-E-male')})
    await change("update progression_state set rank='D' where user_id=auth.uid()")
    expect((await card()).avatar_url).toBe(iconPath('rank-D-male'))
  }finally{await db.close()}
},30000)
