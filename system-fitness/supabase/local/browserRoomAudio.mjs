// Vite loads this adapter only for "demo:rooms". One other test browser can
// join. Negotiate once with a silent sender so muting never requires a new call.
import { getSupabaseBrowserClient } from '../../src/lib/supabase'
import { voiceAccess } from '../../src/services/hunterRooms'

export class RoomAudio {
  constructor(link, notify) {
    this.link = link
    this.notify = notify
    this.audio = new Audio()
    this.busy = this.closed = this.needsTap = false
    this.attempt = 0
  }

  connect() {
    if (!window.RTCPeerConnection) throw Error('WebRTC unavailable')
    this.timer = setInterval(() => this.reconcile(), 750)
    this.emit()
  }

  emit() {
    if (this.closed) return
    const open = []
    if (this.mic) open.push(this.link.session)
    this.audio.muted = !this.peer?.seat || this.muted || !this.remoteMic
    if (!this.audio.muted) open.push(this.peer.session)
    const sources = this.pc?.getReceivers()[0]?.getSynchronizationSources?.() ?? []
    const speaking = !this.audio.muted && sources.some(s => s.audioLevel > 0.02) ? [this.peer.session] : []
    this.notify({status:'ready', open, speaking, busy:this.busy, needsTap:this.needsTap})
  }

  update(members, muted) {
    this.seated = !!members.find(m => m.session === this.link.session)?.seat
    if (!this.seated && (this.mic || this.busy)) this.mute()
    const peer = members.find(m => m.session !== this.link.session)
    if (this.peer?.session !== peer?.session) this.disconnect()
    this.peer = peer
    this.muted = muted.has(peer?.id)
    this.emit()
    this.reconcile()
  }

  async startPlayback() {
    await this.audio.play()
    this.needsTap = false
    this.emit()
  }

  async reconcile() {
    if (this.closed || !this.peer || this.syncing) return
    this.syncing = true
    const peer = this.peer.session
    const caller = this.link.session < peer
    const pc = this.pc ??= new RTCPeerConnection({iceServers:[]})
    try {
      pc.ontrack = ({track}) => {
        if (this.pc !== pc) return
        this.audio.srcObject = new MediaStream([track])
        this.startPlayback().catch(() => {
          if (this.pc === pc) { this.needsTap = true; this.emit() }
        })
      }
      if (caller && !pc.localDescription) {
        this.sender = pc.addTransceiver('audio',{direction:'sendrecv'}).sender
        if (this.mic) await this.sender.replaceTrack(this.mic)
        await pc.setLocalDescription()
      }
      // Send a complete description, including local candidates, in one request.
      const {data,error} = await getSupabaseBrowserClient().functions.invoke('hunter-voice',{
        body:{...this.link, action:'exchange', peer, mic:!!this.mic,
          description:pc.iceGatheringState === 'complete' ? pc.localDescription : null},
        signal:AbortSignal.timeout(5000),
      })
      if (this.pc !== pc) return
      if (error || !data) throw Error('Room unavailable')
      if (data.left) { this.disconnect(); this.peer = undefined; this.emit(); return }
      if (!data.seated && this.mic) this.mute()
      if (data.description && !pc.remoteDescription) {
        await pc.setRemoteDescription(data.description)
        if (this.pc !== pc) return
        if (!caller) {
          const audio = pc.getTransceivers()[0]
          audio.direction = 'sendrecv'
          this.sender = audio.sender
          if (this.mic) await this.sender.replaceTrack(this.mic)
          await pc.setLocalDescription()
        }
      }
      if (this.pc !== pc) return
      if (pc.connectionState === 'failed') throw Error('Audio connection failed')
      this.remoteMic = data.mic
      this.emit()
    } catch {
      if (this.pc !== pc) return
      this.close()
      this.notify({status:'offline', open:[], speaking:[], busy:false, needsTap:false})
    } finally { this.syncing = false }
  }

  async unmute() {
    if (this.closed || this.busy || this.mic || !this.seated) return
    const attempt = ++this.attempt
    this.busy = true
    this.emit()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:true})
      const [track] = stream.getAudioTracks()
      if (attempt !== this.attempt) { track.stop(); return }
      this.pending = track
      track.onended = () => { if (attempt === this.attempt) this.mute() }
      await voiceAccess(this.link,'publish')
      if (attempt !== this.attempt) return
      this.mic = track
      this.pending = undefined
      await this.sender?.replaceTrack(track)
      this.busy = false
      this.emit()
    } catch {
      if (attempt !== this.attempt) return
      this.mute()
      throw Error('Check microphone permission and your seat, then try again.')
    }
  }

  mute() {
    this.attempt++
    this.busy = false
    this.pending?.stop()
    this.mic?.stop()
    this.pending = this.mic = undefined
    this.sender?.replaceTrack(null).catch(() => {})
    this.emit()
  }

  disconnect() {
    this.pc?.close()
    this.pc = this.sender = undefined
    this.audio.pause()
    this.audio.srcObject = null
    this.remoteMic = this.needsTap = false
  }

  close() {
    this.closed = true
    clearInterval(this.timer)
    this.mute()
    this.disconnect()
  }
}
