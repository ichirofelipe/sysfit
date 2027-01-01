// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'
import { trophies } from '../../src/lib/trophies'

test('permanent achievements pay exactly once and leave the season and weekly Token ledgers alone',async()=>{
  const db=await createLocalDatabase({through:'20270218_phase96_beta_starters.sql'})
  const upgrade=await readFile(new URL('../migrations/20270219_phase97_achievement_rewards.sql',import.meta.url),'utf8')
  const old='00000000-0000-4000-8000-000000000001'
  const me='00000000-0000-4000-8000-000000000002'
  const row=async(sql,...args)=>(await db.query(sql,args)).rows[0]
  const login=async id=>{
    await row("select set_config('request.jwt.claim.sub',$1,false)",id)
    await db.exec('set role authenticated')
  }
  const path=async(id=null)=>(await row('select hunter_path($1) p',id)).p
  try{
    await db.exec('alter table progression_state disable trigger sysfit_beta_signup')
    await row("insert into auth.users(id,email) values($1,'old@example.test')",old)
    await db.exec('alter table progression_state enable trigger sysfit_beta_signup')
    await row("insert into auth.users(id,email) values($1,'me@example.test')",me)
    await db.exec('update profiles set onboarding_completed_at=now()')
    await login(old)
    await path('awaken')
    await db.exec('reset role')
    await db.exec(upgrade)
    await login(old)
    const prior=await path('awaken')
    expect(prior).toMatchObject({balance:{gold:0},received:{count:0}})
    expect(prior.tasks.filter(t=>t.id.startsWith('trophy-')).map(t=>t.id.slice(7)).sort())
      .toEqual(trophies.map(t=>t.id).sort())
    await login(me)
    const initial=await path()
    expect(initial.tasks.filter(t=>t.id.startsWith('trophy-')).map(t=>t.id.slice(7)).sort())
      .toEqual(trophies.map(t=>t.id).filter(id=>id!=='rank-D').sort())
    expect(initial.tasks.filter(t=>t.tokens>0)).toHaveLength(8)
    expect(await path('awaken')).toMatchObject({balance:{gold:1525},received:{gold:25,tokens:0,count:1}})
    expect(await path('awaken')).toMatchObject({balance:{gold:1525},received:{count:0}})
    for(const id of ['trophy-rank-D','trophy-rank-A','trophy-endless-18','streak','unknown']){
      await expect(path(id)).rejects.toThrow(/not yet complete/)
    }
    await expect(db.exec("insert into hunter_milestones(hunter,badge) values(auth.uid(),'streak')")).rejects.toThrow(/permission/)
    await db.exec(`reset role;
      insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at) values
        (auth.uid(),'rank','A','{push}','{5}','{5}',current_date,true,now()),
        (auth.uid(),'weekly','A','{push}','{5}','{5}',current_date,true,now()),
        (auth.uid(),'survival','A',array_fill('push'::text,array[18]),array_fill(5,array[18]),
          array_fill(5,array[12]),current_date,true,now());
      insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
        select auth.uid(),'daily','D','{push}','{5}','{5}',current_date-i,true,now()-i*interval '1 day'
        from generate_series(1,7) i;
      insert into season_scores(season,hunter,division,clears,entered)
        values(to_char(timezone('Asia/Manila',now()),'YYYY-MM'),auth.uid(),'Elite',8,true)
        on conflict(season,hunter) do update set clears=8;
      set role authenticated`)
    const earned=await path()
    const task=id=>earned.tasks.find(t=>t.id===id)
    expect(task('streak')).toMatchObject({count:7,goal:7})
    expect(task('clears')).toMatchObject({count:10,goal:10})
    expect(task('trophy-endless-18')).toMatchObject({count:12,goal:18,tokens:1})
    await expect(path('trophy-endless-18')).rejects.toThrow(/not yet complete/)
    const reward=await path('trophy-rank-A')
    expect(reward.received).toEqual({count:1,gold:150,tokens:1,iron:0})
    expect((await path('trophy-rank-A')).received.count).toBe(0)
    const ready=reward.tasks.filter(t=>!t.claimed && t.count===t.goal && !/^(season|hall)-/.test(t.id))
    const all=await path('all-achievements')
    expect(all.received).toEqual({count:ready.length,gold:ready.reduce((n,t)=>n+t.gold,0),tokens:0,iron:0})
    expect(all.balance.gold).toBe(1525+150+all.received.gold)
    expect(all.tasks.filter(t=>t.id.startsWith('season-')).every(t=>!t.claimed)).toBe(true)
    expect(all.collection).toEqual([])
    expect((await path('all-achievements')).received.count).toBe(0)
    expect((await path('season-'+all.season+'-1')).received.gold).toBe(50)
    await db.exec('reset role')
    await db.exec(upgrade)
    await login(me)
    expect((await path('all-achievements')).received.count).toBe(0)
    expect((await path()).balance.tokens).toBe(1)
    expect((await row('select weekly_tokens() w')).w).toEqual({})
    await login(old)
    await expect(path('trophy-rank-A')).rejects.toThrow(/not yet complete/)
    expect((await path()).balance).toMatchObject({gold:0,tokens:0})
  }finally{await db.close()}
},60000)
