// @vitest-environment node
import { test, expect, vi } from 'vitest'
import { TokenVerifier, TrackSource } from 'livekit-server-sdk'
import { createLocalDatabase } from '../local/database.mjs'
import { voiceRequest } from '../functions/hunter-voice/voice.mjs'

test('rooms enforce rank, membership, capacity, fresh seats, scoped history, moderation and blocking',async()=>{
  const db=await createLocalDatabase()
  const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
  const sql=async (query,args=[])=>(await db.query(query,args)).rows[0]
  const admin=statement=>db.exec('reset role; '+statement+'; set role authenticated')
  const sessions=new Map()
  const act=async (n,action,params={})=>{
    const owner=uid(n)
    await sql("select set_config('request.jwt.claim.sub',$1,false)",[owner])
    const result=(await sql('select hunter_room($1) as result',[{
      owner,scope:'public',session:sessions.get(n),action,...params,
    }])).result
    if(action==='join')sessions.set(n,result.session)
    return result
  }
  const clan=(n,action,p)=>act(n,action,{...p,scope:'clan'})
  try{
    for(let i=1;i<=31;i++)await sql('insert into auth.users(id,email) values ($1,$2)',[uid(i),'local'+i+'@example.test'])
    await admin('update profiles set onboarding_completed_at=now(),age=15')
    await expect(act(1,'join')).rejects.toThrow(/Rank D/)
    await admin("update progression_state set rank='C'")
    await expect(act(1,'join',{owner:uid(2)})).rejects.toThrow(/Sign in/)
    await expect(db.query('select * from hunter_room_members')).rejects.toThrow(/permission denied/)
    await expect(clan(1,'join')).rejects.toThrow(/Join a clan/)
    expect(await act(1,'list')).toEqual({public:0,clan:null})
    const first=await act(1,'join')
    expect(first.members[0].seat).toBeNull()
    expect((await act(1,'voice')).seat).toBeNull()
    await expect(act(1,'seat',{seat:7})).rejects.toThrow(/open seat/)
    await act(1,'seat',{seat:4})
    expect(await act(1,'voice')).toMatchObject({seat:4,identity:first.session,room:'sysfit-public'})
    await act(2,'join')
    await expect(act(2,'seat',{seat:4})).rejects.toThrow(/taken/)
    await act(1,'seat',{seat:3})
    const seated=await act(2,'seat',{seat:4})
    expect(seated.members.map(m=>m.seat)).toEqual([3,4])
    await act(2,'step')
    expect((await act(2,'voice')).seat).toBeNull()
    const msg=(await act(1,'send',{text:' hello '})).messages[0]
    expect(msg.text).toBe('hello')
    await expect(act(1,'send',{text:'spam'})).rejects.toThrow(/Wait/)
    await expect(act(2,'delete',{message:msg.id})).rejects.toThrow(/unavailable/)
    await act(2,'report',{message:msg.id,reason:'Spam'})
    await act(2,'report',{target:uid(1),reason:'Harassment'})
    await expect(act(2,'remove',{target:uid(1)})).rejects.toThrow(/unavailable/)
    await act(1,'delete',{message:msg.id})
    expect((await act(2,'view')).messages).toHaveLength(0)
    await db.exec('reset role')
    expect((await db.query('select excerpt from hunter_room_reports order by reported')).rows).toEqual([{excerpt:'hello'},{excerpt:null}])
    await admin("update hunter_room_members set seen=now()-interval '31 seconds' where seat=3")
    await expect(act(1,'voice')).rejects.toThrow(/session ended/)
    await act(2,'seat',{seat:3})
    const fresh=await act(1,'join')
    await act(1,'leave',{session:first.session})
    expect((await act(1,'view')).session).toBe(fresh.session)
    await admin("insert into hunter_blocks values('"+uid(1)+"','"+uid(2)+"')")
    await expect(act(1,'view')).rejects.toThrow(/session ended/)
    await expect(act(1,'join')).rejects.toThrow(/blocked/)
    await act(2,'leave')
    await act(1,'join')
    await expect(act(2,'join')).rejects.toThrow(/blocked/)
    await admin('delete from hunter_blocks')
    for (let i=2;i<=30;i++) await act(i,'join')
    await expect(act(31,'join')).rejects.toThrow(/full/)
    await admin("update clans set leader_user_id='"+uid(1)+"',hall_style=2 where id='c1';"+
      "insert into clan_members(clan_id,user_id,display_name,hunter_rank,is_leader) select 'c1',id,name,'C',id='"+uid(1)+"' from profiles order by id limit 3")
    const team=await clan(1,'join')
    expect(team.style).toBe(2)
    expect(team.members[0].leader).toBe(true)
    await expect(act(1,'view',{session:fresh.session})).rejects.toThrow(/session ended/)
    await clan(2,'join')
    await clan(3,'join')
    await clan(1,'send',{text:'clan only'})
    expect((await act(4,'view')).messages).toHaveLength(0)
    await expect(clan(2,'appoint',{target:uid(3)})).rejects.toThrow(/unavailable/)
    await clan(1,'appoint',{target:uid(2)})
    await expect(clan(2,'remove',{target:uid(1)})).rejects.toThrow(/unavailable/)
    await clan(3,'seat',{seat:1})
    await clan(2,'silence',{target:uid(3)})
    expect((await clan(3,'voice')).seat).toBeNull()
    await expect(clan(3,'seat',{seat:2})).rejects.toThrow(/paused/)
    await clan(2,'remove',{target:uid(3)})
    await expect(clan(3,'voice')).rejects.toThrow(/session ended/)
    await expect(clan(3,'join')).rejects.toThrow(/removed/)
    await admin("delete from clan_members where user_id='"+uid(2)+"'")
    await expect(clan(2,'voice')).rejects.toThrow(/Join a clan/)
    expect((await clan(1,'view')).members).toHaveLength(1)
  }finally{await db.close()}
},30000)

test('media tokens are inert until authorization, with microphone-only grants and stale seat eviction',async()=>{
  const config={url:'wss://media.example.test',apiKey:'test',secret:'example-secret-for-tests-only-0123456789'}
  const server={updateParticipant:vi.fn(),removeParticipant:vi.fn(),listParticipants:async()=>[
    {identity:'current',permission:{canPublish:true}},{identity:'former'},{identity:'ok',permission:{canPublish:true}},
  ]}
  const data={room:'sysfit-clan-c1',identity:'current',seat:null,participants:{current:false,ok:true}}
  const read=vi.fn(async()=>data)
  const send=action=>voiceRequest({action,scope:'clan',owner:'a',session:'current',room:'wrong',seat:1},read,config,server)
  const {token}=await send('connect')
  const claims=await new TokenVerifier(config.apiKey,config.secret).verify(token)
  expect(claims.video).toMatchObject({room:data.room,canPublish:false,canSubscribe:false,canPublishData:false})
  expect(read).toHaveBeenCalledWith({action:'voice',scope:'clan',owner:'a',session:'current'})
  await expect(send('publish')).rejects.toThrow(/seat/)
  expect(server.updateParticipant).not.toHaveBeenCalled()
  await send('listen')
  expect(server.updateParticipant.mock.lastCall[2].permission).toMatchObject({canSubscribe:true,canPublish:false})
  data.seat=2
  await send('publish')
  expect(server.updateParticipant.mock.lastCall[2].permission).toMatchObject({
    canPublish:true,canPublishSources:[TrackSource.MICROPHONE],canPublishData:false,
  })
  await send('sync')
  expect(server.updateParticipant.mock.lastCall[2].permission.canPublish).toBe(false)
  expect(server.removeParticipant).toHaveBeenCalledWith(data.room,'former')
  read.mockResolvedValueOnce(data).mockRejectedValueOnce(Error('removed'))
  await expect(send('publish')).rejects.toThrow(/removed/)
  expect(server.removeParticipant).toHaveBeenCalledWith(data.room,'current')
})
