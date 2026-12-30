import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, AudioLines, Ban, Check, ChevronRight, Crown, Flag, Globe2, Headphones,
  LogOut, Mic, MicOff, Plus, Send, Shield, ShieldCheck, Trash2, UserRound, Users, Volume2, VolumeX,
} from 'lucide-react'
import { Hub } from '../../components/Hub/Hub'
import { HunterIdentityBadge } from '../../components/HunterIdentityBadge/HunterIdentityBadge'
import { Popup } from '../../components/Popup/Popup'
import { MessageBody, StickerDraft, Stickers } from '../../components/Stickers'
import { getSupabaseBrowserClient } from '../../lib/supabase'
import { readProgression } from '../../services/sessionPersistence'
import { halls, hallArt, hunterRoom, type Directory, type RoomMember, type RoomMessage, type Scope } from '../../services/hunterRooms'
import { useAuthStore } from '../../stores/useAuthStore'
import { useHunterRoom } from './useHunterRoom'
import controls from '../../components/Popup/Controls.module.css'
import s from './HunterRooms.module.css'

type Room = ReturnType<typeof useHunterRoom>
type Selection = { id:string; name:string; message?:RoomMessage }
const art = (style:number) => ({'--scene':'url('+hallArt(style)+')'}) as CSSProperties
const emblem = (id:number|null,name:string) => '/arena/icon-'+(id??4+name.charCodeAt(0)%8)+'.webp'
const seats = [1,2,3,4,5,6]

function RoomHeader() {
  return <header className={s.header}>
    <AudioLines size={25} aria-hidden/>
    <h1>Voice Rooms</h1>
    <Link className={s.exit} to="/rooms" replace><LogOut size={17}/>Leave</Link>
  </header>
}

function Lobby({owner}:{owner:string}) {
  const [data,setData]=useState<Directory>()
  const [error,setError]=useState('')
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    let active=true
    hunterRoom<Directory>({owner,action:'list'}).then(next=>{if(active)setData(next)})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[owner,attempt])
  if(error) return <>
    <p role="alert">{error}</p>
    <button className={controls.secondary} onClick={()=>{setError('');retry(n=>n+1)}}>Try again</button>
  </>
  if(!data) return <p role="status">Checking rooms…</p>
  return <>
    <Link className={s.listing} style={art(1)} to="/rooms/public" replace>
      <span><Globe2 size={16}/>Public · {data.public} / 30 here</span>
      <strong>Hunter Lounge</strong><span>Join as listener <ArrowRight size={17}/></span>
    </Link>
    {data.clan ? <Link className={s.listing} style={art(data.clan.style)} to="/rooms/clan" replace>
      <span><Shield size={16}/>{halls[data.clan.style]} · {data.clan.count} / 30 here</span>
      <strong>{data.clan.name}</strong><span>Join clan room <ArrowRight size={17}/></span>
    </Link> : <Link className={controls.secondary} to="/social/clans"><Shield/>Find a clan <ChevronRight/></Link>}
    <p>Join with your mic off. Everyone in the room sees your hunter name and can read the last 50 room messages. Leaving the screen disconnects voice.</p>
  </>
}

function Portrait({person,size}:{person:RoomMember;size:number}) {
  if (!person.rank) return <UserRound size={size*0.58} aria-hidden/>
  return <HunterIdentityBadge rank={person.rank} avatarUrl={person.avatar??undefined}
    displayMode={person.avatar?'avatar':'rank'} size={size} alt=""/>
}

function MemberMenu({room,me,selection,close}:{
  room:Room;me:RoomMember;selection:Selection;close:()=>void
}) {
  const {id,name,message}=selection
  const {view,busy,act,muted,toggleMute}=room
  const person=view?.members.find(m=>m.id===id)
  const [mode,setMode]=useState<'menu'|'report'|'reported'|'block'|'delete'|'silence'|'remove'|'appoint'|'dismiss'>('menu')
  const [blocking,setBlocking]=useState(false)
  const [failure,setFailure]=useState('')
  const mine=me.id===id
  const allowed=person && !mine && me.moderator && !person.leader && (me.leader||!person.moderator)
  const descriptions={
    block:'You will leave this room. You and this hunter cannot share a room while blocked. Both follows are removed and you stop seeing each other’s posts and chat.',
    remove:'Remove this hunter for ten minutes? They will lose their seat and room access.',
    silence:'Move this hunter to the audience and pause their microphone access for five minutes?',
    delete:'Remove this message from room chat for everyone?',
    appoint:'Allow this member to mute and remove hunters and delete messages in your clan room?',
    dismiss:'Remove this member’s clan room moderator role?',
  }
  async function submit(reason?:string) {
    if(busy||blocking||mode==='menu'||mode==='reported')return
    setFailure('')
    if(mode==='block'){
      setBlocking(true)
      try{
        const {error}=await getSupabaseBrowserClient().rpc('moderate_content',{payload:{action:'block',kind:'hunter',id}})
        if(error)throw error
        window.dispatchEvent(new Event('sysfit:blocks'))
        close()
      }catch{setFailure('Could not block hunter. Try again.')}
      finally{setBlocking(false)}
    } else if(await act(mode,{target:id,message:message?.id,reason})){
      if(mode==='report')setMode('reported')
      else close()
    }
  }
  return <Popup title={name} onClose={close} icon={<Shield size={20}/>}>
    <div className={controls.choices}>
      {mode==='menu' ? <>
        {message && <p className={s.excerpt}><MessageBody text={message.text}/></p>}
        {person && !mine && <button onClick={()=>{toggleMute(id);close()}}>
          {muted.has(id)?<Volume2/>:<VolumeX/>}{muted.has(id)?'Unmute for me':'Mute for me'}</button>}
        {!mine && <>
          <button onClick={()=>setMode('report')}><Flag/>Report {message?'message':'hunter'}</button>
          <button onClick={()=>setMode('block')}><Ban/>Block hunter</button>
        </>}
        {message && (mine||me.moderator) && <button onClick={()=>setMode('delete')}><Trash2/>Delete message</button>}
        {allowed && <>
          <button onClick={()=>setMode('silence')}><MicOff/>Pause mic for 5 minutes</button>
          <button onClick={()=>setMode('remove')}><LogOut/>Remove for 10 minutes</button>
          {me.leader && <button onClick={()=>setMode(person.moderator?'dismiss':'appoint')}>
            <ShieldCheck/>{person.moderator?'Remove moderator role':'Make room moderator'}</button>}
        </>}
      </> : mode==='report' ? <>
        <p className={controls.description}>{message?'A copy of this message will be saved for review.':'The report includes the hunter, room and time. No audio is recorded.'}</p>
        {['Spam','Harassment','Inappropriate content','Other'].map(reason=>
          <button key={reason} disabled={busy} onClick={()=>void submit(reason)}>{reason}</button>)}
      </> : mode==='reported' ? <>
        <p role="status">Report received for private review.</p><button onClick={close}><Check/>Done</button>
      </> : <>
        <p className={controls.description}>{descriptions[mode]}</p>
        <button onClick={()=>void submit()} disabled={busy||blocking}>Confirm</button>
        <button onClick={close} disabled={busy||blocking}>Cancel</button>
      </>}
      {(failure||room.error) && <p role="alert">{failure||room.error}</p>}
    </div>
  </Popup>
}

function RoomChat({room,me,choose}:{room:Room;me:RoomMember;choose:(s:Selection)=>void}) {
  const [text,setText]=useState('')
  const [sending,setSending]=useState(false)
  const list=useRef<HTMLDivElement>(null)
  const bottom=useRef(true)
  const messages=room.view!.messages
  const last=messages.at(-1)?.id
  useEffect(()=>{
    if(list.current && bottom.current)list.current.scrollTop=list.current.scrollHeight
  },[last])
  async function send(){
    if(!text.trim()||room.busy||sending)return
    setSending(true)
    bottom.current=true
    if(await room.act('send',{text:text.trim()}))setText('')
    setSending(false)
  }
  return <section className={s.chat}>
    <div className={s.chatTitle}><h2>{room.view!.scope==='public'?'Room chat':'Clan room chat'}</h2>
      <span>{room.view!.scope==='public'?'Public':'Members only'}</span></div>
    <div ref={list} className={s.messages} role="log" aria-label="Room messages"
      onScroll={({currentTarget:el})=>{bottom.current=el.scrollHeight-el.clientHeight-el.scrollTop<42}}>
      {!messages.length && <p>Say hello or share today’s training goal.</p>}
      {messages.map(m=><button key={m.id} onClick={()=>choose({id:m.author,name:m.name,message:m})}>
        <b data-self={me.id===m.author}>{me.id===m.author?'You':m.name}</b><MessageBody text={m.text}/>
      </button>)}
    </div>
    <Stickers choose={setText} disabled={sending||!!text.trim()}/>
    <form className={s.composer} onSubmit={e=>{e.preventDefault();void send()}}>
      <StickerDraft text={text} clear={()=>setText('')} disabled={sending}>
        <input value={text} onChange={e=>setText(e.target.value)} maxLength={500} readOnly={sending}
          aria-label="Room message" autoComplete="off" placeholder="Message the room…" enterKeyHint="send"/>
      </StickerDraft>
      <button disabled={!text.trim()||room.busy||sending} aria-label="Send room message" type="submit"><Send size={18}/></button>
    </form>
  </section>
}

function Session({owner,scope,rejoin}:{owner:string;scope:Scope;rejoin:()=>void}) {
  const room=useHunterRoom(owner,scope)
  const {view,ended,busy,act,sound}=room
  const [roster,showRoster]=useState(false)
  const [choice,setChoice]=useState<Selection>()
  const me=view?.members.find(m=>m.id===owner)
  const navigate=useNavigate()
  function choose(next:Selection){
    room.setError('')
    showRoster(false)
    setChoice(next)
  }
  if(!view||!me) return <main className={s.page}><RoomHeader/>
    <div className={s.directory}>{ended ? <>
      <p role="alert">{ended}</p>
      {scope==='clan' && <Link className={controls.secondary} to="/social/clans">Browse clans</Link>}
      <button className={controls.primary} onClick={rejoin}>Join again</button>
      <Link className={controls.secondary} to="/rooms" replace>All rooms</Link>
    </> : <p role="status">Joining with your microphone off…</p>}</div>
  </main>
  const open=sound.open.includes(view.session)
  const clan=scope==='clan'
  return <main className={s.page}>
    <RoomHeader/>
    <div role="group" aria-label="Voice room" className={s.tabs}>
      {(['public','clan'] as const).map(type=><button key={type} aria-pressed={scope===type}
        onClick={()=>{if(scope!==type)navigate('/rooms/'+type,{replace:true})}}>
        {type==='public'?<><Globe2 size={17}/>Public</>:<><Shield size={17}/>My clan</>}
      </button>)}
    </div>
    <section aria-label="Speaker seats" className={s.stage} style={art(clan?view.style:1)}>
      <div className={s.banner}>
        <img width="44" height="44" src={emblem(view.emblem,view.name)} alt=""/>
        <div><h2>{view.name}</h2><span>{clan?halls[view.style]+' · Members only':'Open chat · Rank D+'}</span></div>
        <button className={s.count} onClick={()=>showRoster(true)} aria-label="Show room members">{view.members.length} here</button>
      </div>
      <div className={s.seats}>
        {seats.map(i=>{
          const member=view.members.find(m=>m.seat===i)
          const mine=member?.id===owner
          const speaking=member && sound.speaking.includes(member.session)
          const muted=member && room.muted.has(member.id)
          const label=mine?'You':member?.name
          const active=member && sound.open.includes(member.session)
          return <button key={i} className={s.seat} data-open={!member} data-speaking={!!speaking}
            disabled={(!member && (view.silenced||busy))||(mine&&busy)}
            aria-label={member?label+', seat '+i+', '+(speaking?'speaking':active?'mic on':'muted')+(mine?', step down':', controls'):
              (me.seat?'Move to seat ':'Take seat ')+i}
            onClick={()=>member ? mine ? void act('step') : choose(member) : void act('seat',{seat:i})}>
            <span className={s.face}>
              {member?<><Portrait person={member} size={62}/>
                <span className={s.badge}>{muted?<VolumeX/>:speaking?<AudioLines/>:active?<Mic/>:<MicOff/>}</span>
              </>:<Plus size={24}/>}
            </span>
            <span className={s.label}>{member?label:'Seat '+i}</span>
          </button>
        })}
      </div>
    </section>
    <div className={s.floor}>
      <strong>{!me.seat?<><Headphones/>Audience</>:open?<><AudioLines/>Mic on</>:<><MicOff/>Mic off</>}</strong>
      {!me.seat ? <span>{view.silenced?'Mic paused by moderator':'Pick an open seat to speak'}</span> : <>
        <button onClick={()=>void act('step')} disabled={busy}>Step down</button>
        <button className={s.mic} data-on={open} onClick={()=>void room.mic()} disabled={(busy&&!open&&!sound.busy)||sound.status!=='ready'}>
          {open?<MicOff/>:<Mic/>}{sound.busy?'Cancel':open?'Mute':'Unmute'}
        </button>
      </>}
    </div>
    {sound.status==='connecting' ? <p className={s.notice} role="status">Connecting audio…</p> :
      sound.status==='offline' ? <button className={s.notice} onClick={room.retryAudio}>Voice unavailable · Retry audio</button> :
      sound.needsTap && <button className={s.notice} onClick={room.play}>Tap to hear the room</button>}
    {room.error && !choice && <p className={s.notice} role="alert">{room.error}</p>}
    <RoomChat room={room} me={me} choose={choose}/>
    {roster && <Popup title="In the room" icon={<Users/>} onClose={()=>showRoster(false)}>
      <div className={controls.choices}>
        {view.members.map(m=><button key={m.session} disabled={m.id===me.id} onClick={()=>choose(m)}>
          <Portrait person={m} size={36}/><strong>{m.id===me.id?'You':m.name}
          <small>{m.seat?'Seat '+m.seat:'Audience'}{m.leader?' · Leader':m.moderator?' · Moderator':''}</small></strong>
          {m.leader?<Crown size={18}/>:m.moderator?<ShieldCheck size={18}/>:null}
          {m.id!==me.id && <ChevronRight size={18}/>}
        </button>)}
      </div>
    </Popup>}
    {choice && <MemberMenu room={room} selection={choice} me={me} close={()=>setChoice(undefined)}/>}
  </main>
}

export function HunterRooms(){
  const owner=useAuthStore(state=>state.currentUser?.id)??''
  const {scope}=useParams()
  const [attempt,retry]=useState(0)
  const unlocked=readProgression().rank!=='E'
  if(unlocked && (scope==='public'||scope==='clan')) {
    return <Session key={owner+scope+attempt} owner={owner} scope={scope} rejoin={()=>retry(n=>n+1)}/>
  }
  return <Hub>
    <section className={s.directory}>
      <h1>Voice Rooms</h1>
      {unlocked ? <Lobby key={owner} owner={owner}/> : <>
        <div className={s.listing} style={art(1)}>
          <span><Headphones size={17}/>Unlocks at Rank D</span>
          <strong>Hunter Lounge</strong>
          <span>Listen, take a seat or join the chat.</span>
        </div>
        <p>Meet hunters in the public lounge or join your clan in a private voice room.</p>
        <Link className={s.unlock} to="/arena?mode=rank">Earn Rank D to join Voice Rooms <ArrowRight size={17}/></Link>
      </>}
    </section>
  </Hub>
}
