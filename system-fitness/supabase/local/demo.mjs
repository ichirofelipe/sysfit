// Standalone loopback server for disposable test data. Never loaded by the web build.
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createLocalDatabase } from './database.mjs'
import { voiceRequest } from '../functions/hunter-voice/voice.mjs'

const host = '127.0.0.1'
const browserRooms = process.argv.includes('--rooms')
const roomDemo = browserRooms || process.env.SYSFIT_ROOM_DEMO === '1'
const port = Number(process.env.SYSFIT_DEMO_PORT ?? (browserRooms ? 5181 : 5180))
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local demo port')
const origin = `http://${host}:${port}`
const email = 'demo@example.test'
const password = 'Hunter123!'
const db = await createLocalDatabase()
const users = new Map()
const sessions = new Map()

async function register(email, name) {
  const user = { id: randomUUID(), email, role: 'authenticated', aud: 'authenticated',
    created_at: new Date().toISOString(), user_metadata: { full_name: name }, app_metadata: { provider: 'email' } }
  await db.query('insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3)', [user.id,email,user.user_metadata])
  users.set(email,user)
  return user
}

function asUser(user, work) {
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated')
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user.id])
    return work(tx)
  })
}

const hunter = await register(email, 'Demo Hunter')
await asUser(hunter, tx => tx.query('select complete_hunter_onboarding($1)', [{
  name: 'Demo Hunter', age: 26, heightCm: 170, weightKg: 68, sex: 'other',
  bodyProfile: 'balanced', fitnessGoal: 'general', restrictions: [],
}]))
// Fictional activity belongs only to the seeded demo. Signups still start empty.
await db.query(`insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,
  elapsed_seconds,awarded_xp,blocks_done,total_blocks,completion_ratio,sqs,created_at)
  select $1,'general-training',label,workout,'builder',minutes*60,points,5,5,1,quality,
    now()-days_ago*interval '1 day'
  from (values
    (6,'Upper body','upper-body',22,120,85),
    (5,'Lower body','lower-body',35,195,89),
    (4,'Core stability','core-stability',18,105,83),
    (3,'Full body','full-body',30,165,91),
    (2,'Cardio endurance','cardio-endurance',40,225,86),
    (1,'Upper body','upper-body',27,140,90),
    (0,'Full body','full-body',36,210,88)
  ) as demo(days_ago,label,workout,minutes,points,quality)`, [hunter.id])
// Five fictional tests from yesterday leave today's attempts available. Use the
// same rating scale, per-test records and cumulative snapshots as the app.
await db.query(`with tests as (
    select idx, raw, stat, hunter_rating(idx,coalesce(hits,raw),idx=4) as rating,
      hits, now()-interval '1 day'-(5-idx)*interval '3 minutes' as completed
    from (values
      (1,'strength',6,null), (2,'agility',12,5), (3,'endurance',15,null),
      (4,'speed',72,null), (5,'stamina',10,null)
    ) as demo(idx,stat,raw,hits)
  ), snapshots as (
    select *,jsonb_object_agg(stat,rating) over (order by idx) as ratings from tests
  )
  insert into hunter_assessments(hunter,opened,ready,finished,test_index,results,
    rating_version,rating_cap,boxing,measured,scores)
  select $1,completed-interval '1 minute',completed-interval '1 minute',completed,idx,
    array(select case when n=idx then raw end from generate_series(1,5) n),
    case when idx=4 then 4 else 2 end,300,
    case when idx=2 then jsonb_build_object('hits',hits,'misses',3,'ended',raw*1000) end,
    ratings,ratings||jsonb_build_object('discipline',hunter_discipline($1))
  from snapshots`, [hunter.id])
await db.query(`update progression_state set rank='D',level=8, xp=165, coins=1500, streak_days=7,
  strength=(latest.scores->>'strength')::int,speed=(latest.scores->>'speed')::int,
  stamina=(latest.scores->>'stamina')::int,last_calibration_date=latest.finished,
  stat_history=jsonb_build_array(latest.scores||jsonb_build_object('recordedAt',latest.finished)),
  discipline=42, total_sessions_completed=7, last_session_date=timezone('Asia/Manila',now())::date,
  sessions_by_type='{"upper-body":2,"lower-body":1,"core-stability":1,"full-body":2,"cardio-endurance":1}',
  recent_session_sqs='[85,89,83,91,86,90,88]', high_sqs_session_count=6,
  sqs_history=(select jsonb_agg(jsonb_build_object('sqs',sqs,'recordedAt',created_at) order by created_at)
    from session_runs where user_id=$1)
  from (select scores,finished from hunter_assessments where hunter=$1 order by finished desc limit 1) latest
  where user_id=$1`, [hunter.id])

// Opt-in disposable accounts for multi-browser voice tests only.
if (roomDemo) {
  const peer = await register('mira@example.test', 'Mira')
  await db.query("update profiles set name='Mira',sex='female',onboarding_completed_at=now() where id=$1", [peer.id])
  await db.query("update progression_state set rank='C',coins=1000 where user_id=$1", [peer.id])
  for (const member of [hunter, peer]) {
    await db.query("update profiles set share_game_stats=true where id=$1", [member.id])
    await asUser(member, tx => tx.query("select join_clan_checked('c1'), set_showcase(true)"))
  }
  // The rooms demo starts with both officer seats available to test.
  await db.query("update clans set leader_user_id=$1,leader_name='Demo Hunter',leader_rank='D' where id='c1'",[hunter.id])
  await db.query("update clan_members set is_leader=(user_id=$1),is_vice_president=(user_id=$2) where clan_id='c1'",[hunter.id,peer.id])
}

// Keep this adapter restricted to the app's demo flows. All queries run under player RLS.
const tables = new Set([
  'training_preferences','arena_runs','profiles','progression_state','adaptation_profile','equipment_ownership','equipment_loadouts',
  'fatigue_state','trust_badge_state','movement_restrictions','sleep_sessions','focus_memory',
  'skill_equips','weight_logs','session_runs','mission_progress','notifications','achievement_unlocks',
  'premium_subscriptions','premium_item_ownership','clans','clan_members','chat_messages',
  'social_follows','hall_of_fame','hunter_styles','hunter_directory','feed_posts','feed_comments','feed_reactions',
])
const calls = new Map([
  ['hunter_standings',['period_key']], ['performance_record',[]], ['hunter_path',['claim_key']],
  ['clan_training_total',['team_id']], ['clan_office',['payload']], ['chat_history',['payload']], ['join_clan_checked',['p_clan_id']],
  ['create_clan_with_cost',['p_name','p_tag','p_description','p_membership']],
  ['pvp_room',['payload']], ['hunter_room',['payload']], ['weekly_tokens',[]],
  ['championship',['payload']], ['dungeon_gate',['payload']], ['forge_hub',['payload']], ['rune_recall',['payload']],
  ['log_recovery',['payload']], ['recovery_today',[]],
  ['set_movement_limit',['area_key','enabled']],
  ['rival_hub',['payload']], ['pin_trophies',['payload']], ['latest_training_weights',[]], ['program_rules',[]], ['training_progress',[]], ['start_training_cycle',[]],
  ['prepare_arena_stage',['payload']],
  ['start_benchmark',['move']], ['submit_benchmark',['payload']], ['training_month',['period']], ['training_day',['payload']],
  ['arena_journal',[]], ['attempt_page',['cursor_key']], ['profile_likes',['hunter']],
  ['feed_page',['payload']], ['discussion_page',['payload']],
  ['complete_hunter_onboarding', ['payload']], ['complete_stat_calibration', ['stat_payload']],
  ['finalize_session_run', ['payload']], ['record_session_effort', ['run_id','effort']],
  ['save_mission_loadout', ['items']], ['set_skill_equipped', ['skill','enabled']],
  ['hunter_assessment',['payload']], ['confirm_presence',['payload']], ['moderate_content',['payload']], ['blocked_hunters',[]], ['set_showcase',['enabled']], ['set_clan_emblem',['icon']], ['toggle_feed_like',['requested_post_id']], ['set_hunter_icon',['art']], ['set_hunter_art',['art']], ['arena_duel',['payload']], ['arena_board', []], ['begin_training',['payload']], ['interrupt_arena',['run_id']], ['start_arena',['kind']], ['submit_arena_stage',['payload']],
  ['save_training_preferences',['payload']], ['purchase_premium_store_item', ['requested_item']],
  ['refresh_training_streak', []], ['recover_fatigue_state', []], ['chat_contacts', []],
])
function column(key) {
  if (!/^[a-z][a-z_0-9]*$/.test(key)) throw Error('Unsupported column')
  return '"' + key + '"'
}

async function rest(tx, url, method, body) {
  const table = url.pathname.slice('/rest/v1/'.length)
  if (table.startsWith('rpc/') && method === 'POST') {
    const rpc = table.slice(4)
    const keys = calls.get(rpc)
    if (!keys) throw Error('This action is unavailable in the local demo.')
    const args = keys.map((_, i) => '$' + (i+1)).join(',')
    const { rows } = await tx.query(`select public.${rpc}(${args}) as result`,keys.map(k => body[k]))
    return rpc === 'chat_contacts' || rpc === 'create_clan_with_cost' ? rows.map(row => row.result) : rows[0]?.result
  }
  if (!tables.has(table)) throw Error('This screen is unavailable in the local demo.')
  const params = []
  const bind = value => '$' + params.push(value)
  const where = []
  for (const [key, value] of url.searchParams) {
    // Supabase sends column metadata with bulk inserts such as the demo notifications.
    if (method === 'POST' && key === 'columns') continue
    if (['select','limit','order','offset'].includes(key)) continue
    if (value.startsWith('eq.')) where.push(column(key)+'='+bind(value.slice(3)))
    else if (value.startsWith('gte.')) where.push(column(key)+'>='+bind(value.slice(4)))
    else if (value.startsWith('lte.')) where.push(column(key)+'<='+bind(value.slice(4)))
    else if (value === 'is.null') where.push(column(key)+' is null')
    else if (value.startsWith('in.(')) where.push(column(key)+'::text=any('+bind(value.slice(4,-1).split(','))+'::text[])')
    else throw Error('Unsupported filter')
  }
  const filter = where.length ? ' where '+where.join(' and ') : ''
  if (method === 'GET' || method === 'HEAD') {
    const order = url.searchParams.get('order')?.split(',').map(value => {
      const [name, direction] = value.split('.')
      return column(name) + (direction === 'desc' ? ' desc' : ' asc')
    })
    const sort = order ? ' order by '+order.join(',') : ''
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 500),500)
    return (await tx.query(`select * from public.${table}${filter}${sort} limit ${bind(limit)}`, params)).rows
  }
  if (method === 'PATCH' && where.length && ['profiles','progression_state','notifications','trust_badge_state'].includes(table)) {
    const assignments = Object.entries(body).map(([key,val]) => column(key)+'='+bind(val))
    return (await tx.query(`update public.${table} set ${assignments.join(',')}${filter} returning *`,params)).rows
  }
  if (method === 'POST' && ['notifications','achievement_unlocks','weight_logs','sleep_sessions','chat_messages','feed_posts','feed_comments'].includes(table)) {
    const added = []
    for (const row of Array.isArray(body) ? body : [body]) {
      const fields = Object.keys(row).map(column)
      const args = Object.values(row).map((_,i) => '$'+(i+1))
      const sql = `insert into public.${table} (${fields}) values (${args}) returning *`
      added.push(...(await tx.query(sql,Object.values(row))).rows)
    }
    return added
  }
  throw Error('This action is unavailable in the local demo.')
}

// Only the two seeded browsers can exchange WebRTC descriptions. The database
// validates both sessions on each exchange. Audio stays between the browsers.
const signals = new Map()
async function browserVoice(user, body, access) {
  if (![email,'mira@example.test'].includes(user.email)) return { unavailable: true }
  const { action, scope, owner, session, peer, description } = body
  const grant = await access({ action:'voice', scope, owner, session })
  if (action === 'connect') {
    signals.delete(user.id)
    return { url:origin, token:grant.identity }
  }
  if (action === 'publish') {
    if (!grant.seat) throw Error('Take a seat first')
    return { ok:true }
  }
  if (action !== 'exchange') throw Error('Unknown voice action')
  if (!Object.hasOwn(grant.participants, peer) || peer === session) return { left:true }
  if (description && (!['offer','answer'].includes(description.type) || typeof description.sdp !== 'string')) {
    throw Error('Invalid audio description')
  }
  signals.set(user.id, { session:grant.identity, peer, description, mic:!!grant.seat && body.mic === true })
  const other = [...signals.values()].find(item => item.session === peer && item.peer === grant.identity)
  return { description:other?.description, mic:grant.participants[peer] && !!other?.mic, seated:!!grant.seat }
}

async function api(req, res, next) {
  const url = new URL(req.url, origin)
  const voice = url.pathname === '/functions/v1/hunter-voice'
  if (!voice && !/^\/(auth|rest)\/v1\//.test(url.pathname)) return next()
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data ?? null))
  }
  const fail = (status, message) => send(status,{ message, msg: message })
  if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
    return fail(403,'Open the demo on '+origin)
  }
  try {
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 128000) return fail(413,'Request too large')
    }
    const body = JSON.parse(raw || '{}')
    const token = req.headers.authorization?.replace(/^Bearer /,'')
    const user = sessions.get(token)
    if (url.pathname === '/auth/v1/token' || url.pathname === '/auth/v1/signup') {
      const address = String(body.email ?? '').trim().toLowerCase()
      if (!/^[a-z0-9._+-]+@example\.test$/.test(address) || body.password !== password) {
        return fail(400,'Use an @example.test address and the demo password.')
      }
      const signup = url.pathname.endsWith('/signup')
      if (signup && users.has(address)) return fail(400,'User already registered')
      const account = signup ? await register(address,body.data?.full_name || 'Hunter') : users.get(address)
      if (!account) return fail(400,'Invalid login credentials')
      const access_token = randomUUID()
      sessions.set(access_token,account)
      return send(200,{ access_token, refresh_token: randomUUID(), token_type: 'bearer', expires_in: 86400, user: account })
    }
    if (!user) return fail(401,'Sign in to the local demo again.')
    if (voice) {
      const access = payload => asUser(user, async tx =>
        (await tx.query('select hunter_room($1) as result', [payload])).rows[0].result)
      if (browserRooms) return send(200, await browserVoice(user,body,access))
      return send(200, await voiceRequest(body,access,roomDemo
        ? { url: 'ws://127.0.0.1:7880', apiKey: 'devkey', secret: 'secret' } : {}))
    }
    if (url.pathname === '/auth/v1/logout') {
      sessions.delete(token)
      return send(200,{})
    }
    if (url.pathname === '/auth/v1/user' && req.method === 'GET') return send(200,user)
    if (!url.pathname.startsWith('/rest/v1/')) return fail(400,'External authentication is disabled in the demo.')
    const data = await asUser(user, tx => rest(tx,url,req.method,body))
    if (req.method === 'HEAD') res.setHeader('Content-Range','*/'+data.length)
    send(200, req.headers.accept?.includes('vnd.pgrst.object') && Array.isArray(data) ? data[0] : data)
  } catch (error) {
    send(400,{ message:error.message, msg:error.message, code:error.code })
  }
}

const server = await createServer({
  envDir: false,
  ...(browserRooms && {
    cacheDir:'node_modules/.vite-demo-rooms-'+port,
    resolve:{ alias:{ '../../services/roomAudio':fileURLToPath(new URL('./browserRoomAudio.mjs',import.meta.url)) } },
  }),
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(origin),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('local-demo'),
    'import.meta.env.VITE_LOCAL_DEMO': JSON.stringify('true'),
  },
  server: { host, port, strictPort: true, cors: false },
  plugins: [{ name: 'local-hunter', configureServer(server) { server.middlewares.use(api) } }],
})
await server.listen()
console.log(`Local demo running at ${origin}/auth/login · ${email} · ${password}`)
