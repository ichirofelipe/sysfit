import { voiceRequest } from './voice.mjs'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  const authorization = request.headers.get('authorization')
  if (request.method !== 'POST' || !authorization?.startsWith('Bearer ')) {
    return new Response(null, { status: 401, headers })
  }
  try {
    const readGrant = async (payload: unknown) => {
      const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/hunter_room', {
        method: 'POST',
        headers: { authorization, apikey: Deno.env.get('SUPABASE_ANON_KEY')!, 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload }),
      })
      if (!response.ok) throw Error('Room access denied')
      return response.json()
    }
    const result = await voiceRequest(await request.json(), readGrant, {
      url: Deno.env.get('LIVEKIT_URL'),
      apiKey: Deno.env.get('LIVEKIT_API_KEY'),
      secret: Deno.env.get('LIVEKIT_API_SECRET'),
    })
    return Response.json(result, { headers })
  } catch {
    return Response.json({ error: 'Voice session unavailable.' }, { status: 403, headers })
  }
})
