import { beforeEach, expect, it, vi } from 'vitest'
import { RoomAudio } from '../services/roomAudio'
import type { RoomMember } from '../services/hunterRooms'

const mock=vi.hoisted(()=>({
  access:vi.fn(),capture:vi.fn(),publish:vi.fn(),unpublish:vi.fn(),disconnect:vi.fn(),
  permission:vi.fn(),remote:new Map(),listeners:new Map(),
}))
vi.mock('../services/hunterRooms',()=>({voiceAccess:mock.access}))
vi.mock('livekit-client',()=>({
  createLocalAudioTrack:mock.capture,Track:{Source:{Microphone:'mic'}},
  RoomEvent:new Proxy({},{get:(_,name)=>name}),
  Room:class {
    localParticipant={publishTrack:mock.publish,unpublishTrack:mock.unpublish,
      permissions:{canPublish:true},setTrackSubscriptionPermissions:mock.permission}
    activeSpeakers=[]
    remoteParticipants=mock.remote
    canPlaybackAudio=true
    on(name:string,fn:unknown){mock.listeners.set(name,fn);return this}
    connect=vi.fn().mockResolvedValue(undefined)
    disconnect=mock.disconnect
  },
}))
const link={owner:'user',session:'one',scope:'personal'} as const
const me={session:'one',id:'user',seat:1} as RoomMember
const listener={...me,seat:null}
const mic=()=>({stop:vi.fn(),mediaStreamTrack:{onended:null}})
async function connect(){
  const state=vi.fn()
  const room=new RoomAudio(link,state)
  await room.connect('wss://example.test','test')
  return {room,state}
}
beforeEach(()=>{
  mock.remote.clear();mock.listeners.clear()
  vi.resetAllMocks()
  for (const fn of [mock.access,mock.unpublish,mock.disconnect,mock.publish])fn.mockResolvedValue({})
})
it('never captures on join, requires a seat and stops capture on demotion',async()=>{
  const {room,state}=await connect()
  room.update([listener],new Set())
  await room.unmute()
  expect(mock.capture).not.toHaveBeenCalled()
  room.update([me],new Set())
  const track=mic()
  mock.capture.mockResolvedValue(track)
  await room.unmute()
  expect(mock.access).toHaveBeenCalledWith(link,'publish')
  expect(mock.publish).toHaveBeenCalledWith(track,{source:'mic'})
  expect(state.mock.lastCall?.[0].open).toEqual(['one'])
  room.update([listener],new Set())
  expect(track.stop).toHaveBeenCalledOnce()
  expect(mock.unpublish).toHaveBeenCalledWith(track)
  expect(state.mock.lastCall?.[0].open).toEqual([])
  room.close()
})
it('discards late microphone permission, and releases tracks when publishing is denied',async()=>{
  const {room}=await connect()
  room.update([me],new Set())
  const track=mic()
  mock.capture.mockResolvedValueOnce(track)
  mock.access.mockRejectedValueOnce(Error('no longer seated'))
  await expect(room.unmute()).rejects.toThrow(/Mic unavailable/)
  expect(track.stop).toHaveBeenCalledOnce()
  const late=mic()
  mock.capture.mockResolvedValueOnce(late)
  const request=room.unmute()
  room.close()
  await request
  expect(late.stop).toHaveBeenCalledOnce()
  expect(mock.publish).not.toHaveBeenCalled()
  expect(mock.disconnect).toHaveBeenCalledOnce()
})
it('receives only approved speakers and detaches audio on local mute, eviction or exit',async()=>{
  const {room}=await connect()
  const peer={...me,session:'two',seat:2,id:'peer'}
  const audio=document.createElement('audio')
  audio.pause=vi.fn()
  const track={attach:vi.fn(()=>audio),detach:vi.fn()}
  const pub={isDesired:false,setSubscribed:vi.fn(),track,source:'mic'}
  mock.remote.set('two',{identity:'two',audioTrackPublications:new Map([['mic',pub]])})
  room.update([me],new Set())
  expect(track.attach).not.toHaveBeenCalled()
  room.update([me,peer],new Set())
  expect(pub.setSubscribed).toHaveBeenCalledWith(true)
  expect(document.body.contains(audio)).toBe(true)
  room.update([me,peer],new Set(['peer']))
  expect(document.body.contains(audio)).toBe(false)
  room.update([me,peer],new Set())
  room.update([me],new Set())
  expect(mock.permission.mock.lastCall).toEqual([false,[{participantIdentity:'one',allowAll:true}]])
  expect(document.body.contains(audio)).toBe(false)
  room.update([me,peer],new Set())
  room.close()
  expect(track.detach).toHaveBeenCalledTimes(3)
})
