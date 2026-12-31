// @vitest-environment node
import {readFile} from 'node:fs/promises'
import {expect,test} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'
import {rankRules} from '../../src/lib/trials'

test('phase 89 upgrades alternate scoring expressions and formatted SQL before phase 90',async()=>{
  const db=await createLocalDatabase({through:'20270210_phase88_camera_stage_setup.sql'})
  const sql=file=>readFile(new URL('../migrations/'+file,import.meta.url),'utf8')
  const owner='00000000-0000-4000-8000-000000000001'
  const row=async(query,...params)=>(await db.query(query,params)).rows[0]
  try{
    // Older installations can have equivalent formulas, indentation and line endings.
    const variants=[
      ['public.issue_arena_format()', "if new.target='B'", "if new.target = 'B'"],
      ['public.hunter_assessment_78(jsonb)', 'least(100,raw*100/300)', 'least(100, raw / 3)'],
      ['public.measurement_records(uuid)', 'results[i] raw', 'results[i] as raw'],
      ['public.dungeon_gate(jsonb)', 'least(50,p.stamina/2)', 'least(50, p.stamina / 2)'],
      ['public.pvp_room(jsonb)', "speed=speed+(st->>'speed')::int", "speed = speed + (st->>'speed')::int"],
    ]
    for(const [fn,original,alternative] of variants){
      const {body}=await row('select pg_get_functiondef($1::regprocedure) body',fn)
      expect(body).toContain(original)
      await db.exec(body.replace(original,alternative).replace(/\r?\n +/g,'\n  ').replaceAll('\r',''))
    }
    await row("select set_config('request.jwt.claim.sub',$1,false)",owner)
    await row("insert into auth.users(id,email) values ($1,'upgrade@example.org')",owner)
    await db.exec("update profiles set onboarding_completed_at=now(); update progression_state set pending_calibration=false,rank='E'")
    // Yesterday's measurements qualify the hunter without using today's test.
    await row("insert into hunter_assessments(hunter,finished,scores) values($1,now()-interval '1 day',$2)",owner,
      {strength:15,speed:15,stamina:15,endurance:15,agility:15})
    const rpc=async(action,params)=>(await row('select hunter_assessment($1) stats',
      {action,protocol:'individual',owner,...params})).stats
    await db.exec('set role authenticated')
    const {stage:{nonce}}=await rpc('begin',{stage:4,speedMethod:'run',speedSeconds:60})
    await db.exec('reset role')
    const migration=await sql('20270211_phase89_rank_progression.sql')
    await db.exec(migration.replace(/\r?\n/g,'\r\n'))
    expect((await row("select goals from rank_exam_plan('D')")).goals).toEqual([6,3,10])
    await db.exec(await sql('20270212_phase90_rank_exams.sql'))

    // An existing run must keep its original scale even when submitted after the upgrade.
    const frames=Array.from({length:61},(_,i)=>[i*1000,i*350,40])
    const advance=seconds=>db.exec(`reset role; update hunter_assessments set started=now()-interval '${seconds} seconds'
      where finished is null; set role authenticated`)
    await advance(31)
    await rpc('checkpoint',{nonce,frames:frames.slice(0,31)})
    await advance(61)
    const saved=await rpc('submit',{nonce,frames})
    expect(saved.records.speed.recent[0]).toMatchObject({raw:210,rating:70,cap:100})
    const {trial}=await row("select start_arena('rank') trial")
    expect(trial).toMatchObject({target:'D',movements:['squat','push','plank'],goals:[10,5,15]})
    const stats=await rpc('begin',{stage:1})
    expect(stats.ratingCap).toBe(300)
    expect(stats.records.strength.recent[0].cap).toBe(100)
    await expect(row("select hunter_assessment_78('{}'::jsonb)")).rejects.toThrow(/permission denied/)
    await db.exec('reset role')
    expect((await row('select rating_cap from hunter_assessments where finished is null')).rating_cap).toBe(300)
  }finally{await db.close()}
},60000)

test('hunter ratings use comparable tests, extend through 300 and scale each dungeon wave',async()=>{
  const owner='00000000-0000-4000-8000-000000000001'
  const db=await createLocalDatabase()
  const row=async(sql,...args)=>(await db.query(sql,args)).rows[0]
  const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
  const rpc=async(action,params={})=>(await row('select hunter_assessment($1) d',{owner,action,protocol:'individual',...params})).d
  const gate=async(action,tier)=>(await row('select dungeon_gate($1) d',{owner,combat:5,action,tier})).d
  try{
    await row("select set_config('request.jwt.claim.sub',$1,false)",owner)
    await row("insert into auth.users(id,email) values ($1,'rank@example.org')",owner)
    await admin(`update profiles set onboarding_completed_at=now();
      insert into hunter_assessments(hunter,test_index,finished,results,measured,scores,rating_version,rating_cap)
        values(auth.uid(),1,now()-interval '2 days','{30,null,null,null,null}','{"strength":100}','{"strength":100}',2,100)`)
    await expect(row('select hunter_rating(4,999,true)')).rejects.toThrow(/permission denied/)
    const check=async(index,frames)=>{
      const {stage:{nonce}}=await rpc('begin',{stage:index})
      const seconds=index===1?45:60
      const advance=s=>admin("update hunter_assessments set started=now()-interval '"+s+" seconds' where finished is null")
      await advance(seconds/2+1)
      await rpc('checkpoint',{nonce,frames:frames.slice(0,seconds*5+1)})
      await advance(seconds+1)
      return rpc('submit',{nonce,frames,score:999})
    }
    const trace=(seconds,pose)=>Array.from({length:seconds*10+1},(_,n)=>[n*100,...pose(n)])
    const push=await check(1,trace(45,n=>[170,n%10<5?170:90,170,5]))
    expect(push.records.strength.recent).toMatchObject([{raw:45,rating:300,cap:300},{raw:30,rating:100,cap:100}])
    const hold=await check(3,trace(60,()=>[169,90,170,5]))
    expect(hold.records.endurance.recent[0]).toMatchObject({raw:60,rating:300,cap:300})
    const squat=await check(5,trace(60,n=>n%10<5?[175,0,170,82]:[95,0,100,55]))
    expect(squat.records.stamina.recent[0]).toMatchObject({raw:60,rating:300,cap:300})
    expect(await row('select strength,stamina from progression_state where user_id=auth.uid()')).toEqual({strength:300,stamina:300})
    await admin(`update progression_state set rank='Monarch';
      update hunter_assessments set scores=scores||'{"agility":298,"speed":299}'::jsonb where test_index=5;
      insert into skill_equips(user_id,skill_id) values (auth.uid(),'quick-step'),(auth.uid(),'velocity-boost')`)
    const preview=await gate('view')
    expect(preview).toMatchObject({speed:300,agility:300})
    const speed=preview.scouting.map(s=>s[1])
    const bases=[6,...Object.values(rankRules).map(r=>r.quick)]
    expect(speed).toEqual(bases.flatMap(n=>[n,Math.ceil(n*112/100),Math.ceil(n*124/100)]))
    for(let i=1;i<speed.length;i++)expect(speed[i]).toBeGreaterThan(speed[i-1])
    const {fight}=await gate('start',8)
    expect(fight).toMatchObject({attack:45,maxHp:250,resistance:0.45,speed:300,agility:300,enemySpeed:280})
    expect(speed[26]).toBe(348)
  }finally{await db.close()}
},60000)
