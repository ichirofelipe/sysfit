import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, AudioLines, Ban, Check, ChevronRight, Crown, Flag, UserPlus, Headphones,
  LockKeyhole, LogOut, Mic, Settings2, MicOff, Plus, Send, Shield, ShieldCheck, Trash2, UserRound, Users, Volume2, VolumeX,
} from 'lucide-react'
import { Hub } from '../../components/Hub/Hub'
import { HunterIdentityBadge } from '../../components/HunterIdentityBadge/HunterIdentityBadge'
import { Popup } from '../../components/Popup/Popup'
import { MessageBody, StickerDraft, Stickers } from '../../components/Stickers'
import { getSupabaseBrowserClient } from '../../lib/supabase'
import { readProgression } from '../../services/sessionPersistence'
import { halls, hallArt, type RoomMember, type RoomMessage, type Scope } from '../../services/hunterRooms'
import { useAuthStore } from '../../stores/useAuthStore'
import { InviteHunters, RoomDirectory, RoomPin } from './RoomDirectory'
import { useHunterRoom } from './useHunterRoom'
import controls from '../../components/Popup/Controls.module.css'
import s from './HunterRooms.module.css'

type Room = ReturnType<typeof useHunterRoom>
type Selection = { id:string; name:string; message?:RoomMessage }
const art = (style:number) => ({'--scene':'url('+hallArt(style)+')'}) as CSSProperties
const emblem = (id:number|null,name:string) => '/arena/icon-'+(id??4+name.charCodeAt(0)%8)+'.webp'
const seats = [1,2,3,4,5,6]
const personalSeats = [7,8,...seats]
const clanSeats = [9,10,...seats,7,8]
function seatName(i:number,clan=false) {
  if(clan && i>8)return i===9?'President seat':'Vice president seat'
  return !clan && i>6?'Main '+(i-6):'Seat '+i
}

function RoomHeader({hosting=false,leave}:{hosting?:boolean;leave?:()=>Promise<void>}) {
  const navigate=useNavigate()
  const [leaving,setLeaving]=useState(false)
  return <header className={s.header}>
    <AudioLines size={25} aria-hidden/>
    <h1>Voice Rooms</h1>
    <Link className={s.exit} to="/rooms" replace onClick={async e=>{
      if(!leave)return
      e.preventDefault()
      if(leaving)return
      setLeaving(true)
      await leave()
      navigate('/rooms',{replace:true})
    }}><LogOut size={17}/>{leaving?'Leaving…':hosting?'End room':'Leave'}</Link>
  </header>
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
  const clan=view?.scope==='clan'
  const seat=person?.seat
  const seatMuted=!!seat && view?.mutedSeats.includes(seat)
  const descriptions={
    block:'You will leave this room. You and this hunter cannot share a room while blocked. Both follows are removed and you stop seeing each other’s posts and chat.',
    remove:'Remove this hunter for ten minutes? They will lose their seat and room access.',
    silence:'Move this hunter to the audience and pause their microphone access for five minutes?',
    delete:'Remove this message from room chat for everyone?',
    appoint:clan?'Allow this member to mute and remove hunters and delete messages in your clan room?':
      'Give this hunter a main seat and permission to mute seats, remove guests, delete messages and change the room PIN? Access ends when they leave.',
    dismiss:clan?'Remove this member’s clan room moderator role?':'Remove admin access? If they’re in a main seat, they’ll move to the audience.',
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
          {clan ? <button onClick={()=>setMode('silence')}><MicOff/>Pause mic for 5 minutes</button> :
            seat && <button disabled={busy} onClick={async()=>{
              if(await act(seatMuted?'unmuteSeat':'muteSeat',{seat}))close()
            }}>{seatMuted?<Mic/>:<MicOff/>}{seatMuted?'Unmute ':'Mute '}{seatName(seat).toLowerCase()}</button>}
          <button onClick={()=>setMode('remove')}><LogOut/>Remove for 10 minutes</button>
          {me.leader && <button onClick={()=>setMode(person.moderator?'dismiss':'appoint')}>
            <ShieldCheck/>{clan?(person.moderator?'Remove moderator role':'Make room moderator'):
              person.moderator?'Remove admin access':'Make room admin'}</button>}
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
    <div className={s.chatTitle}><h2>{room.view!.scope==='clan'?'Clan room chat':'Room chat'}</h2>
      <span>{room.view!.scope==='clan'?'Members only':room.view!.visibility==='private'?'Private':'Public'}</span></div>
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

function RoomControls({room,me,close}:{room:Room;me:RoomMember;close:()=>void}) {
  const {view,busy,act,error}=room
  const [pin,setPin]=useState('')
  const [editing,setEditing]=useState(false)
  const [changed,setChanged]=useState(false)
  if(!view)return null
  return <Popup title={editing?'Change PIN':'Room controls'} icon={<Settings2/>} onClose={close}>
    <form className={s.roomForm} onSubmit={async e=>{
      e.preventDefault()
      if(editing && pin.length===4 && await act('changePin',{pin})){
        setPin('')
        setEditing(false)
        setChanged(true)
      }
    }}>
      {editing ? <>
        <p>Current guests stay in the room. New guests will need the new PIN or an invitation.</p>
        <RoomPin value={pin} change={setPin}/>
        <button className={controls.primary} disabled={busy||pin.length!==4}>Save PIN</button>
      </> : <>
        <p>Mute a seat for everyone. Moving to an open mic seat lets a hunter speak again.</p>
        <div className={s.seatControls}>
          {personalSeats.map(seat=>{
            const member=view.members.find(m=>m.seat===seat)
            const muted=view.mutedSeats.includes(seat)
            return <button type="button" key={seat} disabled={busy || (!me.leader && member?.leader)}
              data-muted={muted} aria-label={(muted?'Unmute ':'Mute ')+seatName(seat).toLowerCase()}
              onClick={()=>void act(muted?'unmuteSeat':'muteSeat',{seat})}>
              {muted?<MicOff size={17}/>:<Mic size={17}/>}
              <span>{seatName(seat)}<small>{member?.id===me.id?'You':member?.name??'Empty'}</small></span>
            </button>
          })}
        </div>
        {view.hasPin && <button type="button" className={controls.secondary}
          onClick={()=>{setEditing(true);setChanged(false)}}><LockKeyhole size={16}/>Change PIN</button>}
        {changed && <p role="status">Room PIN updated.</p>}
      </>}
      {error && <p role="alert">{error}</p>}
    </form>
  </Popup>
}

function Session({owner,scope,session,rejoin}:{owner:string;scope:Scope;session?:string;rejoin:()=>void}) {
  const room=useHunterRoom(owner,scope,session)
  const {view,ended,busy,act,sound}=room
  const [roster,showRoster]=useState(false)
  const [choice,setChoice]=useState<Selection>()
  const me=view?.members.find(m=>m.id===owner)
  const [invite,showInvite]=useState(false)
  const [manage,showControls]=useState(false)
  function choose(next:Selection){
    room.setError('')
    showRoster(false)
    setChoice(next)
  }
  if(!view||!me) return <main className={s.page}><RoomHeader/>
    <div className={s.directory}>{ended ? <>
      <p role="alert">{ended}</p>
      {scope==='clan' && <Link className={controls.secondary} to="/social/clans">Browse clans</Link>}
      {scope==='clan' && <button className={controls.primary} onClick={rejoin}>Join again</button>}
      <Link className={controls.secondary} to="/rooms" replace>All rooms</Link>
    </> : <p role="status">Joining with your microphone off…</p>}</div>
  </main>
  const seatMuted=!!me.seat && view.mutedSeats.includes(me.seat)
  const open=!seatMuted && sound.open.includes(view.session)
  const hosting=view.host===owner
  const clan=scope==='clan'
  const hostSeat=view.members.find(m=>m.leader)?.seat
  const adminSeat=view.members.find(m=>m.moderator && !m.leader)?.seat
  const crownSeat=clan?9:hostSeat===8 || adminSeat===7 ? 8 : 7
  const manageRoom=()=>{room.setError('');showControls(true)}
  return <main className={s.page}>
    <RoomHeader hosting={view.host===owner} leave={room.leave}/>
    <section aria-label="Speaker seats" className={s.stage} style={art(clan?view.style:1)}>
      <div className={s.banner}>
        <img width="44" height="44" src={emblem(view.emblem,view.name)} alt=""/>
        <div><h2>{view.name}</h2><span>{clan?halls[view.style]+' · Members only':view.visibility==='private'?(view.hasPin?'Private · PIN':'Invite only'):'Public · Rank D+'}</span></div>
        <div className={s.actions}>
          <button className={s.count} onClick={()=>showRoster(true)} aria-label="Show room members">{view.members.length} here</button>
          {hosting && view.visibility==='private' && <button aria-label="Invite hunters" onClick={()=>showInvite(true)}>
            <UserPlus size={18}/></button>}
          {!clan && me.moderator && <button aria-label="Room controls" onClick={manageRoom}><Settings2 size={19}/></button>}
        </div>
      </div>
      <div className={s.seats} data-clan={clan}>
        {(clan?clanSeats:personalSeats).map(i=>{
          const main=i>(clan?8:6)
          const restricted=main && (clan?(i===9?!me.leader:!me.vicePresident):!me.moderator)
          const off=view.mutedSeats.includes(i)
          const member=view.members.find(m=>m.seat===i)
          const mine=member?.id===owner
          const speaking=!off && member && sound.speaking.includes(member.session)
          const muted=member && room.muted.has(member.id)
          const label=mine?'You':member?.name
          const active=!off && member && sound.open.includes(member.session)
          const place=seatName(i,clan).toLowerCase()
          const title=clan?(i===9?'President':'Vice president'):(i===crownSeat?'Host':'Admin')
          const crown=member?member.leader:i===crownSeat
          const deputy=clan?member?.vicePresident:member?.moderator
          const state=off?'seat muted':speaking?'speaking':active?'mic on':'muted'
          return <button key={i} className={s.seat} data-main={main} data-open={!member} data-speaking={!!speaking}
            data-muted={off} data-role={crown?'owner':deputy?'admin':undefined}
            disabled={(!member && (restricted||view.silenced||busy))||(mine&&busy)}
            aria-label={member?label+', '+place+', '+state+(mine?(hosting?', room controls':', step down'):', controls'):
              (restricted?'Reserved ':me.seat?'Move to ':'Take ')+place+(off?', seat muted':'')}
            onClick={()=>{
              if(!member)void act('seat',{seat:i})
              else if(!mine)choose(member)
              else if(hosting)manageRoom()
              else void act('step')
            }}>
            <span className={s.face}>
              {member?<Portrait person={member} size={main?76:46}/>:
                restricted?<LockKeyhole size={20}/>:<Plus size={main?25:21}/>}
              {(member||off) && <span className={s.badge}>{off?<MicOff/>:muted?<VolumeX/>:speaking?<AudioLines/>:active?<Mic/>:<MicOff/>}</span>}
              {(main||crown||deputy) && <span className={s.role}>
                {crown?<Crown/>:<ShieldCheck/>}
                {clan && member && (crown?'PRES':'VP')}
              </span>}
            </span>
            <span className={s.label}>{member?label:main?title:seatName(i,clan)}</span>
          </button>
        })}
      </div>
    </section>
    <div className={s.floor}>
      <strong>{!me.seat?<><Headphones/>Audience</>:seatMuted?<><MicOff/>Seat muted</>:open?<><AudioLines/>Mic on</>:<><MicOff/>Mic off</>}</strong>
      {!me.seat ? <span>{view.silenced?'Mic paused by moderator':'Pick an open seat to speak'}</span> : <>
        {!hosting && <button onClick={()=>void act('step')} disabled={busy}>Step down</button>}
        <button className={s.mic} data-on={open} onClick={()=>void room.mic()} disabled={seatMuted||(busy&&!open&&!sound.busy)||sound.status!=='ready'}>
          {open?<MicOff/>:<Mic/>}{sound.busy?'Cancel':open?'Mute':'Unmute'}
        </button>
      </>}
    </div>
    {sound.status==='connecting' ? <p className={s.notice} role="status">Connecting audio…</p> :
      sound.status==='offline' ? <button className={s.notice} onClick={room.retryAudio}>Voice unavailable · Retry audio</button> :
      sound.needsTap && <button className={s.notice} onClick={room.play}>Tap to hear the room</button>}
    {room.error && !choice && !manage && <p className={s.notice} role="alert">{room.error}</p>}
    <RoomChat room={room} me={me} choose={choose}/>
    {roster && <Popup title="In the room" icon={<Users/>} onClose={()=>showRoster(false)}>
      <div className={controls.choices}>
        {view.members.map(m=><button key={m.session} disabled={m.id===me.id} onClick={()=>choose(m)}>
          <Portrait person={m} size={36}/><strong>{m.id===me.id?'You':m.name}
          <small>{m.seat?seatName(m.seat,clan):'Audience'}
            {clan && (!m.seat || m.seat<=8) && (m.leader?' · President':m.vicePresident?' · Vice president':'')}
            {clan && !m.leader && m.moderator && ' · Moderator'}
            {!clan && (m.leader?' · Host':m.moderator?' · Admin':'')}</small></strong>
          {m.leader?<Crown size={18}/>:m.moderator||m.vicePresident?<ShieldCheck size={18}/>:null}
          {m.id!==me.id && <ChevronRight size={18}/>}
        </button>)}
      </div>
    </Popup>}
    {manage && me.moderator && !clan && <RoomControls room={room} me={me} close={()=>showControls(false)}/>}
    {invite && <InviteHunters owner={owner} session={view.session} close={()=>showInvite(false)}/>}
    {choice && <MemberMenu room={room} selection={choice} me={me} close={()=>setChoice(undefined)}/>}
  </main>
}

export function HunterRooms(){
  const owner=useAuthStore(state=>state.currentUser?.id)??''
  const {scope}=useParams()
  const {state}=useLocation()
  const session=scope==='personal' && typeof state?.session==='string'?state.session:undefined
  const [attempt,retry]=useState(0)
  const unlocked=readProgression().rank!=='E'
  if(unlocked && (scope==='clan'||(scope==='personal' && session))) {
    return <Session key={owner+scope+attempt} owner={owner} scope={scope} session={session} rejoin={()=>retry(n=>n+1)}/>
  }
  return <Hub>
    <section className={s.directory}>
      <h1>Voice Rooms</h1>
      {unlocked ? <RoomDirectory key={owner} owner={owner}/> : <>
        <div className={s.listing} style={art(1)}>
          <span><Headphones size={17}/>Unlocks at Rank D</span>
          <strong>Live hunter rooms</strong>
          <span>Listen, take a seat or join the chat.</span>
        </div>
        <p>Join other hunters for free, enter your clan room or buy a room to host your own conversations.</p>
        <Link className={s.unlock} to="/arena?mode=rank">Earn Rank D to join Voice Rooms <ArrowRight size={17}/></Link>
      </>}
    </section>
  </Hub>
}
