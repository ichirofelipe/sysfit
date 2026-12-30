import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk'

// Used by the hosted function and the loopback demo. Never trust a client room name,
// participant identity, or requested permissions. All three come from hunter_room.
export async function voiceRequest(input, readGrant, config, client = undefined) {
  const { action, scope, owner, session } = input
  if (!['connect', 'listen', 'publish', 'sync'].includes(action)) throw Error('Unknown voice action')
  const grant = () => readGrant({ action: 'voice', scope, owner, session })
  const access = await grant()
  const { room, identity } = access
  const { url, apiKey, secret } = config
  if (!url || !apiKey || !secret) return { unavailable: true }
  if (action === 'connect') {
    // A captured or delayed join token cannot hear or send anything. Enable
    // subscription only after verifying the session again on the live connection.
    const token = new AccessToken(apiKey, secret, { identity, ttl: 45 })
    token.addGrant({ roomJoin: true, room, canSubscribe: false, canPublish: false,
      canPublishData: false, canUpdateOwnMetadata: false })
    return { url, token: await token.toJwt() }
  }

  const server = client ?? new RoomServiceClient(url.replace(/^ws/, 'http'), apiKey, secret, { requestTimeout: 5 })
  const permission = canPublish => ({
    canSubscribe: true, canPublish, canPublishData: false, canUpdateMetadata: false,
    canPublishSources: canPublish ? [TrackSource.MICROPHONE] : [],
  })
  if (action === 'sync') {
    const peers = await server.listParticipants(room)
    // Read after listing so a late join isn't evicted by a stale roster.
    const { participants } = await grant()
    await Promise.all(peers.map(peer => {
      if (!Object.hasOwn(participants, peer.identity)) {
        return server.removeParticipant(room, peer.identity)
      }
      if (peer.permission?.canPublish && !participants[peer.identity]) {
        return server.updateParticipant(room, peer.identity, { permission: permission(false) })
      }
    }))
  } else {
    const speak = action === 'publish'
    if (speak && !access.seat) throw Error('Take a seat first')
    await server.updateParticipant(room, identity, { permission: permission(speak) })
    // A concurrent leave, moderator action or account switch wins.
    try {
      const current = await grant()
      if (speak && !current.seat) throw Error('Seat released')
    } catch (error) {
      await server.removeParticipant(room, identity)
      throw error
    }
  }
  return { ok: true }
}
