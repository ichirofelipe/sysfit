import { Room, RoomEvent, Track, createLocalAudioTrack, type LocalAudioTrack, type RemoteTrack } from 'livekit-client'
import { voiceAccess, type RoomLink, type RoomMember } from './hunterRooms'

export type AudioState = {
  status: 'connecting' | 'ready' | 'offline'
  speaking: string[]
  open: string[]
  needsTap: boolean
  busy: boolean
}
export const silent: AudioState = { status:'connecting', speaking:[], open:[], needsTap:false, busy:false }

// Each controller belongs to exactly one server-issued presence. A late permission
// prompt must never publish into a replacement session or restart a muted mic.
export class RoomAudio {
  private room = new Room({ disconnectOnPageLeave: true })
  private link: RoomLink
  private notify: (state: AudioState) => void
  private members: RoomMember[] = []
  private muted = new Set<string>()
  private elements = new Map<RemoteTrack, HTMLMediaElement>()
  private mic?: LocalAudioTrack
  private generation = 0
  private busy = false
  private closed = false
  private ready = false
  private peerKey = ''
  private syncing = false

  constructor(link: RoomLink, notify: (state: AudioState) => void) {
    this.link = link
    this.notify = notify
  }

  private emit = () => {
    if (this.closed || !this.ready) return
    const open = this.members.filter(m => m.seat && !this.muted.has(m.id) &&
      (m.session === this.link.session ? !!this.mic && !this.busy : this.room.remoteParticipants.get(m.session)?.isMicrophoneEnabled))
      .map(m => m.session)
    this.notify({
      status:'ready', busy:this.busy, open, needsTap:!this.room.canPlaybackAudio,
      speaking:this.room.activeSpeakers.map(p=>p.identity).filter(id=>open.includes(id)),
    })
  }

  private detach = (track: RemoteTrack) => {
    const el = this.elements.get(track)
    if (el) {
      el.pause()
      track.detach(el)
      el.remove()
      this.elements.delete(track)
    }
  }

  private subscriptions = () => {
    if (!this.ready || this.closed) return
    const allowed = this.members.map(m => m.session).sort()
    const key = allowed.join(',')
    if (key !== this.peerKey) {
      this.peerKey = key
      this.room.localParticipant.setTrackSubscriptionPermissions(false,
        allowed.map(participantIdentity => ({ participantIdentity, allowAll:true })))
    }
    for (const p of this.room.remoteParticipants.values()) {
      const member = this.members.find(m => m.session === p.identity)
      for (const pub of p.audioTrackPublications.values()) {
        const listen = !!member?.seat && !this.muted.has(member.id) && pub.source === Track.Source.Microphone
        if (listen !== pub.isDesired) pub.setSubscribed(listen)
        if (!pub.track) continue
        if (!listen) this.detach(pub.track)
        else if (!this.elements.has(pub.track)) {
          const el = pub.track.attach()
          this.elements.set(pub.track,el)
          document.body.append(el)
        }
      }
    }
    this.emit()
  }

  async connect(url: string, token: string) {
    const room = this.room
    room.on(RoomEvent.TrackPublished,this.subscriptions)
      .on(RoomEvent.TrackSubscribed,this.subscriptions)
      .on(RoomEvent.TrackUnsubscribed,this.detach)
      .on(RoomEvent.TrackMuted,this.emit).on(RoomEvent.TrackUnmuted,this.emit)
      .on(RoomEvent.AudioPlaybackStatusChanged,this.emit)
      .on(RoomEvent.ActiveSpeakersChanged,this.emit)
      .on(RoomEvent.LocalTrackUnpublished,pub=>{ if (pub.track && this.mic === pub.track) this.mute() })
      .on(RoomEvent.Reconnecting,()=>this.mute())
      .on(RoomEvent.Reconnected,()=>{ this.peerKey=''; this.subscriptions() })
      .on(RoomEvent.Disconnected,()=>{
        if (!this.closed) {
          this.close()
          this.notify({ ...silent,status:'offline' })
        }
      })
    await room.connect(url,token,{ autoSubscribe:false })
    if (this.closed) { await room.disconnect(); return }
    await voiceAccess(this.link,'listen')
    if (this.closed) return
    this.ready = true
    this.subscriptions()
    this.reconcile()
  }

  // Remove expired sessions and revoke microphone grants after demotion. Also
  // enforce the current roster locally while the media server catches up.
  reconcile() {
    if (this.syncing || !this.ready || this.closed) return
    this.syncing = true
    void voiceAccess(this.link,'sync').catch(()=>{}).finally(()=>{ this.syncing=false })
  }

  update(members: RoomMember[], muted: Set<string>) {
    const mine = members.find(m=>m.session===this.link.session)
    if (!mine?.seat && (this.mic || this.busy)) this.mute()
    const revoked = this.members.some(old => !members.some(m=>m.session===old.session && (!old.seat || m.seat)))
    this.members = members
    this.muted = muted
    this.subscriptions()
    if (revoked) this.reconcile()
  }

  async startPlayback() {
    await this.room.startAudio()
    this.emit()
  }

  async unmute() {
    if (this.closed || !this.ready || this.busy || this.mic ||
        !this.members.some(m=>m.session===this.link.session && m.seat)) return
    const attempt = ++this.generation
    this.busy = true
    this.emit()
    try {
      const mic = await createLocalAudioTrack({ echoCancellation:true, noiseSuppression:true, autoGainControl:true })
      if (this.closed || attempt!==this.generation) { mic.stop(); return }
      this.mic = mic
      mic.mediaStreamTrack.onended = () => { if (this.mic===mic) this.mute() }
      await voiceAccess(this.link,'publish')
      // Permission events travel separately from the server API response.
      for(let i=0; i<40 && !this.room.localParticipant.permissions?.canPublish; i++) {
        if (attempt!==this.generation) return
        await new Promise(resolve=>setTimeout(resolve,50))
      }
      if (attempt!==this.generation || this.closed) return
      await this.room.localParticipant.publishTrack(mic,{ source:Track.Source.Microphone })
      if (attempt!==this.generation) await this.room.localParticipant.unpublishTrack(mic)
    } catch {
      if (attempt!==this.generation) return
      this.mute()
      throw Error('Mic unavailable. Check microphone permission and your seat, then retry.')
    } finally {
      if (attempt===this.generation) { this.busy=false;this.emit() }
    }
  }

  mute() {
    this.generation++
    this.busy = false
    const mic = this.mic
    this.mic = undefined
    if (mic) {
      mic.stop()
      void this.room.localParticipant.unpublishTrack(mic).catch(()=>{})
    }
    this.emit()
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.mute()
    for (const track of this.elements.keys()) this.detach(track)
    void this.room.disconnect().catch(()=>{})
  }
}
