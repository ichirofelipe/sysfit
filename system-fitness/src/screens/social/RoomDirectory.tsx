import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, AudioLines, Check, ChevronRight, Coins, Globe2, Headphones, LockKeyhole, Mail, Mic, Plus, RefreshCw, Shield, UserPlus } from 'lucide-react'
import { Popup } from '../../components/Popup/Popup'
import controls from '../../components/Popup/Controls.module.css'
import { hallArt, hunterRoom, type Directory, type InviteContact, type Listing } from '../../services/hunterRooms'
import { syncSupabasePlayerCompatibilityState } from '../../services/supabasePlayerState'
import s from './HunterRooms.module.css'

type Prompt = 'buy' | 'private' | Listing

export function RoomPin({value,change}:{value:string; change:(pin:string)=>void}) {
  return <label className={s.pin}>4-digit PIN
    <input data-focus type="password" inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}"
      placeholder="••••" value={value} onChange={e=>change(e.target.value.replace(/\D/g,''))}/>
  </label>
}

export function RoomDirectory({owner}:{owner:string}) {
  const navigate=useNavigate()
  const [data,setData]=useState<Directory>()
  const [prompt,setPrompt]=useState<Prompt>()
  const [pin,setPin]=useState('')
  const [inviteOnly,setInviteOnly]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [loadError,setLoadError]=useState('')
  const [revision,reload]=useState(0)
  const requests=useRef({id:0})
  const writing=useRef(false)

  useEffect(()=>{
    const current=requests.current
    let reading=false
    async function refresh() {
      if(reading || writing.current || document.hidden)return
      reading=true
      const id=++current.id
      try {
        const next=await hunterRoom<Directory>({owner,action:'list'})
        if(id!==current.id)return
        setData(next)
        setLoadError('')
      } catch(e) { if(id===current.id)setLoadError((e as Error).message) }
      finally {reading=false}
    }
    void refresh()
    const timer=setInterval(refresh,6000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      current.id++
      clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[owner,revision])

  function show(next?:Prompt) {
    if(writing.current)return
    setPin('')
    setInviteOnly(false)
    setError('')
    setPrompt(next)
  }

  async function submit(choice:Prompt|'public') {
    if(!data || writing.current)return
    writing.current=true
    setBusy(true)
    setError('')
    const id=++requests.current.id
    try {
      if(choice==='buy'){
        const receipt=await hunterRoom<{owned:boolean;balance:number}>({owner,action:'buy',price:data.price})
        if(id!==requests.current.id)return
        setData({...data,...receipt})
        setPrompt(undefined)
        void syncSupabasePlayerCompatibilityState(owner).catch(()=>{})
        return
      }
      const entry=typeof choice==='object' ? {action:'join' as const,host:choice.host,pin:pin||undefined} :
        {action:'start' as const,visibility:choice,pin:choice==='private' && !inviteOnly?pin:undefined}
      const {session}=await hunterRoom({owner,scope:'personal',...entry})
      if(id!==requests.current.id || document.hidden){
        void hunterRoom({owner,action:'leave',session}).catch(()=>{})
        return
      }
      // Keep PINs out of the URL, history and local storage.
      navigate('/rooms/personal',{replace:true,state:{session}})
    } catch(e) {
      if(id===requests.current.id)setError((e as Error).message)
    } finally {
      writing.current=false
      if(id===requests.current.id)setBusy(false)
    }
  }

  if(!data)return loadError?<><p role="alert">{loadError}</p><button onClick={()=>reload(n=>n+1)}>Try again</button></>:
    <p role="status">Checking rooms…</p>

  const {rooms,clan,owned,price,balance}=data
  const enough=balance>=price
  const canSubmit=prompt==='buy'?enough:pin.length===4 || (prompt==='private' && inviteOnly)
  return <>
    <section className={s.hostCard} style={{'--scene':'url('+hallArt(1)+')'} as CSSProperties}>
      <div className={s.line}><h2>My room</h2>
        {owned?<span className={s.unlocked}><Check size={15}/>Owned</span>:
          <span className={s.gold}><Coins size={16}/>{balance.toLocaleString()} Gold</span>}
      </div>
      {!owned ? <>
        <p>Host public or private rooms. Pay once, open anytime.</p>
        <button className={s.unlock} onClick={()=>show('buy')} disabled={busy}><Plus size={17}/>Buy room · {price} Gold</button>
      </> : data.hosting ? <p>Your room is live. Leave the other session before starting again.</p> : <>
        <p>You start seated with your mic off. Leaving ends the room for everyone.</p>
        <div className={s.starts}>
          <button className={s.unlock} disabled={busy} onClick={()=>void submit('public')}><Globe2 size={16}/>Start public</button>
          <button disabled={busy} onClick={()=>show('private')}><LockKeyhole size={16}/>Start private</button>
        </div>
      </>}
    </section>
    {clan ? <Link className={s.roomRow} to="/rooms/clan" replace>
      <span className={s.roomMark}><Shield size={21}/></span>
      <span><strong>{clan.name}</strong><small>Clan only · 10 speaker seats</small></span>
      <span className={s.counts}>{clan.count}/30</span><ChevronRight size={17}/>
    </Link> : <Link to="/social/clans"><Shield size={16}/>Find a clan <ArrowRight size={15}/></Link>}
    <section>
      <div className={s.line}>
        <h2>Live rooms</h2>
        <button aria-label="Refresh rooms" className={s.refresh} disabled={busy} onClick={()=>reload(n=>n+1)}><RefreshCw size={17}/></button>
      </div>
      {loadError && <p role="alert">{loadError}</p>}
      {!prompt && error && <p role="alert">{error}</p>}
      {!rooms.length && !loadError && <div className={s.empty}>
        <Headphones size={24}/><strong>No hunters hosting yet</strong>
        <p>Live rooms and your invitations will appear here.</p>
      </div>}
      <div className={s.liveList}>
        {rooms.map(room=><button key={room.host} disabled={busy || room.count>=30} className={s.roomRow}
          onClick={()=>room.private && !room.invited?show(room):void submit(room)}>
          <span className={s.roomMark}>{room.invited?<Mail/>:room.private?<LockKeyhole/>:<AudioLines/>}</span>
          <span><strong>{room.name}’s room</strong>
            <small>{room.invited?'Invited':room.private?'Private · PIN':'Public'} · {room.count}/30 here</small>
          </span>
          <span className={s.counts}>{room.count>=30?'Full':<><Mic size={15}/>{room.speakers}/{6+data.mainSeats}</>}</span>
          <ChevronRight size={17}/>
        </button>)}
      </div>
    </section>
    {prompt && <Popup title={prompt==='buy'?'Buy a Voice Room?':prompt==='private'?'Start private room':prompt.name+'’s room'}
      icon={prompt==='buy'?<Coins/>:<LockKeyhole/>} onClose={()=>show()}>
      <form className={s.roomForm} onSubmit={e=>{e.preventDefault();if(canSubmit)void submit(prompt)}}>
        {prompt==='buy' ? <>
          <p>One permanent room for {price} Gold. Only you can open it. Guests and clan members join for free.</p>
          <strong>{enough?balance.toLocaleString()+' → '+(balance-price).toLocaleString()+' Gold':'You need '+(price-balance)+' more Gold.'}</strong>
        </> : <>
          {prompt==='private' && <div className={controls.presets+' '+s.privacy}>
            <button type="button" aria-pressed={!inviteOnly} onClick={()=>setInviteOnly(false)}>PIN</button>
            <button type="button" aria-pressed={inviteOnly} onClick={()=>{setInviteOnly(true);setPin('')}}>Invite only</button>
          </div>}
          {prompt==='private' && <p>{inviteOnly?'Only invited hunters will see this room. Invite them once you enter.':
            'Hunters will see a locked room. They can join with your PIN or a direct invitation.'}</p>}
          {!inviteOnly && <RoomPin value={pin} change={setPin}/>}
        </>}
        {error && <p role="alert">{error}</p>}
        <div className={controls.actions}>
          <button className={controls.secondary} type="button" disabled={busy} onClick={()=>show()}>Cancel</button>
          <button className={controls.primary} disabled={busy||!canSubmit} type="submit">{busy?'Please wait…':prompt==='buy'?'Confirm · '+price+' Gold':prompt==='private'?'Start room':'Join room'}</button>
        </div>
      </form>
    </Popup>}
  </>
}

export function InviteHunters({owner,session,close}:{owner:string;session:string;close:()=>void}) {
  const [query,setQuery]=useState('')
  const [contacts,setContacts]=useState<InviteContact[]>()
  const [pending,setPending]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    const timer=setTimeout(()=>{
      void hunterRoom<InviteContact[]>({owner,session,scope:'personal',action:'contacts',text:query})
        .then(rows=>{if(active)setContacts(rows)})
        .catch(e=>{if(active)setError(e.message)})
    },200)
    return ()=>{active=false;clearTimeout(timer)}
  },[owner,session,query])
  async function invite(target:string) {
    if(pending)return
    setPending(target)
    setError('')
    try {
      await hunterRoom({owner,session,scope:'personal',action:'invite',target})
      setContacts(rows=>rows?.map(row=>row.id===target?{...row,invited:true}:row))
    } catch(e) {setError((e as Error).message)}
    finally {setPending('')}
  }
  return <Popup icon={<UserPlus/>} title="Invite hunters" onClose={close}>
    <div className={s.roomForm}>
      <p>Invite friends, clanmates or hunters in the directory. They can enter without a PIN from Voice Rooms until you leave.</p>
      <input aria-label="Search hunters" placeholder="Search by hunter name" maxLength={48} value={query}
        onChange={e=>{setQuery(e.target.value);setContacts(undefined);setError('')}}/>
      {error && <p role="alert">{error}</p>}
      {!error && !contacts && <p role="status">Looking for hunters…</p>}
      {contacts?.length===0 && <p>No matching hunters.</p>}
      <div className={controls.choices}>
        {contacts?.map(person=><button disabled={!!pending||person.invited} key={person.id} onClick={()=>void invite(person.id)}>
          <strong>{person.name}<small>#{person.id.slice(0,6)}</small></strong>
          {person.invited?<><Check size={17}/>Invited</>:pending===person.id?'Sending…':'Invite'}
        </button>)}
      </div>
    </div>
  </Popup>
}
