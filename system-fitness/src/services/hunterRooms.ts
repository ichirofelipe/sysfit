import type { Rank } from '../domain/types'
import { getSupabaseBrowserClient } from '../lib/supabase'

export const halls = ['Outpost','Sky Citadel','Shadow Keep','Solar Court']
export const hallArt = (style: number) => '/arena/gate-' + (['daily','A','SS','SSS'][style] ?? 'daily') + '.webp'
export type Scope = 'public' | 'clan'
export type RoomLink = { owner: string; scope: Scope; session: string }
export type RoomMember = {
  id: string; name: string; rank: Rank | null; avatar: string | null; session: string
  seat: number | null; moderator: boolean; leader: boolean
}
export type RoomMessage = { id: string; author: string; name: string; text: string }
export type RoomView = {
  name: string; scope: Scope; style: number; emblem: number | null; session: string
  members: RoomMember[]; messages: RoomMessage[]; silenced: boolean
}
export type Directory = {
  public: number
  clan: { name: string; count: number; style: number; emblem: number | null } | null
}
export type RoomAction = 'seat' | 'step' | 'send' | 'delete' | 'report' | 'silence' | 'remove' | 'appoint' | 'dismiss'
type Request = {
  owner: string; scope?: Scope; session?: string
  action: RoomAction | 'join' | 'view' | 'list' | 'leave'
  target?: string; message?: string; text?: string; seat?: number; reason?: string
}

export async function hunterRoom<T = RoomView>(payload: Request): Promise<T> {
  const { data, error } = await getSupabaseBrowserClient().rpc('hunter_room', { payload })
    .abortSignal(AbortSignal.timeout(10000))
  if (error?.code === 'PGRST202') throw Error('Hunter Rooms needs the Phase 84 database update.')
  if (error || !data) throw Error(error?.code === 'P0001' ? error.message : 'Room unavailable. Check your connection and retry.')
  return data as T
}

export async function voiceAccess(link: RoomLink, action: 'connect' | 'publish' | 'listen' | 'sync') {
  const { data, error } = await getSupabaseBrowserClient().functions.invoke('hunter-voice', {
    body: { ...link, action }, signal: AbortSignal.timeout(12000),
  })
  if (error || !data || data.unavailable) throw Error('Voice unavailable. Text chat still works.')
  return data as { url?: string; token?: string; ok?: boolean }
}
