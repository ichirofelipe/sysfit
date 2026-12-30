import { useCallback, useEffect, useRef, useState } from 'react'
import { hunterRoom, voiceAccess, type RoomAction, type RoomView, type Scope } from '../../services/hunterRooms'
import type { AudioState, RoomAudio } from '../../services/roomAudio'

const initial: AudioState = { status:'connecting',speaking:[],open:[],needsTap:false,busy:false }

export function useHunterRoom(owner: string, scope: Scope) {
  const [view,setView] = useState<RoomView>()
  const [ended,setEnded] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [sound,setSound] = useState(initial)
  const [retry,reset] = useState(0)
  const [muted,setMuted] = useState(new Set<string>())
  const audio = useRef<RoomAudio | null>(null)
  const revision = useRef(0)
  const writing = useRef(false)
  const last = useRef(0)
  const session = view?.session

  useEffect(()=>{
    let active = true
    let current: string | undefined
    let reading = false
    last.current = performance.now()
    const leave = (session: string) => {
      void hunterRoom({owner,session,action:'leave'}).catch(()=>{})
    }
    function stop(reason?: string) {
      if (!active) return
      active = false
      revision.current++
      audio.current?.close()
      if (current) leave(current)
      if (reason) { setEnded(reason); setView(undefined) }
    }
    async function refresh() {
      if (!active || writing.current || reading) return
      const request = ++revision.current
      reading = true
      try {
        const data = await hunterRoom({owner,scope,session:current,action:current?'view':'join'})
        if (!active) { if (!current) leave(data.session); return }
        if (request!==revision.current) return
        current = data.session
        last.current = performance.now()
        setView(data)
      } catch (e) {
        if (request===revision.current) stop((e as Error).message)
      } finally { reading = false }
    }
    // Deferring the join avoids a duplicate session on React's development remount.
    void Promise.resolve().then(refresh)
    const timer = window.setInterval(()=>{
      if (!active) return
      if (performance.now()-last.current>24000) {
        stop('Lost connection to the room. Join again.')
      } else void refresh()
    },3000)
    const background = () => { if (document.hidden) stop('You left the room when SYSFIT went into the background.') }
    const pageExit = () => stop('Room session ended. Join again.')
    const block = () => stop('Block settings changed. Join again to refresh room access.')
    window.addEventListener('pagehide',pageExit)
    window.addEventListener('sysfit:blocks',block)
    document.addEventListener('visibilitychange',background)
    return ()=>{
      stop()
      clearInterval(timer)
      window.removeEventListener('pagehide',pageExit)
      window.removeEventListener('sysfit:blocks',block)
      document.removeEventListener('visibilitychange',background)
    }
  },[owner,scope])

  useEffect(()=>{
    if (!session) return
    let active = true
    const link = {owner,scope,session}
    async function start() {
      try {
        const {url,token} = await voiceAccess(link,'connect')
        if (!url || !token) throw Error()
        const { RoomAudio } = await import('../../services/roomAudio')
        if (!active) return
        const controller = new RoomAudio(link,state=>{if(active)setSound(state)})
        audio.current = controller
        await controller.connect(url,token)
      } catch {
        if (!active) return
        audio.current?.close()
        setSound({...initial,status:'offline'})
      }
    }
    void start()
    const check = window.setInterval(()=>audio.current?.reconcile(),15000)
    return ()=>{
      active = false
      clearInterval(check)
      audio.current?.close()
      audio.current = null
    }
  },[owner,scope,session,retry])

  useEffect(()=>{
    if (view && sound.status==='ready') audio.current?.update(view.members,muted)
  },[view,muted,sound.status])

  const act = useCallback(async (action: RoomAction, params: {
    seat?:number; text?:string; target?:string; message?:string; reason?:string
  }={}) => {
    if (!session || writing.current) return false
    if (action==='step' || action==='seat') audio.current?.mute()
    const request = ++revision.current
    writing.current=true
    setBusy(true)
    setError('')
    try {
      const next = await hunterRoom({owner,scope,session,action,...params})
      if (request!==revision.current) return false
      last.current = performance.now()
      setView(next)
      if (action==='remove'||action==='silence'||action==='step') audio.current?.reconcile()
      return true
    } catch(e) {
      if(request===revision.current)setError((e as Error).message)
      return false
    } finally {
      writing.current=false
      setBusy(false)
    }
  },[owner,scope,session])

  const mic = async () => {
    const controller=audio.current
    if (!controller || !session) return
    setError('')
    if (sound.open.includes(session) || sound.busy) controller.mute()
    else try { await controller.unmute() } catch(e) { setError((e as Error).message) }
  }
  const toggleMute = (id:string) => setMuted(old=>{
    const next=new Set(old)
    if(next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  return {
    view,ended,error,setError,busy,act,sound,muted,toggleMute,mic,
    retryAudio:()=>{setSound(initial);reset(n=>n+1)},
    play:()=>void audio.current?.startPlayback().catch(()=>setError('Tap to enable audio again.')),
  }
}
