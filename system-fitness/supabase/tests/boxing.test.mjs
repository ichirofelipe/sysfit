// @vitest-environment node
import {test,expect} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'
import {boxingReader,boxingRun,actions,interval} from '../../src/lib/shadowBoxing'
import {boxer} from '../../src/test/boxingPoses'

test('the server replays live shadow boxing, rejects early finishes and preserves the other tests',async()=>{
  const db=await createLocalDatabase()
  try{
    const owner='00000000-0000-4000-8000-000000000001'
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    await db.query('insert into auth.users(id,email) values ($1,$2)',[owner,'boxing@example.org'])
    const replay=async(state,frames)=>(await row('select boxing_segment($1,$2) r',[state,JSON.stringify(frames)])).r
    const neutral=[0,70,70,0,0,0,0]
    const guardMotion=[...neutral,0,0,0,0,0]
    for(const [seed,move] of [[3,[300,65,75,0,0,1,0,28,19,0,0,0]],
      [1,[300,72,96,0,0,0,0,0,0,14,16,0]],[2,[300,0,0,0,0,20,-8,0,0,0,0,38]]]){
      const first=await replay({seed},[guardMotion])
      expect(await replay(first,[move])).toMatchObject({hits:1,misses:0})
      await expect(replay(first,[[300,...neutral.slice(1)]])).rejects.toThrow(/Invalid boxing frame/)
    }
    expect(await replay({seed:3},[neutral,[300,155,70,72,0,0,0]])).toMatchObject({hits:1})
    // Replay the actual evidence produced when a tracked wrist just crosses
    // the boundary. The other cue must still cost a miss.
    for(const side of [0,1]){
      const reader=boxingReader(),{p,w}=boxer()
      p[13+side].y=.51
      for(let ms=0;ms<2000;ms+=100)reader([p],[w],480,640,ms)
      const sample=ms=>{
        const frame=reader([p],[w],480,640,2000+ms).frame
        frame[0]=ms
        return frame
      }
      const start=sample(0)
      p[15+side].x=side===0?.88:.12
      const approach=sample(90)
      p[13+side].y=.37
      p[15+side].x=side===0?1.03:-.03
      const evidence=[start,approach,sample(180)]
      expect(await replay({seed:side===0?3:1},evidence)).toMatchObject({hits:1,misses:0,armed:false})
      expect(await replay({seed:side===0?1:3},evidence)).toMatchObject({hits:0,misses:1,armed:false})
    }
    await db.exec('set role authenticated')
    await expect(db.exec("select hunter_assessment_78('{}')")).rejects.toThrow(/permission denied/)
    await row('select complete_hunter_onboarding($1)',[{name:'Example',age:27,heightCm:165,weightKg:62,sex:'other',
      bodyProfile:'balanced',fitnessGoal:'strength',restrictions:[]}])
    const rpc=async(action,p={})=>(await row('select hunter_assessment($1) response',[{owner,action,protocol:'individual',...p}])).response
    const admin=sql=>db.exec('reset role; '+sql+'; set role authenticated')
    await admin(`insert into hunter_assessments(hunter,finished,test_index,results,measured,scores)
      values(auth.uid(),now()-interval '2 days',2,'{NULL,15,NULL,NULL,NULL}',
        '{"agility":100,"speed":75}','{"agility":100,"speed":75}')`)
    const advance=ms=>admin("update hunter_assessments set started=now()-interval '"+(ms+700)+" milliseconds' where finished is null")
    expect((await rpc('view')).records.agility.legacy).toBe(true)
    await expect(rpc('begin',{stage:2,agilityMode:'reps'})).rejects.toThrow(/Update/)
    await expect(db.exec("select boxing_segment('{}','[]')")).rejects.toThrow(/permission denied/)
    const begin=await rpc('begin',{stage:2,agilityMode:'boxing'})
    expect(begin.boxingMotion).toBe(true)
    expect(begin).toMatchObject({agilityTarget:60,ratingCap:300,speedTarget:20,speedSeconds:45})
    expect(begin.agilityMode).toBe('boxing')
    const {nonce,seed}=begin.stage
    const play=boxingRun(seed)
    const guard=ms=>[ms,75,75,0,0,0,0]
    const read=boxingReader()
    const pose=(move,t)=>{
      const {p,w}=boxer(move)
      if(move==='Duck')for(const i of [13,14,15,16,23,24])p[i].visibility=.1
      if(move==='Left'||move==='Right')p[move==='Left'?13:14].visibility=.1
      return read([p],[w],480,640,t).frame
    }
    for(let t=0;t<=2000;t+=100)pose('Guard',t)
    await expect(rpc('submit',{nonce,frames:[guard(0),guard(1000)]})).rejects.toThrow(/Tracking/)
    await advance(1000)
    await expect(rpc('submit',{nonce,frames:[guard(0),guard(120)],score:100})).rejects.toThrow(/three misses/)
    let frames=[],last=0,s,finished
    for(let t=0;t<90000;t+=100){
      const respond=s && !s.resolved && interval(s.round)-s.left>=350 && s.round!==5
      const wrong=s && (s.round===12||s.round===23)
      const f=pose(respond?actions[(actions.indexOf(s.target)+Number(wrong))%3]:'Guard',2100+t)
      f[0]=t
      frames.push(f)
      s=play(f)
      if(s.over){
        await advance(t)
        finished=await rpc('submit',{nonce,frames,score:100})
        break
      }
      if(t-last>=8000){
        await advance(t)
        expect(await rpc('checkpoint',{nonce,frames})).toEqual({ok:true})
        await expect(rpc('checkpoint',{nonce,frames})).rejects.toThrow(/Tracking/)
        frames=[];last=t
      }
    }
    expect(s.hits).toBe(21)
    expect(s.misses).toBe(3)
    const raw=Math.floor(s.elapsed/1000)
    expect(finished.records.agility).toMatchObject({best:raw,count:1,legacy:false,recent:[{raw,rating:105,rules:2,cap:300}]})
    expect(finished.history[0].scores.speed).toBe(75)
    expect(finished.stage).toBeNull()
    await expect(rpc('begin',{stage:2,agilityMode:'boxing'})).rejects.toThrow(/today/)
    await expect(rpc('begin',{stage:4})).rejects.toThrow(/45-second/)
    await expect(rpc('begin',{stage:4,speedSeconds:30})).rejects.toThrow(/45-second/)
    const speed=await rpc('begin',{stage:4,speedSeconds:45,speedMethod:'squat'})
    expect(speed.stage.index).toBe(4)
    const trace=Array.from({length:450},(_,i)=>i<260 && i%20>=5 && i%20<11?[100*i,95,0,100,55]:[100*i,170,0,170,85])
    await advance(15000)
    await expect(rpc('checkpoint',{nonce:speed.stage.nonce,frames:trace.slice(0,151)})).rejects.toThrow(/live camera/)
    await advance(22500)
    await rpc('checkpoint',{nonce:speed.stage.nonce,frames:trace.slice(0,226)})
    await advance(30000)
    await expect(rpc('submit',{nonce:speed.stage.nonce,frames:trace.slice(0,300)})).rejects.toThrow(/Incomplete test window/)
    await advance(45000)
    const result=await rpc('submit',{nonce:speed.stage.nonce,frames:trace})
    expect(result.records.speed).toMatchObject({best:13,recent:[{raw:13,rating:13,rules:3}]})
    expect(result.records.agility.best).toBe(raw)
  }finally{await db.close()}
},60000)
