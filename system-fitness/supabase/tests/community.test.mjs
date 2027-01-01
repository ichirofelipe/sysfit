// @vitest-environment node
import {expect,test} from 'vitest'
import {createLocalDatabase} from '../local/database.mjs'

test('two Rank E hunters can share, react and discuss through the authenticated feed',async()=>{
  const db=await createLocalDatabase({betaSignups:false})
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
    const wall=async (author_id, cursor={})=>(await row('select feed_page($1) data',[
      {filter:'author',author_id,...cursor}
    ])).data
    expect(await wall(ids[0])).toEqual([])
    expect(await wall(ids[1])).toMatchObject([{id,liked:true,comments_count:1}])
    expect(await wall(undefined)).toEqual([])
    await login(ids[1])
    expect((await row('select discussion_page($1) data',[{post_id:id}])).data[0]).toMatchObject({text:'Hello!',user_id:ids[0]})
    await db.exec(`insert into feed_posts(user_id,hunter_name,rank_key,content)
      select auth.uid(),'Rookie2','E','Update '||i from generate_series(1,13) i;
      insert into feed_posts(user_id,hunter_name,rank_key,content,is_clan)
      values(auth.uid(),'Rookie2','E','Clan update',true)`)
    await login(ids[0])
    await row("insert into feed_posts(user_id,hunter_name,rank_key,content) values(auth.uid(),'Rookie1','E','My own news')")
    const first=await wall(ids[1])
    expect(first).toHaveLength(13)
    const next=await wall(ids[1],{created_at:first[11].created_at,id:first[11].id})
    expect(next.map(p=>p.id)).toEqual([first[12].id,id])
    expect(new Set([...first,...next].map(p=>p.id)).size).toBe(14)
    expect([...first,...next].every(p=>!p.is_clan && p.user_id===ids[1])).toBe(true)
    await login(ids[1])
    await row('select moderate_content($1)',[{action:'delete',kind:'post',id:first[0].id}])
    await login(ids[0])
    expect((await wall(ids[1])).map(p=>p.id)).not.toContain(first[0].id)
    await row('select moderate_content($1)',[{action:'block',id:ids[1]}])
    expect(await wall(ids[1])).toEqual([])
    await login(ids[1])
    expect(await wall(ids[0])).toEqual([])
  }finally{await db.close()}
},60000)
