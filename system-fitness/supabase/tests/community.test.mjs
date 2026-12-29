// @vitest-environment node
import {expect,test} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('two Rank E hunters can share, react and discuss through the authenticated feed',async()=>{
  const db=await createLocalDatabase()
  try{
    const row=async(sql,params)=>(await db.query(sql,params)).rows[0]
    const login=async id=>{
      await db.exec('reset role')
      await row("select set_config('request.jwt.claim.sub',$1,false)",[id])
      await db.exec('set role authenticated')
    }
    const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']
    for(const id of ids){
      await db.exec('reset role')
      await db.query('insert into auth.users(id,email) values ($1,$2)',[id,id+'@example.org'])
      await login(id)
      await row('select complete_hunter_onboarding($1)',[{name:'Rookie'+id.slice(-1),age:27,heightCm:165,weightKg:62,sex:'other',
        bodyProfile:'balanced',fitnessGoal:'strength',restrictions:[]}])
      expect((await row('select rank from progression_state where user_id=auth.uid()')).rank).toBe('E')
    }
    const posts=async()=> (await row('select feed_page($1) data',[{filter:'all'}])).data
    const {id}=await row("insert into feed_posts(user_id,hunter_name,rank_key,content) values(auth.uid(),'Rookie2','E','First post') returning id")
    await login(ids[0])
    expect((await posts())[0]).toMatchObject({id,content:'First post',comments_count:0})
    await row('select toggle_feed_like($1)',[id])
    await row("insert into feed_comments(user_id,hunter_name,rank_key,post_id,text) values(auth.uid(),'Rookie1','E',$1,'Hello!') returning id",[id])
    expect((await posts())[0]).toMatchObject({id,liked:true,comments_count:1})
    await login(ids[1])
    expect((await row('select discussion_page($1) data',[{post_id:id}])).data[0]).toMatchObject({text:'Hello!',user_id:ids[0]})
  }finally{await db.close()}
},60000)
