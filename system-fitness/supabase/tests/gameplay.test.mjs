// @vitest-environment node
import assert from 'node:assert/strict'
import { beforeAll as before, afterAll as after, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'
import { defensePosition } from '../../src/lib/dungeon'

let db
const uid = '00000000-0000-4000-8000-000000000001'
const row = async (sql, params) => (await db.query(sql, params)).rows[0]

before(async () => {
  db = await createLocalDatabase({betaSignups:false})
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
  await db.query('insert into auth.users(id,email) values ($1,$2)', [uid, 'test@example.org'])
}, 30000)
after(() => db.close())

test('new players start with bodyweight', async () => {
  assert.equal((await row('select equipment_item_id from equipment_ownership')).equipment_item_id, 'bodyweight')
})

// Real bodyweight targets. The tests advance only the fixture's registration clock.
const session = (id, mission = 'daily-prescribed-session', count = 1, done = count, move = 'push', pushTarget=12) => {
  const custom=mission==='general-training'
  const cardio=mission==='weekly-cardio-sessions'
  const workoutType=cardio?'cardio-endurance':move==='squat'?'lower-body':'full-body'
  const targets=cardio
    ? [['Warm-up walk','3 min',0],['Run intervals','60s run / 60s walk',0],['High knees','18s',30],
       ['Jumping jacks','27s',30],['Bodyweight squats',9,30],['Cool-down walk','3 min',0]]
    : move==='squat'
    ? [['Leg swings','30s',0],['Bodyweight squats',9,60],['Single-leg deadlifts',7,60],
       ['Reverse lunges',7,60],['Glute bridges',9,45],['Standing quad stretch','45s',0]]
    : [["World's greatest stretch",5,0],...custom
        ? [move==='plank'?['Plank','30s',30]:['Push-ups',pushTarget,45]]
        : [['Burpees',5,60],['Push-ups',7,45],['Bodyweight squats',9,45],['Plank','18s',30]],
      ['Deep breathing','2 min',0]]
  const blocks=targets.map(([exerciseName,target,restSeconds],blockIndex)=>{
    const phase=blockIndex===0?'warm-up':blockIndex===targets.length-1?'cool-down':'main'
    const targetSets=custom || phase!=='main'?1:2
    const complete=blockIndex<Math.floor(targets.length*done/count)
    const timed=typeof target==='string'
    const amount=timed?[...target.matchAll(/(\d+)\s*(min|s)/g)].reduce((n,m)=>n+Number(m[1])*(m[2]==='min'?60:1),0):target
    const completedSets=complete?targetSets:0
    return {blockIndex,exerciseName,phase,targetSets,restSeconds,targetReps:String(target),done:complete,
      completedSets,setAmounts:Array(completedSets).fill(amount),completedSeconds:timed?completedSets*amount:0,
      completedReps:timed?0:completedSets*amount}
  })
  return {session:{clientRunId:id,missionId:mission,elapsedSeconds:1500,sqs:90,primaryStat:'strength',
    secondaryStat:'stamina',workoutType,tier:custom?'builder':'foundation'},blocks,feedback:['just-right']}
}
const register=payload=>row('select begin_training($1)',[payload])
const score=async payload=>(await row('select finalize_session_run($1) receipt',[payload])).receipt
async function finish(payload){
  const params=[payload.session.clientRunId]
  if(!await row('select id from session_runs where user_id=auth.uid() and client_run_id=$1',params)){
    await register(payload)
    await db.exec('reset role')
    await db.query("update training_plans set registered_at=now()-interval '30 minutes' where hunter=auth.uid() and run_key=$1",params)
    await db.exec('set role authenticated')
  }
  return score(payload)
}
const profile = () => row('select * from progression_state where user_id=auth.uid()')
const onboarding = { name:'Example', age:27, heightCm:165, weightKg:62, sex:'other',
  bodyProfile:'balanced', fitnessGoal:'strength', stats:{ strength:30, speed:24, stamina:29 }, restrictions:[] }

test('onboarding rolls back invalid input and retries preserve progress', async () => {
  await db.exec('set role authenticated')
  await assert.rejects(row('select complete_hunter_onboarding($1)', [{...onboarding, age:200}]))
  assert.equal((await row('select onboarding_completed_at from profiles')).onboarding_completed_at, null)
  await row('select complete_hunter_onboarding($1)', [onboarding])
  assert.equal((await profile()).strength, 5)
  const first = session('first','first-prescribed-session')
  const receipt = await finish(first)
  assert.equal(receipt.awardedCoins, 40)
  assert.deepEqual(await finish(first), receipt)
  assert.equal((await finish(session('first-again','first-prescribed-session'))).awardedCoins, 0)
  await row('select complete_hunter_onboarding($1)', [onboarding])
  assert.equal((await profile()).coins, 40)
  assert.equal((await profile()).total_sessions_completed, 2)
})

test('zero completed blocks grant no stats or rewards', async () => {
  const prior = await profile()
  const result = await finish(session('aborted', undefined, 2, 0))
  assert.equal(result.awardedCoins, 0)
  assert.equal(result.awardedXp, 0)
  assert.deepEqual(await profile(), prior)
})

// Move only the test credit date. No wall-clock dependency on the weekday running CI.
async function nextTrainingDay(){
  await db.exec(`reset role; update training_days_69 set day=(select min(day)-1 from training_days_69 where hunter=auth.uid())
    where hunter=auth.uid() and day=timezone('Asia/Manila',now())::date; set role authenticated`)
}
async function assessed(speed=100,strength=100,agility=100,stamina=100,endurance=100){
  await db.exec('reset role')
  await db.query("insert into hunter_assessments(hunter,finished,scores) values(auth.uid(),clock_timestamp(),$1)",[{strength,speed,agility,stamina,endurance}])
  await db.exec('set role authenticated')
}
async function previousCreditDay(){
  await nextTrainingDay()
  await db.exec(`reset role;update mission_progress set last_credit_day=last_credit_day-1
    where user_id=auth.uid() and mission_id='weekly-strength-sessions';set role authenticated`)
}

test('repeated partial sessions cannot earn daily or weekly rewards, full sessions pay once', async () => {
  const prior=await profile()
  await nextTrainingDay()
  const partial = session('partial', undefined, 2, 1)
  assert.equal((await finish(partial)).missionProgress, 0.5)
  const repeated=await finish(session('same-half',undefined,2,1))
  assert.equal(repeated.missionProgress,0.5)
  assert.equal(repeated.awardedCoins,0)
  assert.equal(repeated.missionXp,0)
  assert.equal(repeated.weeklyUnits,undefined)
  assert.deepEqual(await finish(session('same-half',undefined,2,1)),repeated)
  const weekly=await finish(session('partial-week','weekly-strength-sessions',2,1))
  assert.equal(weekly.missionProgress,0)
  assert.equal((await profile()).total_sessions_completed,prior.total_sessions_completed)
  const daily = await finish(session('rest',undefined,2,2))
  assert.equal(daily.awardedCoins, 40)
  assert.equal(daily.missionXp, 80)
  assert.equal(daily.statDeltas.strength, 0)
  assert.equal((await finish(session('repeat'))).awardedCoins, 0)
  assert.equal(daily.weeklyUnits,1)
  const sameDay=await finish(session('weekly-after-daily','weekly-strength-sessions'))
  assert.equal(sameDay.weeklyRepeat,true)
  assert.equal(sameDay.missionProgress,0.3333)
  assert.equal(sameDay.missionXp,0)
  for (const [index,expected] of [0.6667,1,1].entries()) {
    if(index<2)await previousCreditDay()
    const payload = session('week'+index, 'weekly-strength-sessions')
    const result = await finish(payload)
    assert.equal(result.missionProgress, expected)
    assert.equal(result.missionXp, index === 1 ? 320 : 0)
    assert.equal(result.awardedCoins, index === 1 ? 120 : 0)
    assert.deepEqual(await finish(payload),result)
  }
  assert.equal((await profile()).coins, 200)
})

test('failed writes roll back and the same run can be retried', async () => {
  const prior = await profile()
  await nextTrainingDay()
  const payload = session('rollback','weekly-cardio-sessions')
  payload.blocks[0].phase = 'invalid'
  await assert.rejects(finish(payload))
  assert.deepEqual(await profile(),prior)
  payload.blocks[0].phase='warm-up'
  const result = await finish(payload)
  assert.equal(result.missionProgress,0.5)
  await row('select record_session_effort($1,5)',[result.sessionRunId])
  const tuning=(await row('select next_session_tuning from adaptation_profile')).next_session_tuning
  assert.equal(tuning.repMultiplier,0.9)
  assert.equal(tuning.setReduction,-1)
})

test('free equipment and camera-only rank promotions', async () => {
  await assert.rejects(db.exec("select promote_rank('D')"))
  await assert.rejects(db.exec("update progression_state set coins=500"))
  await assert.rejects(db.exec("select purchase_equipment_item('barbell')"))
  await assert.rejects(db.exec("select save_mission_loadout(array['unknown'])"))
  const wallet=(await profile()).coins
  await db.exec("select save_mission_loadout(array['barbell','dumbbells'])")
  assert.equal((await row('select count(*)::int n from equipment_loadouts')).n,3)
  assert.equal((await profile()).coins,wallet)
  await assert.rejects(finish(session('exam','exam',4)), /camera exam/)
  await assert.rejects(db.exec("update arena_runs set passed=true"))
  await assessed()
  const start = async ()=>(await row("select start_arena('rank') r")).r
  const send = async (r,stage,frames)=>(await row('select submit_arena_stage($1) r',[{id:r.id,stage,frames}])).r
  const prepare = async (r,stage)=>(await row('select prepare_arena_stage($1) ok',[{id:r.id,stage}])).ok
  const verify = async r=>{
    const heights={up:75,down:-70,level:0}
    const samples=r.cues.map((cue,i)=>[0,250,500].map(ms=>[ms+i*750,heights[cue]]))
    await db.exec("reset role; update arena_runs set started_at=now()-interval '3 seconds' where finished_at is null; set role authenticated")
    await assert.rejects(row('select confirm_presence($1)',[{id:r.id,samples:[samples[1],samples[0],samples[2]]}]))
    await row('select confirm_presence($1)',[{id:r.id,samples}])
  }
  const failed=await start()
  await assert.rejects(prepare(failed,1),/live camera/)
  await assert.rejects(send(failed,1,[[0,180,160,170,90]]), /live camera/)
  await verify(failed)
  assert.equal(failed.target,'D')
  await assert.rejects(send(failed,2,[]))
  await assert.rejects(send(failed,1,[[0,180,160,170,90],[5000,180,160,170,90]]))
  assert.equal((await send(failed,1,[[0,180,160,170,90]])).passed,false)
  assert.equal((await profile()).rank,'E')
  const run=await start()
  await verify(run)
  await assert.rejects(prepare(failed,1),/Attempt ended/)
  await assert.rejects(prepare(run,2),/Invalid stage/)
  assert.equal(await prepare(run,1),true)
  assert.deepEqual(run.goals,[10,5,15])
  const advance=()=>db.exec("reset role; update arena_runs set ready_at=now()-interval '15 seconds'; set role authenticated")
  const reps=(n,up,down)=>Array.from({length:2*n+1},(_,i)=>[i*500,...(i%2===0?up:down)])
  const squats=reps(10,[170,160,170,80],[90,160,100,55])
  await assert.rejects(send(run,1,squats),/timing/)
  await advance()
  const first=await send(run,1,squats)
  assert.deepEqual(first.results,[10])
  await assert.rejects(prepare(run,1),/Invalid stage/)
  await assert.rejects(prepare(run,2),/Rest is still in progress/)
  // Let the hunter return well beyond both rest and the old stage deadline.
  await db.exec(`reset role;update arena_runs set ready_at=now()-interval '6 minutes' where id='${run.id}';set role authenticated`)
  const push=reps(5,[175,170,170,5],[175,85,170,5])
  await assert.rejects(send(run,2,push),/timing/)
  assert.equal(await prepare(run,2),true)
  await assert.rejects(send(run,2,push),/timing/)
  await advance()
  const second=await send(run,2,push)
  assert.deepEqual(second.results,[10,5])
  assert.equal(second.active_ms,first.active_ms+5000)
  await advance()
  const holds=Array.from({length:31},(_,i)=>[i*500,170,90,170,5])
  assert.equal((await send(run,3,holds)).passed,true)
  assert.equal((await send(run,3,holds)).passed,true)
  await assert.rejects(prepare(run,4),/Attempt ended/)
  assert.equal((await profile()).rank,'D')
  assert.equal((await profile()).coins,wallet+250)
  await assert.rejects(start(),/daily clears/)
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      values(auth.uid(),'daily','Daily','{squat}','{8}','{8}',current_date-10,true,now()-interval '10 days');
    set role authenticated`)
  const next=await start()
  assert.deepEqual(next.movements,['squat','push','plank'])
  assert.deepEqual(next.goals,[15,10,25])
  await verify(next)
  await advance()
  const squatTrace=reps(15,[170,165,170,80],[90,165,100,55])
  await db.exec("reset role; begin")
  await row("insert into stage_traces values(md5($1::jsonb::text),$2)",[JSON.stringify(squatTrace),run.id])
  await db.exec("set role authenticated")
  await assert.rejects(send(next,1,squatTrace),/Duplicate movement/)
  await db.exec("rollback; set role authenticated")
  const post=id=>row("insert into feed_posts(user_id,hunter_name,rank_key,content,milestone) values(auth.uid(),'Example','D','Completed', $1) returning milestone",[id])
  await assert.rejects(post(failed.id),/No completed result/)
  assert.equal((await post(run.id)).milestone,'Rank D')
  await assert.rejects(row("insert into feed_comments(user_id,hunter_name,rank_key,post_id,text) values(auth.uid(),'Example','D','test',':em-monarch:')"),/Unlock this emote/)
  assert.deepEqual((await row('select arena_board() b')).b,[])
  await db.exec(`reset role;begin;
    insert into arena_runs(user_id,mode,target,movements,goals,period,passed,finished_at)
    values(auth.uid(),'daily','Daily','{squat}','{6}',timezone('Asia/Manila',now())::date,true,now());
    set role authenticated`)
  await row('select save_training_preferences($1)',[{days:[1,3,5],publish:true}])
  assert.equal((await row('select arena_board() b')).b[0].rank,'D')
  await row('select save_training_preferences($1)',[{publish:false}])
  assert.deepEqual((await row('select arena_board() b')).b,[])
  await db.exec('rollback; set role authenticated')
})

test('skill capacity, unlocks, fatigue and bonuses use persisted state', async () => {
  await db.exec("reset role; update progression_state set rank='E', level=1, xp=0; update fatigue_state set fatigue_value=76; update adaptation_profile set next_session_tuning='{}' where user_id=auth.uid(); set role authenticated")
  await row("select set_skill_equipped('iron-body',true)")
  await assert.rejects(row("select set_skill_equipped('steel-body',true)"), /locked/)
  await assert.rejects(row("select set_skill_equipped('quick-step',true)"), /full/)
  await nextTrainingDay()
  const result = await finish(session('skill','weekly-strength-sessions'))
  assert.ok(result.skillXp>0)
  assert.equal(result.skillXp,Math.round((result.awardedXp-result.skillXp-result.missionXp)*.12))
  await row("select set_skill_equipped('iron-body',false)")
  await nextTrainingDay()
  const plain=await finish(session('no-skill','weekly-strength-sessions'))
  assert.equal(plain.skillXp,0)
  assert.equal(plain.awardedXp-plain.missionXp,result.awardedXp-result.missionXp-result.skillXp)
  await row("select set_skill_equipped('quick-step',true)")
  await nextTrainingDay()
  const cross=await finish(session('other-focus','weekly-strength-sessions'))
  assert.equal(cross.skillXp,Math.round((cross.awardedXp-cross.skillXp-cross.missionXp)*.05))
  assert.ok(cross.skillXp>0)
  assert.equal((await finish(session('repeat-focus','weekly-strength-sessions'))).skillXp,0)
  await row("select set_skill_equipped('quick-step',false)")
})

test('clan access, weekly contributions and mutual chat stay scoped to members', async () => {
  const friend = '00000000-0000-4000-8000-000000000002'
  const other = '00000000-0000-4000-8000-000000000003'
  const switchTo = id => db.exec(`set request.jwt.claim.sub = '${id}'`)
  const send = (kind, channel) => row(`insert into chat_messages(channel_type,channel_id,sender_id,sender_name,message)
    values ($1,$2,auth.uid(),'spoof','hello') returning sender_name`, [kind,channel])
  const inbox = async () => (await row('select count(*)::int n from chat_messages')).n
  await assert.rejects(send('public','global'))
  await db.exec(`reset role;
    insert into auth.users(id,email) values ('${friend}','friend@example.org'),('${other}','other@example.org');
    update progression_state set rank='C';
    update profiles set onboarding_completed_at=now() where id='${friend}';
    insert into clans(id,name,tag,membership,leader_name,leader_rank) values ('test-clan','Test','TC','open','Alpha','A');
    set role authenticated`)
  await row("select join_clan_checked('test-clan')")
  const payload = session('clan-workout','general-training')
  await finish(payload)
  await finish(payload)
  await finish(session('clan-partial','general-training',2,1))
  assert.equal((await row('select sessions from clan_members where user_id=auth.uid()')).sessions,1)
  assert.equal((await send('clan','test-clan')).sender_name,'Example')
  await db.exec(`insert into social_follows values ('${uid}','${friend}',now())`)
  const channel = uid+':'+friend
  await assert.rejects(send('friends',channel))
  await switchTo(friend)
  assert.equal(await inbox(),0)
  await assert.rejects(send('clan','test-clan'))
  await db.exec(`insert into social_follows values ('${friend}','${uid}',now())`)
  assert.equal((await row('select channel_id from chat_contacts()')).channel_id,channel)
  await send('friends',channel)
  await switchTo(other)
  assert.equal(await inbox(),0)
  await assert.rejects(send('friends',channel))
  await switchTo(uid)
  assert.equal(await inbox(),2)
  await row("select leave_clan_checked()")
  assert.equal(await inbox(),1)
  await db.exec("delete from social_follows where follower_user_id=auth.uid()")
  assert.equal(await inbox(),0)
  await switchTo(friend)
  assert.equal(await inbox(),0)
  await switchTo(uid)
})

test('sharing is opt-in, Stealth hides shared stats and private profiles stay private', async () => {
  const friend = '00000000-0000-4000-8000-000000000002'
  const visible = async () => !!await row('select id from hunter_directory where id=$1',[friend])
  assert.equal(await visible(),false)
  await assert.rejects(row("select set_skill_equipped('stealth',true)"), /locked/)
  await db.exec(`set request.jwt.claim.sub = '${friend}';
    update profiles set share_game_stats=true where id=auth.uid();
    set request.jwt.claim.sub = '${uid}'`)
  assert.equal(await visible(),true)
  const style=()=>row('select hunter_art from hunter_styles where id=$1',[friend])
  assert.equal(await style(),undefined)
  await db.exec(`set request.jwt.claim.sub = '${friend}';
    select set_hunter_art('ember'); select set_showcase(true);
    set request.jwt.claim.sub = '${uid}'`)
  assert.equal((await style()).hunter_art,'ember')
  assert.equal(await row('select * from profiles where id=$1',[friend]),undefined)
  await db.exec(`set request.jwt.claim.sub = '${friend}';
    select set_skill_equipped('stealth',true);
    set request.jwt.claim.sub = '${uid}'`)
  assert.equal(await visible(),false)
  assert.equal(await style(),undefined)
})

test('scheduled wars count full workouts once and players cannot issue premium', async () => {
  await assert.rejects(db.exec("select activate_premium_plan('yearly')"), /permission denied/)
  await assert.rejects(db.exec('update premium_subscriptions set user_id=auth.uid()'), /permission denied/)
  await db.exec(`reset role;
    update progression_state set rank='B' where user_id=auth.uid();
    insert into clans(id,name,tag,membership,leader_name,leader_rank) values ('rival','Rival','RV','open','Beta','A');
    insert into clan_wars(home_id,away_id,starts_at,ends_at)
      values('test-clan','rival',now()-interval '1 day',now()+interval '1 day');
    set role authenticated;
    select join_clan_checked('test-clan')`)
  await assert.rejects(db.exec('update clan_wars set home_score=30'), /permission denied/)
  const payload = session('war-full','general-training')
  await finish(payload)
  await finish(payload)
  await finish(session('war-partial','general-training',2,1))
  await finish(session('war-short-again','general-training'))
  assert.deepEqual(await row('select home_score,away_score from clan_wars'),{home_score:1,away_score:0})
  await finish(session('war-upgrade'))
  await finish(session('war-repeat'))
  assert.deepEqual(await row('select home_score,away_score from clan_wars'),{home_score:2,away_score:0})
})

test('Hall of Fame requires S rank and explicit sharing, including for the viewer', async () => {
  const standings = () => row('select id,average_sqs from hall_of_fame')
  await db.exec('update profiles set share_game_stats=true where id=auth.uid()')
  assert.equal(await standings(),undefined)
  await db.exec("reset role; update progression_state set rank='S' where user_id=auth.uid(); set role authenticated")
  const standing = await standings()
  assert.equal(standing.id,uid)
  assert.ok(standing.average_sqs>0 && standing.average_sqs<=100)
  await db.exec('update profiles set share_game_stats=false where id=auth.uid()')
  assert.equal(await standings(),undefined)
})

test('duels are private, single use and count only challenge clears within the match', async () => {
  const friend = '00000000-0000-4000-8000-000000000002'
  const spectator = '00000000-0000-4000-8000-000000000003'
  const switchTo = id => db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
  const act = async (action,code) => (await row('select arena_duel($1) duel',[{action,code}])).duel
  await assert.rejects(row('select * from arena_duels'),/permission denied/)
  const first = await act('create')
  await act('cancel',first.code)
  const invite = await act('create')
  assert.equal(invite.state,'waiting')
  await assert.rejects(act('create'),/already/)
  await switchTo(friend)
  await assert.rejects(act('join',first.code),/expired/)
  await assert.rejects(act('join',invite.code),/same PvP rank/)
  await db.exec(`reset role; update progression_state set rank=pvp_rank('${uid}') where user_id='${friend}'; set role authenticated`)
  const joined = await act('join',invite.code)
  assert.equal(joined.state,'scheduled')
  assert.equal(Date.parse(joined.until)-Date.parse(joined.startsAt),7*86400000)
  assert.equal(new Date(joined.startsAt).getUTCHours(),16)
  assert.equal(joined.theirs,0)
  assert.equal(joined.weeklyOpen,false)
  assert.equal(joined.dailyDone,false)
  assert.equal(new Date(Date.parse(joined.weeklyAt)+8*3600000).getUTCDay(),1)
  assert.ok(Date.parse(joined.weeklyAt)>=Date.parse(joined.startsAt) && Date.parse(joined.weeklyAt)<Date.parse(joined.until))
  assert.equal(joined.slots.length,8)
  assert.equal(joined.slots[0].date,new Date(Date.parse(joined.startsAt)+28800000).toISOString().slice(0,10))
  assert.equal(joined.slots.every(s=>!s.mine && !s.theirs),true)
  assert.equal(joined.code,undefined)
  await switchTo(spectator)
  assert.equal(await act('list'),null)
  await assert.rejects(act('join',invite.code),/expired/)
  await switchTo(uid)
  await assert.rejects(act('cancel',invite.code),/Refresh/)
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,period,passed,finished_at)
    select auth.uid(),kind,'Test','{squat}','{5}',current_date+3,true,clock_timestamp()
    from (values ('rank'),('daily'),('weekly')) t(kind);
    set role authenticated`)
  assert.equal((await act('list')).mine,0)
  await db.exec(`reset role;
    update arena_duels set starts_at=now()-interval '1 minute',ends_at=now()+interval '7 days';
    update arena_runs set period=timezone('Asia/Manila',now())::date-1 where target='Test' and mode='weekly';
    set role authenticated`)
  assert.equal((await act('list')).mine,1)
  await db.exec(`reset role; update arena_runs set period=current_date+3 where target='Test' and mode='weekly'; set role authenticated`)
  assert.equal((await act('list')).mine,2)
  assert.equal((await act('list')).weeklyDone,true)
  const slots=(await act('list')).slots
  assert.equal(slots.filter(s=>s.mine).length,2)
  await switchTo(friend)
  assert.equal((await act('list')).theirs,2)
  assert.deepEqual((await act('list')).slots.map(s=>s.theirs),slots.map(s=>s.mine))
  await db.exec("reset role; update arena_duels set ends_at=now(); set role authenticated")
  assert.equal((await act('list')).state,'finished')
  assert.equal((await act('create')).state,'waiting')
  await switchTo(uid)
})

test('planned rest preserves streaks and a daily finishing a weekly pays once within stat caps', async () => {
  const id='00000000-0000-4000-8000-000000000004'
  await db.exec(`reset role;
    insert into auth.users(id,email) values ('${id}','rest@example.org');
    set request.jwt.claim.sub = '${id}';
    set role authenticated`)
  await row('select complete_hunter_onboarding($1)',[{...onboarding,stats:{strength:96,stamina:98,speed:100}}])
  assert.equal((await profile()).rank,'E')
  await db.exec(`select save_training_preferences(jsonb_build_object('days',
      array[extract(isodow from timezone('Asia/Manila',now()))::int]));
    reset role;
    update training_schedules set effective=effective-4 where hunter=auth.uid();
    update progression_state set last_session_date=now()-interval '3 days',streak_days=6 where user_id=auth.uid();
    set role authenticated`)
  const atRest=await profile()
  await finish(session('planned-partial','weekly-strength-sessions',2,1))
  assert.equal((await profile()).streak_days,6)
  assert.deepEqual((await profile()).last_session_date,atRest.last_session_date)
  await finish(session('planned1','weekly-strength-sessions'))
  assert.equal((await profile()).streak_days,7)
  await previousCreditDay()
  await finish(session('planned2','weekly-strength-sessions'))
  await previousCreditDay()
  const before=await profile()
  const payload=session('planned3')
  const result=await finish(payload)
  assert.equal(result.awardedCoins,160)
  assert.equal(result.missionXp,400)
  assert.equal(result.weeklyUnits,3)
  assert.deepEqual(await finish(payload),result)
  const after=await profile()
  assert.equal(after.coins,before.coins+160)
  assert.equal(after.strength,before.strength)
  assert.deepEqual(after.stat_history,before.stat_history)
  assert.equal(result.statDeltas.strength,after.strength-before.strength)
  await db.exec(`set request.jwt.claim.sub = '${uid}'`)
})

test('hunter artwork is private and independent of training settings', async () => {
  await assert.rejects(row("select set_hunter_art('unknown')"),/Unknown hunter artwork/)
  await row('select save_training_preferences($1)',[{days:[1,3,5]}])
  const before = await row('select weekdays from training_preferences where user_id=auth.uid()')
  await row("select set_hunter_art('female')")
  const read = () => row('select weekdays,hunter_art from training_preferences where user_id=$1',[uid])
  assert.deepEqual(await read(),{...before,hunter_art:'female'})
  await db.exec("set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002'")
  assert.equal(await read(),undefined)
  await db.exec(`set request.jwt.claim.sub = '${uid}'`)
  await row("select set_hunter_art('male')")
  assert.equal((await read()).hunter_art,'male')
})

test('timed measurements and partial sets survive saving without full workout credit',async()=>{
  const partial=session('short-set','general-training',1,0)
  Object.assign(partial.blocks[1],{done:true,completedSets:1,completedReps:1,setAmounts:[1]})
  await assert.rejects(finish(partial),/totals/)
  partial.blocks[1].done=false
  const result=await finish(partial)
  assert.equal(result.completionRatio,0)
  assert.equal(result.awardedXp,0)
  assert.deepEqual(await finish(partial),result)
  const timed=session('plank-test','general-training',1,1,'plank')
  timed.session.elapsedSeconds=0
  await assert.rejects(finish(timed),/duration/)
  timed.session.elapsedSeconds=150
  const saved=await finish(timed)
  assert.equal(saved.completionRatio,1)
  assert.deepEqual(await row('select completed_reps, completed_seconds,set_amounts from session_blocks where session_run_id=$1 and block_index=1',[saved.sessionRunId]),
    {completed_reps:0,completed_seconds:30,set_amounts:[30]})
})

test('reports are private, blocks persist both ways and only authors can delete content',async()=>{
  const friend='00000000-0000-4000-8000-000000000002'
  const as=id=>db.exec("set request.jwt.claim.sub = '"+id+"'")
  const act=payload=>row('select moderate_content($1)',[payload])
  const post=(await row("insert into feed_posts(user_id,hunter_name,rank_key,content) values(auth.uid(),'One','D','Testing') returning id")).id
  const message=(await row("insert into chat_messages(channel_type,channel_id,sender_id,sender_name,message) values('public','global',auth.uid(),'One','Test') returning id")).id
  const comment=()=>row("insert into feed_comments(post_id,user_id,hunter_name,rank_key,text) values($1,auth.uid(),'Two','D','Hello') returning id",[post])
  const read=()=>row('select id from feed_posts where id=$1',[post])
  await as(friend)
  await comment()
  await act({action:'delete',kind:'comment',id:(await comment()).id})
  await assert.rejects(act({action:'delete',kind:'post',id:post}))
  for(const [kind,id] of [['post',post],['post',post],['message',message]])await act({action:'report',kind,id,reason:'Spam'})
  await assert.rejects(row('select * from community_reports'),/permission denied/)
  await assert.rejects(row('select review_community_report($1,true)',[post]),/permission denied/)
  await db.exec('reset role')
  assert.equal((await row('select count(*)::int n from community_reports')).n,2)
  await db.exec('set role authenticated')
  await act({action:'block',id:uid})
  assert.equal((await row('select blocked_hunters() b')).b[0].id,uid)
  assert.equal(await read(),undefined)
  assert.equal(await row('select id from chat_messages where id=$1',[message]),undefined)
  await assert.rejects(comment())
  await assert.rejects(row('select toggle_feed_like($1)',[post]))
  await as(uid)
  await assert.rejects(row('insert into social_follows values(auth.uid(),$1,now())',[friend]))
  assert.equal(await row('select id from feed_comments where post_id=$1',[post]),undefined)
  await as(friend)
  await act({action:'unblock',id:uid})
  assert.equal((await read()).id,post)
  await as(uid)
  await act({action:'delete',kind:'post',id:post})
  await act({action:'delete',kind:'message',id:message})
  await db.exec('reset role')
  assert.equal(await read(),undefined)
  assert.equal(await row('select id from feed_comments where post_id=$1',[post]),undefined)
  await db.exec("select review_community_report(id,false) from community_reports where kind='post'")
  assert.equal((await row("select status from community_reports where kind='post'")).status,'dismissed')
  await db.exec('set role authenticated')
})

// Independent phase 29 fixtures. All times use the same game calendar as the database.
const veteran='00000000-0000-4000-8000-000000000029'
const teammate='00000000-0000-4000-8000-000000000030'
const journal=async()=> (await row('select arena_journal() data')).data
const startMode=async mode=>{
  if(mode==='rank')await assessed(300,300,300,300,300)
  return (await row('select start_arena($1) data',[mode])).data
}

test('a missed stage survives unrelated and partial workouts, which cannot mint a milestone or raid contribution',async()=>{
  await db.exec(`reset role;
    insert into auth.users(id,email) values ('${veteran}','one29@example.org'),('${teammate}','two29@example.org');
    set request.jwt.claim.sub='${veteran}'; set role authenticated`)
  await row('select complete_hunter_onboarding($1)',[{...onboarding,name:'Veteran'}])
  await db.exec(`reset role;
    update progression_state set rank='B' where user_id=auth.uid();
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      values(auth.uid(),'rank','A','{push}','{15}','{5}',current_date,false,now()-interval '1 day');
    set role authenticated;
    select join_clan_checked('test-clan')`)
  const recovery=session('recovery',undefined,1,1,'squat')
  await finish(recovery)
  const before=await row('select sessions from clan_members where user_id=auth.uid()')
  const short=session('missed-push',undefined,1,0)
  Object.assign(short.blocks[2],{completedSets:1,done:false,completedReps:1,setAmounts:[1]})
  const incomplete=await finish(short)
  assert.equal(incomplete.awardedCoins,0)
  assert.equal(incomplete.completionRatio,0)
  assert.deepEqual(await row('select sessions from clan_members where user_id=auth.uid()'),before)
  await assert.rejects(row("insert into feed_posts(user_id,hunter_name,rank_key,content,milestone) values(auth.uid(),'Example','B','Short',$1)",[incomplete.sessionRunId]),/No completed result/)
  const stats=await journal()
  assert.ok(stats.practiced.squat)
  assert.equal(stats.practiced.push,undefined)
  const push=session('practice-push')
  // Recorded five reps, so the first main block can use a single set of three.
  ;[push.blocks[1],push.blocks[2]]=[push.blocks[2],push.blocks[1]]
  push.blocks.forEach((b,i)=>b.blockIndex=i)
  Object.assign(push.blocks[1],{targetSets:1,targetReps:'3',completedSets:1,completedReps:3,setAmounts:[3]})
  const altered=structuredClone(push)
  altered.blocks[1].targetReps='1'
  await assert.rejects(register(altered),/plan changed/)
  await finish(push)
  assert.ok((await journal()).practiced.push)
  push.session.clientRunId='already-practiced'
  await assert.rejects(register(push),/plan changed/)
})

// Use synthetic frames and advance only the test run's server clock between stages.
async function clearScoredRun(run,coins,detectedAngle) {
  const before=(await profile()).coins
  const heights={up:75,down:-70,level:0}
  const samples=run.cues.map((cue,i)=>[0,250,500].map(ms=>[ms+i*750,heights[cue]]))
  await db.exec(`reset role; update arena_runs set started_at=now()-interval '3 seconds' where id='${run.id}'; set role authenticated`)
  await row('select confirm_presence($1)',[{id:run.id,samples}])
  for(const [i,move] of run.movements.entries()){
    const goal=run.goals[i]
    const angle=detectedAngle??{rank:161,survival:166,raid:168,daily:163,weekly:165}[run.mode]
    const frames=Array.from({length:2*goal+1},(_,j)=>{
      const ms=j*500
      if(move==='squat')return [ms,j%2?90:170,angle,j%2?100:170,j%2?55:80]
      return [ms,angle,move==='plank'||j%2?90:170,170,5]
    })
    await db.exec(`reset role; update arena_runs set ready_at=now()-interval '${goal+1} seconds' where id='${run.id}'; set role authenticated`)
    const send=async()=>(await row('select submit_arena_stage($1) r',[{id:run.id,stage:i+1,frames}])).r
    const result=await send()
    assert.deepEqual(result.results,run.goals.slice(0,i+1))
    if(i+1===run.goals.length){
      assert.equal(result.passed,true)
      assert.equal((await send()).passed,true)
    }else assert.equal((await profile()).coins,before)
  }
  assert.equal((await profile()).coins,before+coins)
}

test('Monarch needs SSS and three separate weekly clears. Elite circuits get progressively harder',async()=>{
  const rank=async tier=>db.exec("reset role; update progression_state set rank='"+tier+"' where user_id=auth.uid(); set role authenticated")
  await rank('S')
  await assert.rejects(startMode('rank'),/weekly trials/)
  const seedWeeks=async n=>db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      values(auth.uid(),'weekly','Weekly','{plank}','{25}','{25}',current_date-${n}*7,true,now()-${n}*interval '7 days');
    set role authenticated`)
  await seedWeeks(1)
  await seedWeeks(2)
  assert.deepEqual((await startMode('rank')).goals,[40,30,75,55,40,105])
  await rank('SS')
  await assert.rejects(startMode('rank'),/weekly trials/)
  await seedWeeks(3)
  assert.deepEqual((await startMode('rank')).goals,[30,22,60,45,33,90,60,45,120])
  await rank('SSS')
  await assert.rejects(startMode('rank'),/Survival/)
  await db.exec(`reset role; insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
    values(auth.uid(),'survival','Survival','{squat,push,plank,squat,push,plank,squat,push,plank}',
      '{4,2,8,8,4,15,12,6,25}','{4,2,8,8,4,15,12,6,25}',current_date-2,true,now()-interval '2 days');
    set role authenticated`)
  const final=await startMode('rank')
  await assert.rejects(row("select submit_stage_v27('{}'::jsonb)"),/permission denied/)
  assert.equal(final.target,'Monarch')
  assert.deepEqual(final.goals,[40,25,75,55,40,105,70,55,150])
  await assert.rejects(row("select start_arena_v28('rank')"),/permission denied/)
  await assert.rejects(row('select submit_arena_stage($1)',[{id:final.id,stage:1,frames:[]}]),/live camera/)
  await clearScoredRun(final,1500)
  assert.equal((await profile()).rank,'Monarch')
  assert.ok((await journal()).collection.earned.includes('rank-Monarch'))
  assert.equal((await journal()).collection.banked,true)
  await assert.rejects(startMode('rank'),/All trials cleared/)
})

test('survival escalates, and a raid requires a clan and contributions from multiple members',async()=>{
  await db.exec('reset role;update fatigue_state set fatigue_value=0 where user_id=auth.uid();set role authenticated')
  const survival=await startMode('survival')
  const {getTrial}=await import('../../src/lib/trials')
  const preview=getTrial('E','survival',survival.period)
  assert.deepEqual(survival.goals,preview.goals)
  assert.deepEqual(survival.movements,preview.movements)
  await clearScoredRun(survival,50)
  const earned=(await profile()).coins
  assert.ok((await journal()).collection.earned.includes('endless-9'))
  const send=async(stage,frames)=>{
    await db.exec(`reset role;update arena_runs set ready_at=now()-interval '16 seconds' where id='${survival.id}';set role authenticated`)
    return (await row('select submit_arena_stage($1) result',[{id:survival.id,stage,frames}])).result
  }
  const bonus=Array.from({length:29},(_,i)=>[i*500,i%2?90:170,164,i%2?100:170,i%2?55:80])
  await assert.rejects(send(11,bonus),/Invalid stage/)
  const continued=await send(10,bonus)
  assert.deepEqual(continued.goals.slice(9),[14,7,30])
  assert.equal(continued.results[9],14)
  assert.equal(continued.overtime,true)
  assert.deepEqual((await send(10,bonus)).results,continued.results)
  const ended=await send(11,[[0,170,170,170,5]])
  assert.equal(ended.passed,true)
  assert.equal(ended.overtime,false)
  await assert.rejects(send(12,bonus),/Attempt ended/)
  assert.equal((await profile()).coins,earned)
  assert.equal((await journal()).survivalBest,10)
  assert.equal((await row('select fatigue_value n from fatigue_state where user_id=auth.uid()')).n,60)
  const history=(await row('select training_day($1) d',[{day:survival.period}])).d
  const banked=history.find(r=>r.id===survival.id)
  assert.equal(banked.completed,true)
  assert.equal(banked.blocks_done,10)
  assert.equal(banked.total_blocks,11)
  assert.equal(banked.blocks.length,11)
  assert.equal(banked.elapsed_seconds,98)
  await assert.rejects(startMode('survival'),/Already cleared/)
  const raid=await startMode('raid')
  assert.equal(raid.raid_clan,'test-clan')
  await clearScoredRun(raid,40)
  assert.deepEqual((await row('select weekly_tokens() receipts')).receipts,{raid:raid.id})
  assert.equal((await profile()).hunter_tokens,1)
  assert.equal((await journal()).raid.damage,2)
  assert.equal((await journal()).raid.log[0].phase,0)
  await assert.rejects(startMode('raid'),/Already cleared/)
  await db.exec(`set request.jwt.claim.sub='${teammate}'`)
  await row('select complete_hunter_onboarding($1)',[{...onboarding,name:'Teammate'}])
  await assert.rejects(startMode('raid'),/Join a clan/)
  await db.exec(`reset role;
    update progression_state set rank='B' where user_id=auth.uid();
    set role authenticated;select join_clan_checked('test-clan')`)
  assert.equal((await journal()).raid.mine,0)
  const second=await startMode('raid')
  assert.equal(second.boss_phase,1)
  const {raidBoss}=await import('../../src/lib/trials')
  assert.deepEqual(second.goals,raidBoss(second.period,2).trial.goals)
  assert.deepEqual(second.movements,raidBoss(second.period,2).trial.movements)
  // Use a previous week to exercise the three-hit rule even when the suite runs on Monday.
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,raid_clan,passed,finished_at)
    select '${veteran}','raid','Raid','{push}','{5}','{5}',date_trunc('week',timezone('Asia/Manila',now()))::date-i,
      'test-clan',true,now()-interval '7 days' from generate_series(3,5) i;
    set request.jwt.claim.sub='${veteran}'; set role authenticated`)
  assert.equal((await journal()).raidWins,0)
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,raid_clan,passed,finished_at)
    values('${teammate}','raid','Raid','{push}','{5}','{5}',date_trunc('week',timezone('Asia/Manila',now()))::date-4,
      'test-clan',true,now()-interval '7 days'); set role authenticated`)
  assert.equal((await journal()).raidWins,1)
})

test('lifetime promotions, season medals and bests survive over 500 newer attempts',async()=>{
  await db.exec(`reset role;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
    values(auth.uid(),'rank','D','{push,plank,push}','{3,10,30}','{3,10,30}',current_date,true,now()-interval '1 year');
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
    select auth.uid(),'daily','Daily','{squat}','{8}','{8}',current_date-i,true,now() from generate_series(1,8) i;
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
    select auth.uid(),'survival','Survival','{squat,push}','{4,2}','{4,1}',current_date,false,now() from generate_series(1,505);
    set role authenticated`)
  const stats=await journal()
  assert.deepEqual(stats.promotions,['D','Monarch'])
  assert.equal(stats.best.push,55)
  assert.ok(stats.clears>=12)
  assert.ok(stats.medals.includes(stats.season))
  assert.equal(stats.survivalBest,10)
  assert.equal(stats.recent.length,9)
  const page=(await row('select attempt_page($1) list',[stats.recent[7]])).list
  assert.equal(page[0].id,stats.recent[8].id)
  assert.equal(new Set([...stats.recent.slice(0,8),...page].map(r=>r.id)).size,17)
})

test('keyset feed pages scope filters before pagination and isolate discussions with timestamp ties',async()=>{
  await db.exec(`insert into feed_posts(user_id,hunter_name,rank_key,content)
    select auth.uid(),'Veteran','B','Post '||i from generate_series(1,25) i`)
  const posts=async payload=>(await row('select feed_page($1) data',[{filter:'mine',...payload}])).data
  const first=await posts({})
  assert.equal(first.length,13)
  const second=await posts(first[11])
  assert.equal(first[12].id,second[0].id)
  assert.equal(new Set([...first.slice(0,12),...second].map(p=>p.id)).size,25)
  const post=first[0].id
  await row("insert into feed_comments(user_id,hunter_name,rank_key,post_id,text) select auth.uid(),'V','B',$1,'Reply '||i from generate_series(1,23) i",[post])
  const comments=async payload=>(await row('select discussion_page($1) data',[payload])).data
  const replies=await comments({post_id:post})
  assert.equal(replies.length,21)
  assert.equal((await comments(replies[19])).length,3)
  assert.deepEqual(await comments({post_id:first[1].id}),[])
  assert.equal((await posts({}))[0].comments_count,23)
  await db.exec(`set request.jwt.claim.sub='${teammate}';insert into social_follows values(auth.uid(),'${veteran}',now())`)
  assert.equal((await posts({filter:'following'})).length,13)
  await row("select moderate_content($1)",[{action:'block',id:veteran}])
  assert.deepEqual(await posts({filter:'following'}),[])
  assert.deepEqual(await comments({post_id:post}),[])
  await db.exec(`set request.jwt.claim.sub='${uid}'`)
})

test('training history groups UTC+8 days, includes measured partial effort and pages past 500 workouts privately',async()=>{
  const month=async period=>(await row('select training_month($1) data',[period])).data
  const day=async payload=>(await row('select training_day($1) data',[payload])).data
  const before=await month('2024-03-01')
  await db.exec(`reset role;
    insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,elapsed_seconds,awarded_xp,blocks_done,total_blocks,created_at)
    select auth.uid(),'general-training','Training','full-body','builder',60,10,1,1,'2024-02-29T16:00:00Z'
      from generate_series(1,505);
    insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,blocks_done,total_blocks,created_at)
    values(auth.uid(),'general-training','Leap day','full-body','builder',1,1,'2024-02-29T15:59:59Z');
    set role authenticated`)
  const stats=await month('2024-03-01')
  assert.ok(!before.days['2024-03-01'])
  assert.equal(stats.first,'2024-02-29')
  assert.equal(stats.days['2024-02-29'].sessions,1)
  assert.deepEqual(stats.days['2024-03-01'],{sessions:505,completed:505,xp:5050,seconds:30300})
  const batch=await day({day:'2024-03-01'})
  assert.equal(batch.length,11)
  const next=await day({day:'2024-03-01',...batch[9]})
  assert.equal(batch[10].id,next[0].id)
  assert.equal((await day({day:'2024-02-29'}))[0].mission_title,'Leap day')
  await db.exec(`set request.jwt.claim.sub='${teammate}'`)
  assert.deepEqual(await day({day:'2024-03-01'}),[])
  assert.deepEqual((await month('2024-03-01')).days,{})
  const short=session('timed-calendar','general-training',1,0,'plank')
  short.session.elapsedSeconds=8
  Object.assign(short.blocks[1],{completedSets:1,exerciseName:'Plank',targetReps:'30s',setAmounts:[8],completedSeconds:8,completedReps:0,done:false})
  await finish(short)
  await finish(session('unstarted','general-training',1,0))
  const today=(await row("select timezone('Asia/Manila',now())::date::text d")).d
  assert.deepEqual((await month(today)).days[today],{sessions:1,completed:0,xp:0,seconds:8})
  assert.deepEqual((await day({day:today}))[0].blocks.filter(b=>b.name==='Plank'),[{name:'Plank',target:'30s',sets:1,amounts:[8],weights:[],done:false}])
  await db.exec(`set request.jwt.claim.sub='${uid}'`)
})

test('active movement limits block matching Arena starts and can be removed independently',async()=>{
  const setLimit=(area,on)=>row('select set_movement_limit($1,$2)',[area,on])
  await setLimit('upper-body',true)
  await assert.rejects(startMode('survival'),/movement restrictions/)
  await setLimit('core-back',true)
  await setLimit('upper-body',false)
  await assert.rejects(startMode('survival'),/movement restrictions/)
  await assert.rejects(setLimit('unknown',true),/Unknown movement/)
  await setLimit('core-back',false)
  await setLimit('general-fatigue',true)
  assert.equal((await startMode('survival')).mode,'survival')
  await setLimit('general-fatigue',false)
})

test('rest and sleep each reduce fatigue once per UTC+8 day, including retries and account changes',async()=>{
  const day=(await row("select timezone('Asia/Manila',now())::date::text d")).d
  const log=async (kind,choice)=>(await row('select log_recovery($1) result',[{kind,choice,day}])).result
  await db.exec("reset role;update fatigue_state set fatigue_value=25 where user_id=auth.uid();set role authenticated")
  await assert.rejects(db.exec('update fatigue_state set fatigue_value=0'),/permission denied/)
  await assert.rejects(log('rest','invalid'),/Invalid recovery/)
  await assert.rejects(log('sleep','20'),/Invalid sleep/)
  const rest=await log('rest','active-recovery')
  assert.deepEqual(rest,{rest:{choice:'active-recovery',reduction:14}})
  assert.deepEqual(await log('rest','active-recovery'),rest)
  await assert.rejects(log('rest','full-rest'),/Already logged/)
  const sleep=await log('sleep','8')
  assert.equal(sleep.sleep.reduction,11)
  assert.deepEqual(await log('sleep','8'),sleep)
  assert.equal((await row('select count(*)::int n from sleep_sessions where user_id=auth.uid()')).n,1)
  assert.equal((await row('select fatigue_value from fatigue_state where user_id=auth.uid()')).fatigue_value,0)
  await db.exec(`set request.jwt.claim.sub='${teammate}'`)
  assert.deepEqual((await row('select recovery_today() r')).r,{})
  await assert.rejects(row('select log_recovery($1)',[{day:'2020-01-01',kind:'sleep',choice:'8'}]),/Day changed/)
  await db.exec(`set request.jwt.claim.sub='${uid}'`)
})

test('interruptions preserve stage records without replacing the latest scored result',async()=>{
  const attempt=await startMode('survival')
  const latest=(await journal()).latest
  await db.exec("reset role; update arena_runs set results='{4}' where id='"+attempt.id+"'; set role authenticated")
  const replacement=await startMode('survival')
  const saved=(await journal()).recent[0]
  assert.equal(saved.id,attempt.id)
  assert.equal(saved.interrupted,true)
  assert.equal(saved.passed,false)
  assert.deepEqual(saved.results,[4])
  assert.deepEqual((await journal()).latest,latest)
  for(let i=0;i<2;i++)await row('select interrupt_arena($1)',[replacement.id])
  assert.equal((await journal()).recent[0].interrupted,true)
})

test('server locks plans, checks equipment swaps and preserves retry receipts',async()=>{
  const payload=session('locked','general-training',1,0)
  const copy=()=>structuredClone(payload)
  await assert.rejects(score(payload),/No registered/)
  await assert.rejects(row('select * from training_plans'),/permission denied/)
  await assert.rejects(row('select finalize_session_v31($1)',[payload]),/permission denied/)
  const fake=copy()
  fake.blocks[1].targetReps='1'
  await assert.rejects(register(fake),/plan changed/)
  const short=session('fake-mission')
  short.blocks.splice(1,2)
  short.blocks.forEach((b,i)=>b.blockIndex=i)
  await assert.rejects(register(short),/plan changed/)
  const wrong=session('wrong-week')
  wrong.session.missionId='weekly-cardio-sessions'
  await assert.rejects(register(wrong),/does not match/)
  await register(payload)
  await register(payload)
  await assert.rejects(register(fake),/already locked/)
  await assert.rejects(score(fake),/registered plan/)
  const changed=copy()
  changed.blocks.pop()
  await assert.rejects(score(changed),/registered plan/)
  const credit=copy()
  credit.session.missionId='daily-prescribed-session'
  await assert.rejects(score(credit),/registered plan/)
  const bench=copy()
  Object.assign(bench.blocks[1],{exerciseName:'Incline push-ups',targetReps:'8'})
  await assert.rejects(score(bench),/registered plan/)
  const swapped=copy()
  Object.assign(swapped.blocks[1],{exerciseName:'Knee push-ups',targetReps:'8',completedSets:1,
    completedReps:8,setAmounts:[8],done:true})
  swapped.session.sqs=100
  const receipt=await score(swapped)
  assert.equal((await row('select sqs from session_runs where id=$1',[receipt.sessionRunId])).sqs,67) // one logged set has no between-set rest
  assert.deepEqual(await score(swapped),receipt)
  assert.equal(receipt.awardedCoins,0)
  assert.equal((await row('select exercise_name from session_blocks where session_run_id=$1 and block_index=1',
    [receipt.sessionRunId])).exercise_name,'Knee push-ups')
})

test('training validates restricted and timed variants against the original start',async()=>{
  const timed=session('timed-bound','general-training',1,0,'plank')
  await register(timed)
  Object.assign(timed.blocks[1],{completedSets:1,completedSeconds:30,done:true,setAmounts:[30]})
  await assert.rejects(score(timed),/registered workout duration/)
  await row("select set_movement_limit('upper-body',true)")
  const limited=session('filtered')
  await assert.rejects(register(limited),/plan changed/)
  limited.blocks=limited.blocks.filter(b=>!['Burpees','Push-ups','Plank'].includes(b.exerciseName))
  limited.blocks.forEach((b,i)=>b.blockIndex=i)
  await register(limited)
  await row("select set_movement_limit('upper-body',false)")
})

test('blocking hides standings in both directions, cancels a duel and prevents joining by code',async()=>{
  const rival='00000000-0000-4000-8000-000000000002'
  const as=id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
  const duel=async(action,code)=>(await row('select arena_duel($1) d',[{action,code}])).d
  const board=async()=> (await row('select arena_board() b')).b
  const block=action=>row('select moderate_content($1)',[{action,id:rival}])
  await db.exec(`reset role;
    update arena_duels set cancelled=true;
    update progression_state set rank=pvp_rank('${uid}') where user_id='${rival}';
    insert into arena_runs(user_id,mode,target,movements,goals,period,passed,finished_at)
      select id,'daily','Daily','{push}','{3}',timezone('Asia/Manila',now())::date,true,now()
      from profiles where id in ('${uid}','${rival}') on conflict do nothing;
    set role authenticated`)
  await row('select save_training_preferences($1)',[{publish:true}])
  const invite=await duel('create')
  await as(rival)
  await row("select set_skill_equipped('stealth',false)")
  await row('select save_training_preferences($1)',[{publish:true}])
  const count=(await board()).length
  assert.ok(count>=2)
  assert.equal((await duel('join',invite.code)).state,'scheduled')
  await as(uid)
  await block('block')
  assert.equal((await board()).length,count-1)
  assert.equal(await duel('list'),null)
  const second=await duel('create')
  await as(rival)
  assert.equal((await board()).length,count-1)
  assert.equal(await duel('list'),null)
  await assert.rejects(duel('join',second.code),/unavailable/)
  await as(uid)
  await block('unblock')
  await as(rival)
  assert.equal(await duel('list'),null)
  assert.equal((await board()).length,count)
  await as(uid)
})

test('the live generator and database agree on focus, tier, equipment and short sessions',async()=>{
  const {buildWorkoutPrescriptionFromState}=await import('../../src/services/mockPrescription')
  const {SESSION_ARCHETYPES,buildFocusTarget}=await import('../../src/lib/sessionFocus')
  const {buildDefaultMissionInventory}=await import('../../src/lib/equipmentCatalog')
  const {fitWorkout}=await import('../../src/lib/plan')
  const equipment=buildDefaultMissionInventory([])
  let sequence=0
  for(const [tier,repMultiplier,setReduction] of [
    ['foundation',1,0],['starter',0.9,-1],['builder',1.1,0],['challenger',0.95,0],['performance',1.05,0],
  ]){
    const nextSessionTuning={repMultiplier,setReduction}
    await db.exec('reset role')
    await db.query('update adaptation_profile set next_session_tuning=$1 where user_id=auth.uid()',[nextSessionTuning])
    await db.exec('set role authenticated')
    for(const group of SESSION_ARCHETYPES)for(const focus of group.subFocusOptions){
      const full=buildWorkoutPrescriptionFromState({
        score:{tier},goal:'general',restrictions:[],focusTarget:buildFocusTarget(group.id,focus.id),
        adaptation:{nextSessionTuning,lastPrescribedWorkoutTypes:[]},equipment:{...equipment,preferredMissionLoadoutItemIds:
          sequence%4?equipment.ownedEquipmentItemIds:['bodyweight']},
      }).primary
      for(const b of full.blocks){
        if(/hold|plank|wall sit/i.test(b.exerciseName))assert.equal(typeof b.reps,'string',b.exerciseName)
      }
      for(const budget of [0,5]){
        const {blocks,workoutType}=fitWorkout(full,budget)
        const payload={
          session:{clientRunId:'matrix-'+sequence++,tier,workoutType,missionId:budget?'general-training':'daily-prescribed-session'},
          equipment:full.equipment,blocks:blocks.map((b,blockIndex)=>({
            blockIndex,phase:b.phase,exerciseName:b.exerciseName,restSeconds:b.restSeconds,targetReps:String(b.reps),targetSets:b.sets,
          })),
        }
        try {await register(payload)}
        catch(error){throw new Error([tier,group.id,focus.id,budget,error.message].join(' '))}
      }
    }
  }
},30000)

test('the server and preview agree across every shared daily card and weekly theme',async()=>{
  const {getTrial,weeklyTheme,themes}=await import('../../src/lib/trials')
  const formats=new Set()
  await db.exec('reset role; begin')
  try{
    for(let i=0;i<50;i++){
      const day=new Date(Date.UTC(2027,0,4+i)).toISOString().slice(0,10)
      for(const mode of i%7?['daily']:['daily','weekly']){
        const trial=getTrial('E',mode,day)
        const issued=await row(`insert into arena_runs(user_id,mode,target,movements,goals,period)
          values(auth.uid(),$1,$2,'{push}','{1}',$3) returning movements,goals,theme`,[mode,trial.target,day])
        assert.deepEqual(issued.movements,trial.movements)
        assert.deepEqual(issued.goals,trial.goals)
        if(mode==='daily')formats.add(issued.theme)
        else assert.equal(themes[issued.theme].name,weeklyTheme(day).name)
      }
    }
    assert.equal(formats.size,9)
  }finally{await db.exec('rollback; set role authenticated')}
})

test('weekly relics and daily records come only from the corresponding camera results',async()=>{
  const id='00000000-0000-4000-8000-000000000033'
  await db.exec(`reset role;insert into auth.users(id,email) values('${id}','hunter33@example.org');
    set request.jwt.claim.sub='${id}';set role authenticated`)
  await row('select complete_hunter_onboarding($1)',[{...onboarding,name:'Season Hunter'}])
  const daily=await startMode('daily')
  assert.equal((await journal()).dailyBest,0)
  await clearScoredRun(daily,25)
  assert.equal((await journal()).dailyBest,daily.goals.length)
  const weekly=await startMode('weekly')
  assert.deepEqual((await journal()).collectibles,{})
  await clearScoredRun(weekly,150)
  const stats=await journal()
  assert.deepEqual(stats.collectibles,{[weekly.theme]:1})
  await assert.rejects(startMode('weekly'),/already cleared/i)
  assert.equal(stats.seasonRecord.division,'Open')
  await db.exec("reset role;update progression_state set rank='S' where user_id=auth.uid();set role authenticated")
  await row('select save_training_preferences($1)',[{publish:true}])
  const current=(await row('select arena_board() b')).b.find(p=>p.me)
  assert.equal(current.division,'Open')
  const points=weekly.period.slice(0,7)===stats.season?2:1
  assert.equal(current.clears,points)
  assert.equal(stats.seasonPoints,points)
  assert.equal(stats.seasonClears,2)
  await assert.rejects(row('select * from season_scores'),/permission denied/)
  await db.exec(`reset role;insert into season_scores values
    ('2025-01','${id}','Open',20,true),('2025-01','${uid}','Open',20,true),
    ('2025-01','${teammate}','Open',17,true),('2025-02','${id}','Elite',12,true),
    ('2025-02','${uid}','Elite',18,true);set role authenticated`)
  const record=(await journal()).seasonRecord
  assert.deepEqual(record.podiums.map(p=>p.place),[2,1])
  assert.equal(record.champions.filter(p=>p.month==='2025-01').length,2)
  assert.equal(record.champions.find(p=>p.month==='2025-01' && p.name==='Season Hunter').titles,1)
  await row('select save_training_preferences($1)',[{publish:false}])
  const hidden=(await journal()).seasonRecord
  assert.equal(hidden.champions.some(p=>p.name==='Season Hunter'),false)
  assert.deepEqual(hidden.podiums,record.podiums)
  await db.exec(`set request.jwt.claim.sub='${uid}'`)
})

test('all eight scored exams issue the same sequence as their preview',async()=>{
  const {getTrial,rankRules}=await import('../../src/lib/trials')
  await db.exec('reset role;begin')
  try{
    await db.exec(`insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      select auth.uid(),kind,'Qualification','{push}','{3}','{3}',current_date-200-i*7,true,now()-interval '1 year'
      from generate_series(1,4) i cross join (values('daily'),('weekly')) m(kind)`)
    await db.exec(`insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
      values(auth.uid(),'survival','Survival','{squat,push,plank,squat,push,plank,squat,push,plank}',
        '{4,2,8,8,4,15,12,6,25}','{4,2,8,8,4,15,12,6,25}',current_date-380,true,now()-interval '380 days')`)
    for(const tier of ['E','D','C','B','A','S','SS','SSS']){
      await db.exec('reset role')
      await db.query('update progression_state set rank=$1 where user_id=auth.uid()',[tier])
      const expected=getTrial(tier,'rank','')
      const {physical,quick}=rankRules[expected.target]
      await assessed(quick,physical,quick,physical,physical)
      const run=(await row("select start_arena('rank') data")).data
      await db.exec('reset role')
      const {gate}=await row('select assessment_gate(auth.uid()) gate')
      assert.equal(gate.qualified,true)
      assert.deepEqual(gate.requirements,{strength:physical,stamina:physical,endurance:physical,speed:quick,agility:quick})
      // Every individual stat must meet its minimum, even at Rank D.
      for(const [stat,minimum] of Object.entries(gate.requirements)){
        await db.exec('savepoint under_goal')
        await db.query("update hunter_assessments set scores=scores||jsonb_build_object($1::text,$2::int) where hunter=auth.uid()",[stat,minimum-1])
        await db.exec('set role authenticated')
        await assert.rejects(row("select start_arena('rank')"),/Hunter Assessment/)
        await db.exec('rollback to under_goal;release under_goal')
      }
      assert.equal(run.target,expected.target)
      assert.deepEqual(run.movements,expected.movements)
      assert.deepEqual(run.goals,expected.goals)
    }
  }finally{await db.exec('rollback;set role authenticated')}
})

// Phase 34 uses separate accounts so progress, clock changes and skills cannot leak into the matrix above.
const switchHunter=id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
async function newHunter(n) {
  const id='00000000-0000-4000-8000-0000000000'+n
  await db.exec('reset role')
  await db.query('insert into auth.users(id,email) values ($1,$2)',[id,'hunter'+n+'@example.org'])
  await switchHunter(id)
  await db.exec('set role authenticated')
  await row('select complete_hunter_onboarding($1)',[{...onboarding,name:'Hunter '+n}])
  return id
}

test('rating 5 reduces main volume and both weekly missions register without changing focus',async()=>{
  const {buildWorkoutPrescriptionFromState}=await import('../../src/services/mockPrescription')
  const {buildFocusTarget,deriveGoalFromArchetype}=await import('../../src/lib/sessionFocus')
  const {buildDefaultMissionInventory}=await import('../../src/lib/equipmentCatalog')
  await newHunter(40)
  const receipt=await finish(session('hard','general-training'))
  await row('select record_session_effort($1,5)',[receipt.sessionRunId])
  const tuning=(await row('select next_session_tuning from adaptation_profile where user_id=auth.uid()')).next_session_tuning
  for(const [missionId,workoutType] of [
    ['weekly-cardio-sessions','cardio-endurance'],['weekly-strength-sessions','full-body']
  ]){
    const prescribe=nextSessionTuning=>buildWorkoutPrescriptionFromState({
      score:{tier:'starter'},goal:deriveGoalFromArchetype(workoutType),focusTarget:buildFocusTarget(workoutType),
      equipment:buildDefaultMissionInventory([]),restrictions:[],
      adaptation:{nextSessionTuning,lastPrescribedWorkoutTypes:[]}
    }).primary
    const baseline=prescribe({repMultiplier:1,setReduction:0})
    const next=prescribe(tuning)
    assert.equal(next.workoutType,workoutType)
    const sets=t=>t.blocks.filter(b=>b.phase==='main').map(b=>b.sets)
    assert.ok(sets(next).length>0)
    assert.deepEqual(sets(next),sets(baseline).map(n=>Math.max(1,n-1)))
    assert.ok(sets(next).every(n=>n===1))
    await register({
      session:{clientRunId:'reduced-'+missionId,missionId,workoutType:next.workoutType,tier:next.tier},
      equipment:next.equipment,blocks:next.blocks.map((b,blockIndex)=>({
        blockIndex,phase:b.phase,exerciseName:b.exerciseName,restSeconds:b.restSeconds,targetReps:String(b.reps),targetSets:b.sets,
      })),
    })
  }
})

test('streak bonuses expire before partial and full payouts, with guard and planned rest respected',async()=>{
  await newHunter(41)
  await db.exec(`reset role;
    update progression_state set level=30,last_session_date=now()-interval '15 days',streak_days=60 where user_id=auth.uid();
    insert into skill_equips(user_id,skill_id) values(auth.uid(),'system-devotion'),(auth.uid(),'unbroken-will');
    set role authenticated`)
  for(const run of ['part1','part2','complete']){
    const payload=session(run,'general-training',2,run==='complete'?2:1)
    const receipt=await finish(payload)
    assert.equal(receipt.skillXp,0)
    assert.equal((await profile()).streak_days,run==='complete'?1:0)
    assert.deepEqual(await finish(payload),receipt)
  }
  await db.exec(`reset role;update progression_state set streak_days=60,last_session_date=now()-interval '2 days' where user_id=auth.uid();
    insert into skill_equips(user_id,skill_id) values(auth.uid(),'streak-guard');
    set role authenticated;select save_training_preferences('{"days":[1,2,3,4,5,6,7]}')`)
  assert.equal((await row('select refresh_training_streak() n')).n,60)
  assert.ok((await finish(session('guarded','weekly-strength-sessions'))).skillXp>0)
  assert.equal((await profile()).streak_days,61)
  await db.exec(`reset role;update progression_state set last_session_date=now()-interval '3 days' where user_id=auth.uid();set role authenticated`)
  assert.equal((await row('select refresh_training_streak() n')).n,0)
})

test('overlapping raids require every phase, add personal credit and never score championship points',async()=>{
  await db.exec(`reset role;insert into clans(id,name,tag,membership,leader_name,leader_rank)
    values ('phase-raid','Raiders','PR','open','Hunter 42','A')`)
  const players=[]
  for(let n=42;n<=46;n++){
    players.push(await newHunter(n))
    await db.exec(`reset role;update progression_state set rank='B' where user_id=auth.uid();
      set role authenticated;select join_clan_checked('phase-raid')`)
  }
  const attempts=[]
  for(const id of players.slice(0,3)){
    await switchHunter(id)
    const run=await startMode('raid')
    assert.equal(run.boss_phase,0)
    attempts.push(run)
  }
  for(const [i,id] of players.entries()){
    await switchHunter(id)
    const run=attempts[i]??await startMode('raid')
    assert.equal(run.boss_phase,Math.max(0,i-2))
    await clearScoredRun(run,40,171+i)
    assert.equal((await profile()).iron_fragments,2)
    assert.equal((await forge()).wins,i===4?1:0)
    const stats=await journal()
    assert.equal(stats.raid.damage,2*Math.max(1,i-1))
    assert.equal(stats.raid.hunters,i+1)
    assert.equal(stats.raid.mine,2)
    assert.equal(stats.raidWins,i===4?1:0)
    assert.equal(stats.seasonPoints,0)
    assert.equal(stats.seasonRecord.division,null)
    assert.equal(stats.seasonClears,1)
  }
  await switchHunter(players[0])
  assert.equal((await journal()).raidWins,1)
  await db.exec('reset role; update progression_state set coins=2000,iron_fragments=16 where user_id=auth.uid(); set role authenticated')
  assert.equal((await forge('buy','helm')).wins,1)
  await assert.rejects(forge('buy','plate'),/weekly clan raid wins/)
  assert.equal((await forge()).wins,1)
  assert.ok((await journal()).collection.earned.some(id=>['warden','sovereign'].includes(id)))
  await row('select save_training_preferences($1)',[{publish:true}])
  assert.equal((await row('select arena_board() b')).b.some(p=>p.me),false)
})

test('camera effort updates fatigue once, joins the private calendar and stays separate from mission credit',async()=>{
  const owner=await newHunter(47)
  const fatigue=async()=>(await row('select fatigue_value n from fatigue_state where user_id=auth.uid()')).n
  const before=await fatigue()
  const run=await startMode('rank')
  await clearScoredRun(run,250,177)
  // clearScoredRun retries the last stage.
  assert.equal(await fatigue(),before+18)
  assert.equal((await profile()).total_sessions_completed,0)
  assert.equal((await journal()).seasonPoints,0)
  const today=(await row("select timezone('Asia/Manila',now())::date::text d")).d
  const month=async()=> (await row('select training_month($1) m',[today])).m
  const day=async()=> (await row('select training_day($1) d',[{day:today}])).d
  assert.deepEqual((await month()).days[today],{sessions:1,completed:1,xp:0,seconds:30})
  const [exam]=await day()
  assert.equal(exam.id,run.id)
  assert.equal(exam.arena_mode,'rank')
  assert.deepEqual(exam.blocks.map(b=>b.target),['10','5','15s'])
  assert.deepEqual(exam.blocks.map(b=>b.amounts),[[10],[5],[15]])
  const second=await startMode('survival')
  await db.exec(`reset role; update arena_runs set started_at=now()-interval '3 seconds' where id='${second.id}'; set role authenticated`)
  const heights={up:75,down:-70,level:0}
  const samples=second.cues.map((cue,i)=>[0,250,500].map(ms=>[ms+i*750,heights[cue]]))
  await row('select confirm_presence($1)',[{id:second.id,samples}])
  await db.exec(`reset role; update arena_runs set ready_at=now()-interval '5 seconds' where id='${second.id}';set role authenticated`)
  const frames=Array.from({length:5},(_,i)=>[i*500,i%2?90:170,178,i%2?100:170,i%2?55:80])
  for(let i=0;i<2;i++)await row('select submit_arena_stage($1)',[{id:second.id,stage:1,frames}])
  assert.equal(await fatigue(),before+21)
  assert.deepEqual((await month()).days[today],{sessions:2,completed:1,xp:0,seconds:32})
  assert.equal((await day()).find(r=>r.id===second.id).completed,false)
  const training=await finish(session('same-day','general-training'))
  assert.equal((await month()).days[today].xp,training.awardedXp)
  assert.equal((await day()).length,3)
  await switchHunter(uid)
  assert.ok(!(await day()).some(r=>r.id===run.id))
  assert.deepEqual(await row('select id from player_activity where user_id=$1',[owner]),undefined)
})

test('shared standings count a daily or weekly only in its opening month and before its reset',async()=>{
  const eligible=async(mode,start,end)=>(await row('select championship_trial($1,$2,$3) ok',[mode,start,end])).ok
  assert.equal(await eligible('daily','2026-12-31','2026-12-31T15:59:59Z'),true)
  assert.equal(await eligible('daily','2026-12-31','2026-12-31T16:00:00Z'),false)
  assert.equal(await eligible('weekly','2026-12-28','2027-01-01T10:00:00Z'),false)
  assert.equal(await eligible('weekly','2026-12-07','2026-12-13T15:59:59Z'),true)
  assert.equal(await eligible('weekly','2026-12-07','2026-12-13T16:00:00Z'),false)
  for(const mode of ['rank','raid','survival'])assert.equal(await eligible(mode,'2026-12-07','2026-12-07T04:00:00Z'),false)
})

test('warm-ups cannot build physical stats and partial sets add measured fatigue only once',async()=>{
  await newHunter(51)
  const before=await profile()
  const fatigue=async()=> (await row('select fatigue_value n from fatigue_state where user_id=auth.uid()')).n
  for(let i=0;i<3;i++){
    const warm=await finish(session('warm'+i,'daily-prescribed-session',6,1))
    assert.equal(warm.awardedXp,0)
    assert.equal(warm.missionXp,0)
    assert.deepEqual(warm.statDeltas,{strength:0,stamina:0,speed:0,discipline:0})
  }
  assert.equal((await profile()).strength,before.strength)
  const partial=session('11-push','general-training',1,0)
  Object.assign(partial.blocks[1],{completedSets:1,setAmounts:[11],completedReps:11})
  const start=await fatigue()
  const work=await finish(partial)
  assert.equal(work.awardedXp,0)
  assert.equal(work.loadPoints,3)
  assert.deepEqual(await finish(partial),work)
  assert.equal(await fatigue(),start+3)
  const hold=session('half-hold','general-training',1,0,'plank')
  Object.assign(hold.blocks[1],{completedSets:1,setAmounts:[15],completedSeconds:15})
  assert.equal((await finish(hold)).loadPoints,2)
  assert.equal(await fatigue(),start+5)
  assert.equal((await profile()).total_sessions_completed,0)
})

test('full rest cannot erase activity in either order and sleep remains independent',async()=>{
  await newHunter(52)
  const day=(await row("select timezone('Asia/Manila',now())::date::text d")).d
  const log=(kind,choice)=>row('select log_recovery($1) r',[{kind,choice,day}])
  await db.exec("reset role;update fatigue_state set fatigue_value=40 where user_id=auth.uid();set role authenticated")
  assert.equal((await log('sleep','8')).r.sleep.reduction,16)
  assert.equal((await log('rest','full-rest')).r.rest.reduction,18)
  await finish(session('empty','general-training',1,0))
  assert.equal((await row('select recovery_today() r')).r.rest.reduction,18)
  await finish(session('work','general-training'))
  assert.equal((await row('select fatigue_value f from fatigue_state where user_id=auth.uid()')).f,29)
  await assert.rejects(log('rest','full-rest'),/Activity already/)
  assert.deepEqual((await row('select recovery_today() r')).r,{sleep:{choice:'8',reduction:16}})
  assert.equal((await log('rest','active-recovery')).r.rest.reduction,14)
})

test('a new schedule cannot convert missed training days to planned rest',async()=>{
  await newHunter(53)
  await db.exec(`select save_training_preferences('{"days":[1,2,3,4,5,6,7]}');
    reset role;update training_schedules set effective=effective-7 where hunter=auth.uid();
    update progression_state set streak_days=30,last_session_date=now()-interval '3 days' where user_id=auth.uid();
    set role authenticated;select save_training_preferences(jsonb_build_object('days',
      array[extract(isodow from timezone('Asia/Manila',now()))::int]))`)
  assert.equal((await row('select refresh_training_streak() n')).n,0)
  await finish(session('reset','general-training'))
  assert.equal((await profile()).streak_days,1)
})

test('weekly cardio and daily cardio share the training allowance with strength',async()=>{
  await newHunter(54)
  const cardio=session('cardio','weekly-cardio-sessions')
  assert.equal((await finish(cardio)).missionProgress,.5)
  const daily=session('dailycardio','weekly-cardio-sessions')
  daily.session.missionId='daily-prescribed-session'
  const receipt=await finish(daily)
  assert.equal(receipt.awardedCoins,0)
  assert.equal(receipt.missionXp,0)
  assert.equal((await finish(session('duplicate','weekly-cardio-sessions'))).missionProgress,.5)
  assert.equal((await finish(session('strength','weekly-strength-sessions'))).missionProgress,0)
  await nextTrainingDay()
  assert.equal((await finish(session('strength-next','weekly-strength-sessions'))).missionProgress,.3333)
})

test('benchmark records are camera-scored, private, retry-safe and separate from competitive awards',async()=>{
  const owner=await newHunter(55)
  const start=async move=>(await row('select start_benchmark($1) id',[move])).id
  const before=await profile()
  await db.exec(`reset role;insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,finished_at)
    values(auth.uid(),'rank','D','{squat,push,plank}','{6,3,10}','{4}',current_date,false,now()-interval '1 hour');set role authenticated`)
  assert.equal((await journal()).records.squat.since_exam,null)
  await assert.rejects(start('burpees'),/Unknown benchmark/)
  await row("select set_movement_limit('lower-body',true)")
  await assert.rejects(start('squat'),/restricted/)
  await row("select set_movement_limit('lower-body',false)")
  const id=await start('squat')
  const frames=Array.from({length:19},(_,i)=>[i*500,i%2?90:170,151,i%2?100:170,i%2?55:80])
  const submit=async(key,trace=frames)=>(await row('select submit_benchmark($1) n',[{id:key,frames:trace}])).n
  const advance=()=>db.exec("reset role; update movement_checks set started_at=now()-interval '15 seconds' where finished_at is null;set role authenticated")
  await assert.rejects(submit(id),/timing/)
  await advance()
  assert.equal(await submit(id),9)
  assert.equal(await submit(id),9)
  const recheck=await start('squat')
  await advance()
  await assert.rejects(submit(recheck),/Duplicate movement/)
  await assert.rejects(submit(recheck,frames.map(([ms,...angles])=>[ms+30,...angles])),/Duplicate movement/)
  assert.equal(await submit(recheck,frames.slice(0,11)),5)
  const stats=await journal()
  assert.ok(Date.parse(stats.records.squat.last_at))
  assert.deepEqual(stats.records.squat,{best:9,latest:5,since_exam:9,benchmark:9,checks:2,recent:9,recent_since_exam:9,last_at:stats.records.squat.last_at})
  assert.equal(stats.clears,0)
  assert.equal(stats.seasonPoints,0)
  assert.deepEqual(await profile(),before)
  assert.equal((await row('select fatigue_value n from fatigue_state where user_id=auth.uid()')).n,22)
  const day=(await row("select timezone('Asia/Manila',now())::date::text d")).d
  const activity=(await row('select training_day($1) d',[{day}])).d
  assert.deepEqual(activity.find(r=>r.id===id).blocks[0].amounts,[9])
  await switchHunter(uid)
  await assert.rejects(submit(id),/Restart/)
  assert.equal(await row('select id from movement_checks where user_id=$1',[owner]),undefined)
})

const trainingProgress=async()=> (await row('select training_progress() p')).p
test('empty and warm-up only runs cannot consume or override a hard rating',async()=>{
  await newHunter(60)
  const hard=await finish(session('hard','general-training'))
  const rate=(run,n)=>row('select record_session_effort($1,$2)',[run.sessionRunId,n])
  await rate(hard,5)
  for(const [name,n] of [['warm',1],['empty',0]]){
    const run=await finish(session(name,'general-training',3,n,'push',11))
    await assert.rejects(rate(run,1),/completed training/)
    assert.equal(run.awardedXp,0)
    assert.equal((await row('select next_session_tuning t from adaptation_profile where user_id=auth.uid()')).t.repMultiplier,.9)
  }
  const partial=session('short','general-training',3,1,'push',11)
  Object.assign(partial.blocks[1],{completedSets:1,setAmounts:[3],completedReps:3})
  const receipt=await finish(partial)
  await assert.rejects(rate(receipt,2),/completed training/)
  await rate(receipt,5)
})

test('splitting the same main work cannot increase XP or stats and fatigue scales with sets',async()=>{
  const group=(id,n)=>{
    const item=session(id,'general-training')
    Object.assign(item.blocks[1],{targetSets:n,completedSets:n,completedReps:12*n,setAmounts:Array(n).fill(12)})
    return item
  }
  await newHunter(61)
  const combined=await finish(group('combined',3))
  const fourth=await finish(group('fourth',1))
  assert.equal(combined.loadPoints,11)
  assert.equal(fourth.loadPoints,5)
  assert.equal(combined.statProgress,undefined)
  assert.equal(fourth.statDeltas.strength,0)
  await newHunter(62)
  let xp=0
  for(let i=0;i<3;i++){
    const part=await finish(group('split'+i,1))
    assert.deepEqual(part.statDeltas,combined.statDeltas)
    xp+=part.awardedXp
  }
  assert.equal(xp,combined.awardedXp)
  assert.deepEqual((await finish(group('fourth',1))).statDeltas,fourth.statDeltas)
})

test('weights commit with measured sets, retry once, survive skipped sets and stay private',async()=>{
  await newHunter(63)
  const item=session('loaded','general-training')
  Object.assign(item.blocks[1],{targetSets:3,completedSets:3,completedReps:36,setAmounts:[12,12,12]})
  await register(item)
  for(const invalid of [[1],[0,-1,0],[10,15,10000],['3',null,4]]){
    item.blocks[1].setWeights=invalid
    await assert.rejects(finish(item),/weight measurements/)
  }
  assert.deepEqual((await trainingProgress()).exercises,[])
  item.blocks[1].setWeights=[0,null,12.5]
  const receipt=await finish(item)
  assert.deepEqual(await finish(item),receipt)
  const progress=await trainingProgress()
  const record=progress.exercises[0]
  assert.equal(record.heaviest,12.5)
  assert.deepEqual(record.entries[0].weights,[0,null,12.5])
  assert.equal(record.entries.length,1)
  const day=(await row('select training_day($1) d',[{day:record.last_day}])).d
  assert.deepEqual(day[0].blocks[1].weights,[0,null,12.5])
  assert.equal((await row('select count(*)::int n from weight_logs where user_id=auth.uid()')).n,1)
  await db.exec(`reset role;insert into weight_logs(user_id,exercise_name,weight_kg,set_count,logged_at)
    select auth.uid(),'Dumbbell rows',i,1,now()+i*interval '1 second' from generate_series(1,205) i;
    set role authenticated`)
  const loads=async()=> (await row('select latest_training_weights() w')).w
  assert.deepEqual((await loads()).map(w=>w.weight_kg),[205,12.5])
  await newHunter(64)
  assert.deepEqual(await loads(),[])
  assert.deepEqual((await trainingProgress()).exercises,[])
})

test('ranked queue, one settlement per duel, private mutual rematch and rival history',async()=>{
  const hub=async(action='list',code)=>(await row('select rival_hub($1) r',[{action,code}])).r
  const first=await newHunter(66)
  assert.equal((await hub()).rating,1000)
  assert.ok((await hub('queue')).expires)
  await assert.rejects(row("select arena_duel($1)",[{action:'create'}]),/Leave matchmaking/)
  const second=await newHunter(67)
  const matched=await hub('queue')
  assert.equal(matched.match.state,'scheduled')
  assert.equal(matched.ranked,true)
  assert.equal(matched.expires,null)
  await assert.rejects(hub('queue'),/open duel/)
  await db.exec(`reset role;
    update arena_duels set starts_at=(timezone('Asia/Manila',now())::date-8)::timestamp at time zone 'Asia/Manila',
      ends_at=(timezone('Asia/Manila',now())::date-1)::timestamp at time zone 'Asia/Manila'
      where host='${first}' and guest='${second}';
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,started_at,finished_at)
      select host,'daily','Daily','{push}','{3}','{3}',timezone('Asia/Manila',starts_at)::date,true,
        starts_at+interval '1 hour',starts_at+interval '2 hours' from arena_duels where host='${first}';
    set role authenticated`)
  const lost=await hub()
  assert.equal(lost.rating,984)
  assert.equal(lost.history[0].delta,-16)
  assert.equal((await hub()).rating,984)
  const id=lost.history[0].id
  assert.equal((await hub('rematch',id)).rematch,id)
  await switchHunter(first)
  const won=await hub()
  assert.equal(won.rating,1016)
  assert.equal(won.history[0].requested,true)
  assert.equal(won.history[0].meetings,1)
  assert.equal(won.history[0].wins,1)
  assert.equal(lost.history[0].losses,1)
  assert.ok((await journal()).collection.earned.includes('rival'))
  const again=await hub('rematch',id)
  assert.equal(again.ranked,false)
  assert.equal(again.match.state,'scheduled')
  assert.equal(again.rating,1016)
  await newHunter(68)
  await assert.rejects(hub('rematch',id),/unavailable/)
  assert.ok((await hub('queue')).expires)
  assert.equal((await hub('leave')).expires,null)
})

test('earned seasonal rewards validate order, duplicates, privacy and showcase consent',async()=>{
  const owner=await newHunter(69)
  const save=items=>row('select pin_trophies($1)',[{items}])
  await assert.rejects(save(['prestige']),/earned/)
  await db.exec(`reset role;
    insert into season_scores values ('2024-01','${owner}','Open',12,true),
      ('2024-02','${owner}','Elite',14,true),('2024-03','${owner}','Elite',13,true);
    insert into arena_runs(user_id,mode,target,movements,goals,results,period,passed,started_at,finished_at)
      select '${owner}','daily','Daily','{push}','{3}','{3}',day,true,
        day+interval '2 hours',day+interval '3 hours' from generate_series('2024-04-01'::date,'2024-04-03','1 day') day;
    set role authenticated`)
  const collection=(await journal()).collection
  assert.equal(collection.prestige,3)
  for(const id of ['season-4','season-8','season-12','sprint','podium-1','prestige'])assert.ok(collection.earned.includes(id),id)
  await assert.rejects(save(['prestige','prestige']),/distinct/)
  const pins=['prestige','sprint','season-12']
  await assert.rejects(save([...pins,'season-4']),/three/)
  await save(pins)
  assert.deepEqual((await journal()).collection.pins,pins)
  await assert.rejects(row('select * from trophy_display'),/permission denied/)
  await row('update profiles set share_game_stats=true where id=auth.uid()')
  const viewer=await newHunter(70)
  await db.exec(`reset role;update progression_state set rank='D' where user_id='${owner}';set role authenticated`)
  const read=()=>row('select pins from hunter_styles where id=$1',[owner])
  assert.equal(await read(),undefined)
  await switchHunter(owner)
  await row('select set_showcase(true)')
  await switchHunter(viewer)
  assert.equal(await read(),undefined)
  await db.exec(`reset role;update progression_state set rank='D' where user_id='${viewer}';set role authenticated`)
  assert.deepEqual((await read()).pins,pins)
  await switchHunter(owner)
  await row('select set_showcase(false)')
  await switchHunter(viewer)
  assert.equal(await read(),undefined)
  await switchHunter(owner)
  await save([])
  assert.deepEqual((await journal()).collection.pins,[])
})

test('enrollment, weekly review, comparable days, program targets and lighter fourth week match registration',async()=>{
  await newHunter(65)
  const start=async()=> (await row('select start_training_cycle()::text d')).d
  const shift=async days=>db.exec(`reset role;update training_cycles set started=timezone('Asia/Manila',now())::date-${days} where hunter=auth.uid();set role authenticated`)
  assert.equal((await trainingProgress()).week,0)
  const day=await start()
  assert.equal(await start(),day)
  assert.equal((await trainingProgress()).week,1)
  await finish(session('baseline'))
  await finish(session('repeat'))
  await shift(7)
  assert.deepEqual((await trainingProgress()).targets,{}) // elevated fatigue gates increases
  await db.exec('reset role;update fatigue_state set fatigue_value=10 where user_id=auth.uid();set role authenticated')
  assert.equal((await trainingProgress()).targets['Push-ups'],7)
  await db.exec("reset role;update session_runs set created_at=created_at-interval '1 day' where user_id=auth.uid() and client_run_id='baseline';set role authenticated")
  const progress=await trainingProgress()
  assert.equal(progress.week,2)
  assert.equal(progress.weeks[1].sets,8)
  assert.equal(progress.weeks[2].active,1)
  assert.equal(progress.targets['Push-ups'],8)
  assert.equal(progress.targets.Plank,23)
  const {applyProgram}=await import('../../src/services/trainingProgram')
  const apply=(id,rules)=>{
    const item=session(id)
    const {blocks}=applyProgram({blocks:item.blocks.map(b=>({...b,reps:/^\d+$/.test(b.targetReps)?Number(b.targetReps):b.targetReps,sets:b.targetSets}))},rules,1)
    blocks.forEach((b,i)=>Object.assign(item.blocks[i],{targetReps:String(b.reps),targetSets:b.sets}))
    return item
  }
  await assert.rejects(register(session('stale')),/Training plan changed/)
  await register(apply('build',progress))
  await shift(14)
  assert.equal((await trainingProgress()).week,3)
  await register(apply('challenge',await trainingProgress()))
  await shift(21)
  const light=apply('review',await trainingProgress())
  assert.equal(light.blocks[1].targetSets,1)
  await register(light)
  await shift(28)
  assert.equal((await trainingProgress()).week,5)
  assert.equal(await start(),day)
  assert.equal((await trainingProgress()).week,1)
})

test('manual calibration and direct stat writes are closed',async()=>{
  await newHunter(94)
  const prior=await profile()
  for(const field of ['strength','speed','stamina','discipline','pending_calibration','last_calibration_date']){
    await assert.rejects(db.exec('update progression_state set '+field+'='+field+' where user_id=auth.uid()'),/permission denied/)
  }
  await assert.rejects(row('select complete_stat_calibration($1)',[{strength:100}]),/permission denied/)
  assert.deepEqual(await profile(),prior)
})

test('level milestones grant permanent modifiers across skipped levels and reject unearned titles',async()=>{
  await newHunter(95)
  const equip=name=>row('update progression_state set equipped_title_modifier=$1 where user_id=auth.uid() returning equipped_title_modifier',[name])
  await assert.rejects(equip('Legendary'),/Earn this title/)
  await assert.rejects(db.exec("update progression_state set unlocked_title_modifiers='[]'"),/permission denied/)
  await db.exec('reset role; update progression_state set level=4,xp=150 where user_id=auth.uid(); set role authenticated')
  const receipt=await finish(session('reach-five'))
  assert.equal(receipt.leveledUp,true)
  assert.deepEqual((await profile()).unlocked_title_modifiers,['Focused'])
  await equip('Focused')
  await db.exec('reset role; update progression_state set level=41 where user_id=auth.uid(); set role authenticated')
  const current=await profile()
  assert.deepEqual(current.unlocked_title_modifiers,['Focused','Resolute','Relentless','Fearless','Legendary'])
  assert.equal(current.equipped_title_modifier,'Focused')
  await equip('Legendary')
  await equip(null)
  assert.equal((await profile()).equipped_title_modifier,null)
})

const forge=async(action='view',item,extra={})=>(await row('select forge_hub($1) result',[{action,item,...extra}])).result

test('forge validates prices, set completion, account, ledger, slot and sharing rules',async()=>{
  const owner=await newHunter(96)
  await assert.rejects(db.exec('select * from wallet_events'),/permission/)
  await assert.rejects(db.exec('select * from forge_inventory'),/permission/)
  await assert.rejects(db.exec('update progression_state set hunter_tokens=99'),/permission/)
  await assert.rejects(forge('buy','unknown'),/Unknown item/)
  await assert.rejects(forge('equip','arc'),/Acquire/)
  await assert.rejects(forge('buy','sentinel'),/ten weekly/)
  await assert.rejects(forge('buy','aura'),/Craft all/)
  await assert.rejects(forge('buy','frost'),/rank required/)
  await assert.rejects(forge('buy','ember',{gold:0}),/Insufficient/)
  await db.exec("reset role; update progression_state set rank='C',coins=5000,hunter_tokens=14,iron_fragments=16 where user_id=auth.uid(); set role authenticated")
  assert.equal((await forge('buy','arc')).gold,4820)
  assert.equal((await forge('buy','arc')).gold,4820)
  const rarity=await forge('rarity','arc')
  assert.deepEqual(Object.keys(rarity),['percent'])
  assert.ok(rarity.percent===null||rarity.percent>0)
  await forge('equip','arc')
  const parts=['helm','plate','blade']
  for(const [index,id] of parts.entries()){
    const before=await forge()
    assert.equal(before.wins,index)
    assert.equal(before.items.find(i=>i.item===id).required_wins,index+1)
    await assert.rejects(forge('buy',id,{wins:99,required_wins:0}),/weekly clan raid wins/)
    await assert.rejects(forge('equip',id),/Acquire/)
    assert.deepEqual(await forge(),before)
    await db.exec(`reset role; insert into forge_victories values(auth.uid(),date '2025-01-06'+${7*index}); set role authenticated`)
    const bought=await forge('buy',id)
    assert.equal(bought.wins,index+1)
    assert.equal(bought.items.find(i=>i.item===id).owned,true)
    assert.deepEqual(await forge('buy',id),bought)
  }
  for(const id of ['aura','solar'])await forge('buy',id)
  // Previously crafted items stay usable even on accounts below the new thresholds.
  await db.exec('reset role; delete from forge_victories where hunter=auth.uid(); set role authenticated')
  assert.equal((await forge('buy','blade')).wins,0)
  const result=await forge('equip','blade')
  assert.deepEqual([result.gold,result.iron,result.tokens],[2020,0,2])
  await assert.rejects(forge('buy','veil'),/Insufficient/)
  assert.deepEqual(result.items.filter(i=>i.worn).map(i=>i.item),['blade'])
  const events=await forge('history')
  assert.equal(events.filter(e=>e.reason==='Arc Katana').length,1)
  assert.deepEqual(await forge('history',null,{before:events[0].id}),events.slice(1))
  assert.equal((await journal()).kit[0].item,'blade')
  await db.exec("update profiles set share_game_stats=true where id=auth.uid()")
  const viewer=await newHunter(97)
  await db.exec("reset role;update progression_state set rank='D' where user_id=auth.uid();set role authenticated")
  const read=()=>row('select kit from hunter_styles where id=$1',[owner])
  await assert.rejects(forge('buy','arc',{owner}),/Account changed/)
  assert.equal((await forge()).items.some(i=>i.owned),false)
  assert.equal(await read(),undefined)
  await switchHunter(owner)
  await row('select set_showcase(true)')
  await switchHunter(viewer)
  const {kit}=await read()
  assert.deepEqual(kit.map(i=>i.item),['blade'])
  assert.equal(kit[0].gold,undefined)
  await switchHunter(owner)
  await forge('remove','blade')
  await switchHunter(viewer)
  assert.deepEqual((await read()).kit,[])
})

test('companions require full unique workouts, checked clears and a subsequent mastery clear',async()=>{
  await newHunter(98)
  await db.exec("reset role;update progression_state set coins=1000 where user_id=auth.uid();set role authenticated")
  await forge('buy','ember')
  await forge('equip','ember')
  await finish(session('incomplete','general-training',2,1))
  const pet=async()=>(await forge()).items.find(i=>i.item==='ember')
  assert.equal((await pet()).sessions,0)
  for(let n=0;n<10;n++){
    await nextTrainingDay()
    await finish(session('companionship-'+n,'weekly-strength-sessions'))
  }
  await finish(session('companionship-9','general-training'))
  assert.equal((await pet()).sessions,10)
  assert.ok((await pet()).juvenile)
  await db.exec("reset role;update forge_inventory set clears=14 where hunter=auth.uid();set role authenticated")
  await clearScoredRun(await startMode('weekly'),150,169)
  assert.ok((await pet()).awakened)
  assert.equal((await pet()).ascended,null)
  await clearScoredRun(await startMode('daily'),25,178)
  assert.ok((await pet()).ascended)
  assert.equal((await profile()).hunter_tokens,0)
})

test('Rune Recall rejects replay, pays each length once, preserves best and expires at reset',async()=>{
  const owner=await newHunter(99)
  const play=async(action,extra={})=>(await row('select rune_recall($1) r',[{action,owner,...extra}])).r
  const before=await profile()
  await assert.rejects(play('start',{owner:'other'}),/Account changed/)
  await assert.rejects(db.exec('select * from recall_state'),/permission/)
  const first=await play('start')
  const submit=({ticket,pattern})=>play('check',{ticket,answer:pattern})
  assert.equal((await submit(first)).prize,5)
  await assert.rejects(submit(first),/expired/)
  const game=await play('view')
  assert.equal(game.pattern.length,4)
  assert.equal((await play('check',{ticket:game.ticket,answer:[]})).success,false)
  let round=await play('start')
  for(let length=3;length<=8;length++){
    assert.equal(round.pattern.length,length)
    assert.ok(round.pattern.every(n=>Number.isInteger(n)&&n>=0&&n<4))
    round=await submit(round)
    assert.equal(round.prize,length===3?0:5)
  }
  assert.equal(round.ticket,null)
  assert.equal(round.earned,30)
  assert.equal((await submit(await play('start'))).prize,0)
  const after=await profile()
  assert.equal(after.coins,before.coins+30)
  assert.deepEqual([after.rank,after.xp,after.hunter_tokens],[before.rank,before.xp,0])
  assert.equal((await forge('history')).filter(e=>e.reason==='Rune Recall').length,6)
  const stale=await play('start')
  await db.exec("reset role;update recall_state set played_on=played_on-1 where hunter=auth.uid();set role authenticated")
  await assert.rejects(submit(stale),/expired/)
  const next=await play('view')
  assert.deepEqual([next.best,next.earned,next.ticket],[8,0,null])
})

test('quality uses only measured rest between sets and replays the original score',async()=>{
  await newHunter(93)
  const workout=(id,fraction)=>{
    const input=session(id)
    for(const b of input.blocks)b.restTaken=Array(b.completedSets-1).fill(b.restSeconds*fraction)
    return input
  }
  const full=workout('rest-full',1)
  const invalid=structuredClone(full)
  invalid.blocks[1].restTaken=[61]
  await assert.rejects(finish(invalid),/Invalid rest/)
  await assert.rejects(score({...full,feedback:['just-right','extra']}),/Invalid session feedback/)
  await assert.rejects(score({...full,session:{...full.session,elapsedSeconds:200}}),/Timer exceeds workout/)
  await assert.rejects(row('select finalize_session_v33($1)',[full]),/permission denied/)
  const receipt=await score(full)
  assert.equal(receipt.sqsComponents.restTaken,180)
  assert.equal(receipt.sqsComponents.restBudget,180)
  assert.equal(receipt.sqsComponents.restScore,15)
  assert.equal(receipt.sqs,94)
  assert.deepEqual(await score(workout('rest-full',0)),receipt)
  const skipped=workout('rest-skipped',0)
  skipped.session.pauseSeconds=900
  const second=await finish(skipped)
  assert.equal(second.sqsComponents.restScore,0)
  assert.equal(second.sqs,79)
  const old=await finish(session('unmeasured'))
  assert.equal(old.sqsComponents.restTaken,null)
  assert.equal(old.sqsComponents.restComplianceRatio,0.5)
  const capped=workout('rest-paused',1)
  capped.session.pauseSeconds=901
  assert.equal((await finish(capped)).sqs,60)
})

test('training gear settles once after weekly accounting and dungeon rewards require distinct wins',async()=>{
  const owner=await newHunter(88)
  const gate=async(action,body={})=>(await row('select dungeon_gate($1) d',[{owner,combat:5,action,...body}])).d
  await assert.rejects(db.exec('select * from dungeon_state'),/permission/)
  await assert.rejects(gate('start',{tier:2}),/Rank required/)
  await assert.rejects(gate('view',{owner:uid}),/Sign in/)
  assert.equal((await gate('view')).keys,1)
  await db.exec(`reset role; update progression_state set coins=5000,rank='C',hunter_tokens=20 where user_id=auth.uid();
    set role authenticated`)
  for(const item of ['arc','veil','ember','solar']){
    await forge('buy',item)
    await forge('equip',item)
  }
  const daily=session('gear-daily')
  const receipt=await finish(daily)
  assert.equal(receipt.weeklyUnits,1)
  assert.equal(receipt.awardedCoins,42)
  assert.equal(receipt.gearGold,2)
  assert.ok(receipt.gearXp>0)
  const before=await profile()
  assert.deepEqual(await finish(daily),receipt)
  assert.equal((await profile()).coins,before.coins)
  const partial=await finish(session('gear-partial','general-training',2,1))
  assert.equal(partial.gearXp,undefined)
  assert.equal((await forge()).items.find(i=>i.item==='ember').sessions,1)
  assert.equal((await gate('view')).keys,2)
  for(let i=0;i<3;i++){
    let {fight:f}=await gate('start',{tier:0})
    assert.equal(f.buddy,'ember')
    assert.equal(f.rewarded,i<2)
    await assert.rejects(gate('start',{tier:0}),/Resume/)
    await assert.rejects(gate('move',{nonce:'invalid',move:'attack'}),/Turn changed/)
    assert.equal((await gate('view')).fight.nonce,f.nonce)
    const align=()=>db.exec(`reset role; update dungeon_state set started=clock_timestamp()-interval '1 millisecond'*
      ((fight->>'span')::numeric*(2+(select (point->>0)::numeric from jsonb_array_elements(fight->'path') point where point->>1=fight->>'target')/100)) where hunter=auth.uid(); set role authenticated`)
    await align()
    await assert.rejects(gate('move',{nonce:f.nonce,move:'ult'}),/Choose an action/)
    let last
    while(f.status==='active' && f.turn<35){
      if(!f.boss){
        const next=await gate('advance',{nonce:f.nonce})
        assert.equal(next.keys,2-Math.min(i,2))
        assert.equal(next.fight.wave,f.wave+1)
        f=next.fight
        continue
      }
      last=f.nonce
      await align()
      const move='attack'
      f=(await gate('move',{nonce:last,move,damage:99999,loot:999})).fight
      assert.ok(f.damage<200)
      assert.ok(f.grade>=1)
      await assert.rejects(gate('move',{nonce:last,move}),/Turn changed/)
      while(f.defense){
        await defenseTime(f)
        f=(await gate('defend',{nonce:f.nonce})).fight
        assert.equal(f.block,'perfect')
      }
    }
    assert.equal(f.status,'won')
    assert.equal(f.loot,i<2?30:0)
  }
  assert.equal((await gate('view')).keys,0)
  assert.equal((await profile()).coins,before.coins+60)
  assert.equal((await forge()).items.find(i=>i.item==='ember').clears,0)
  assert.equal((await journal()).clears,0)
  assert.equal((await profile()).rank,'C')
},30000)

test('Warden gear stacks base XP, respects the workout cap and freezes combat gear at entry',async()=>{
  const owner=await newHunter(89)
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r
  await db.exec(`reset role;
    update progression_state set rank='Monarch',coins=5000,iron_fragments=16 where user_id=auth.uid();
    insert into forge_victories select auth.uid(),date '2025-03-03'+7*n from generate_series(0,2) n;
    set role authenticated`)
  for(const item of ['helm','plate','blade']){
    await forge('buy',item)
    await forge('equip',item)
  }
  const daily=await finish(session('warden-training'))
  assert.equal(daily.gearGold,4)
  assert.equal(daily.awardedCoins,44)
  assert.equal(daily.gearXp,Math.round((daily.awardedXp-daily.missionXp-daily.gearXp-daily.skillXp)*.15))
  const opened=await play('start',{tier:8})
  assert.equal(opened.fight.warden,true)
  await forge('remove','helm')
  await db.exec(`reset role; update dungeon_state set started=clock_timestamp()-interval '500 milliseconds',
    fight=fight||'{"span":1000,"path":[[0,0],[100,100]],"target":50,"counter":true,"boss":2000,"maxBoss":2000}' where hunter=auth.uid(); set role authenticated`)
  const burst=await play('move',{nonce:opened.fight.nonce,move:'attack'})
  assert.equal(burst.fight.taken,0)
  assert.equal(burst.fight.energy,undefined)
  assert.equal(burst.fight.block,'shield')
  assert.match(burst.fight.events,/Warden counter/)
  await play('leave',{nonce:burst.fight.nonce})
  const fresh=await play('start',{tier:8})
  assert.equal(fresh.fight.warden,false)
  assert.equal(fresh.keys,2)
  await db.exec(`reset role; update dungeon_state set started=now()-interval '2 seconds',
    fight=fight||'{"hp":1,"crit":0,"enemyHits":1,"boss":2000,"maxBoss":2000}' where hunter=auth.uid(); set role authenticated`)
  const exposed=await play('move',{nonce:fresh.fight.nonce,move:'attack'})
  const loss=await play('defend',{nonce:exposed.fight.nonce})
  assert.equal(loss.fight.status,'lost')
  assert.equal(loss.keys,2)
  assert.equal(loss.fight.loot,0)
  await db.exec("reset role;update dungeon_state set stamp=current_date-1,spent=2 where hunter=auth.uid();set role authenticated")
  assert.equal((await play('view')).keys,2)
})

test('Solar Wings bank one extra companion clear without bypassing mastery',async()=>{
  await newHunter(90)
  await db.exec("reset role;update progression_state set rank='C',coins=2000,hunter_tokens=12 where user_id=auth.uid();set role authenticated")
  for(const item of ['ember','solar']){
    await forge('buy',item)
    await forge('equip',item)
  }
  for(let n=0;n<10;n++){
    await nextTrainingDay()
    await finish(session('wing-'+n,'weekly-strength-sessions'))
  }
  await clearScoredRun(await startMode('daily'),25,179)
  const pet=(await forge()).items.find(i=>i.item==='ember')
  assert.equal(pet.clears,2)
  assert.equal(pet.ascended,null)
})

test('each equipped companion has a distinct gate ability and observes the cooldown',async()=>{
  const owner=await newHunter(91)
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r.fight
  await db.exec(`reset role;
    update progression_state set rank='C' where user_id=auth.uid();
    insert into forge_inventory(hunter,item,slot) select auth.uid(),item,slot from forge_catalog where slot='Companion';
    set role authenticated`)
  let baseSpan
  const checks={
    ember:f=>assert.ok(f.damage>f.attack+6),
    frost:f=>{assert.equal(f.chill,2);assert.ok(Math.abs(f.span-baseSpan-500)<1e-9)},
    storm:f=>assert.match(f.events,/Critical/),
    abyss:f=>assert.equal(f.poison,2),
    shadow:f=>{assert.equal(f.shade,0);assert.match(f.events,/Shade burned/)},
    phoenix:f=>{assert.equal(f.revive,false);assert.match(f.effects,/Reborn/)},
    leviathan:f=>{assert.equal(f.block,'shield');assert.equal(f.taken,0)},
    eternal:f=>assert.ok(f.chill>2),
    sentinel:f=>{assert.equal(f.counter,false);assert.equal(f.taken,6)},
  }
  for(const [item,check] of Object.entries(checks)){
    await forge('equip',item)
    const fight=await play('start',{tier:2})
    assert.equal(fight.buddy,item)
    baseSpan=fight.span
    await db.exec(`reset role; update dungeon_state set started=clock_timestamp()-interval '500 milliseconds',
      fight=fight||'{"crit":0,"target":50,"span":1000,"hit":20,"hp":50,"path":[[0,0],[100,100]],"enemyHits":1,"wave":2,"maxBoss":500,"boss":500}'::jsonb||
        case fight->>'buddy' when 'shadow' then '{"shade":12}'::jsonb when 'phoenix' then '{"hp":1}'::jsonb else '{}'::jsonb end
      where hunter=auth.uid(); set role authenticated`)
    const strike=await play('move',{nonce:fight.nonce,move:'attack'})
    assert.equal(strike.attackType,'pet')
    const result=strike.defense?await play('defend',{nonce:strike.nonce}):strike
    check(result)
    assert.equal(result.petCd,3)
    await assert.rejects(play('move',{nonce:result.nonce,move:'pet'}),/Choose an action/)
    await play('leave',{nonce:result.nonce})
  }
})

async function defenseTime(f,offset=0){
  const elapsed=f.defense.impact+offset
  await db.exec(`reset role;update dungeon_state set started=clock_timestamp()-interval '1 millisecond'*${elapsed}
    where hunter=auth.uid();set role authenticated`)
}

test('timed defense is compulsory, single-use and expires even across reloads',async()=>{
  const owner=await newHunter(92)
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r
  await assert.rejects(play('start',{tier:0,combat:1}),/Update SYSFIT/)
  const start=(await play('start',{tier:0})).fight
  await assert.rejects(play('defend',{nonce:start.nonce}),/No attack/)
  const strike=async f=>{
    await db.exec(`reset role;update dungeon_state set started=clock_timestamp()-interval '500 milliseconds',
      fight=fight||'{"span":1000,"target":50,"path":[[0,0],[100,100]],"crit":0,"intent":"Crush","hit":40,"boss":500,"maxBoss":500,"tier":2,"wave":2,"enemyHits":1}' where hunter=auth.uid();set role authenticated`)
    return (await play('move',{nonce:f.nonce,move:'attack'})).fight
  }
  const first=await strike(start)
  assert.equal(first.turn,start.turn)
  assert.equal(first.hp,start.hp)
  assert.equal((await play('view')).fight.nonce,first.nonce)
  await assert.rejects(play('move',{nonce:first.nonce,move:'attack'}),/Defend/)
  await assert.rejects(play('leave',{nonce:first.nonce}),/Defend/)
  await defenseTime(first)
  const parry=(await play('defend',{nonce:first.nonce})).fight
  assert.equal(parry.block,'perfect')
  assert.equal(parry.taken,0)
  assert.equal(parry.counter,true)
  await assert.rejects(play('defend',{nonce:first.nonce}),/Turn changed/)
  const second=await strike(parry)
  assert.equal(second.damage,second.attack*2)
  await defenseTime(second,-Math.floor(second.defense.radius*.7))
  const good=(await play('defend',{nonce:second.nonce})).fight
  assert.equal(good.block,'dodge')
  assert.equal(good.taken,0)
  assert.equal(good.parries,1)
  assert.equal(good.dodges,1)
  assert.equal(good.energy,undefined)
  const third=await strike(good)
  const early=(await play('defend',{nonce:third.nonce,grade:2,elapsed:third.defense.impact})).fight
  assert.equal(early.block,'early')
  assert.equal(start.resistance,0.0075)
  assert.equal(early.taken,40)
  assert.equal(early.energy,undefined)
  const last=await strike(early)
  await defenseTime(last,600)
  const expired=await play('view')
  assert.equal(expired.expired,true)
  assert.equal(expired.fight.taken,40)
  assert.equal(expired.fight.block,'miss')
  assert.equal(expired.fight.hp,start.hp-80)
  assert.equal((await play('view')).fight.hp,expired.fight.hp)
  await assert.rejects(play('defend',{nonce:last.nonce}),/Turn changed/)
})

test('wave difficulty, speed threshold and two separate blocks are server-side',async()=>{
  const owner=await newHunter('a0')
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r
  const stats=async speed=>{await assessed(speed,50);await db.exec(`reset role;update progression_state set speed=${speed},strength=50,rank='E' where user_id=auth.uid();set role authenticated`)}
  await stats(10)
  let f=(await play('start',{tier:0})).fight
  assert.equal(f.attack,20)
  assert.equal(f.enemySpeed,6)
  assert.equal(f.enemyHits,1)
  await play('leave',{nonce:f.nonce})
  await stats(3)
  f=(await play('start',{tier:0})).fight
  assert.equal(f.wave,0)
  assert.equal(f.enemyHits,2)
  await assert.rejects(play('advance',{nonce:f.nonce}),/Finish/)
  await db.exec(`reset role;update dungeon_state set started=now()-interval '1 second',
    fight=fight||'{"crit":0,"boss":500,"maxBoss":500}' where hunter=auth.uid();set role authenticated`)
  const a=(await play('move',{nonce:f.nonce,move:'attack'})).fight
  assert.equal(a.defense.hit,Math.round(f.hit*(1-f.resistance)))
  assert.equal(a.defense.count,2)
  await defenseTime(a)
  const b=(await play('defend',{nonce:a.nonce})).fight
  assert.equal(b.turn,f.turn)
  assert.equal(b.block,'perfect')
  assert.equal(b.defense.index,2)
  assert.equal(b.defense.hit,a.defense.hit)
  assert.notEqual(b.defense.reverse,a.defense.reverse)
  assert.equal((await play('view')).fight.nonce,b.nonce)
  await assert.rejects(play('move',{nonce:b.nonce,move:'attack'}),/Defend/)
  await assert.rejects(play('defend',{nonce:a.nonce}),/Turn changed/)
  await defenseTime(b,-Math.floor(b.defense.radius*.7))
  const c=(await play('defend',{nonce:b.nonce})).fight
  assert.equal(c.turn,f.turn+1)
  assert.equal(c.taken,0)
  assert.equal(c.counter,true)
  assert.equal(c.defense,undefined)
  await play('leave',{nonce:c.nonce})
  await stats(7)
  const high=(await play('start',{tier:1,higher:false})).fight
  assert.equal(high.enemyHits,2)
  assert.equal(high.higher,true)
  await db.exec(`reset role;update dungeon_state set started=now()-interval '1 second',
    fight=fight||'{"wave":2,"intent":"Crush","hit":50,"boss":450,"maxBoss":500,"crit":0}' where hunter=auth.uid();set role authenticated`)
  const crush=(await play('move',{nonce:high.nonce,move:'attack'})).fight
  await defenseTime(crush,700)
  const follow=(await play('view')).fight
  assert.equal(follow.taken,43)
  await defenseTime(follow,700)
  const missed=(await play('view')).fight
  assert.equal(missed.taken,86)
  assert.equal(missed.boss,crush.boss+10)
  assert.equal(missed.hp,high.hp-86)
  await play('leave',{nonce:missed.nonce})
  await db.exec("reset role;update progression_state set rank='D' where user_id=auth.uid();set role authenticated")
  const normal=(await play('start',{tier:1})).fight
  assert.equal(normal.higher,false)
  assert.equal(high.boss,Math.ceil(normal.boss*1.35))
  assert.ok(high.hit>normal.hit)
})

test('precision combat gives exact damage, earns one power attack, and settles both deadlines',async()=>{
  const owner=await newHunter('a1')
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r
  await assessed(10,50,30,36)
  await db.exec(`reset role; update progression_state set speed=10,stamina=36,discipline=24,strength=50 where user_id=auth.uid();set role authenticated`)
  const start=(await play('start',{tier:0})).fight
  assert.equal(start.agility,30)
  assert.equal(start.attack,20)
  assert.equal(start.attackLimit,4*start.span)
  await assert.rejects(play('move',{nonce:start.nonce,move:'skill'}),/Choose an action/)
  const move=async (f,ms)=>{
    await db.exec(`reset role;update dungeon_state set started=clock_timestamp()-interval '1 millisecond'*${ms},
      fight=fight||'{"boss":500,"maxBoss":500,"target":50,"span":2000,"path":[[0,0],[100,100]]}' where hunter=auth.uid();set role authenticated`)
    return (await play('move',{nonce:f.nonce,move:'attack',grade:2,counter:true})).fight
  }
  const parry=async f=>{
    await defenseTime(f)
    return (await play('defend',{nonce:f.nonce})).fight
  }
  const full=await move(start,1000)
  assert.equal(full.damage,20)
  const power=await move(await parry(full),1000)
  assert.equal(power.damage,40)
  assert.equal(power.counter,false)
  const half=await move(await parry(power),1210)
  assert.equal(half.damage,10)
  assert.equal(half.empowered,false)
  await defenseTime(half,Math.round(half.defense.radius*.7))
  const dodge=(await play('defend',{nonce:half.nonce})).fight
  assert.equal(dodge.taken,0)
  assert.equal(dodge.counter,false)
  const miss=await move(dodge,1800)
  assert.equal(miss.damage,0)
  assert.equal(miss.energy,undefined)
  const primed=await parry(miss)
  const late=await move(primed,primed.attackLimit+100)
  assert.equal(late.damage,0)
  assert.equal(late.timedOut,true)
  assert.equal(late.counter,false)
  assert.ok(late.defense)
  await defenseTime(late,1000)
  const hurt=(await play('view')).fight
  assert.equal(hurt.taken,late.defense.hit)
  await db.exec(`reset role;update dungeon_state set started=now()-interval '15 seconds' where hunter=auth.uid();set role authenticated`)
  const expired=await play('view')
  assert.equal(expired.expired,true)
  assert.ok(expired.fight.defense)
  assert.equal(expired.fight.timedOut,true)
  assert.equal((await play('view')).fight.nonce,expired.fight.nonce)
  await assert.rejects(play('move',{nonce:hurt.nonce,move:'attack'}),/Turn changed/)
})

test('defense stays at full speed from the final juke through parry, dodge and exit',async()=>{
  await db.exec('reset role')
  try {
    for(const [tier,wave,speed,enemySpeed,agility] of [[0,1,10,10,10],[8,2,10,170,10],[1,0,160,10,160]]){
      for(const [intent,second] of [['Strike',false],['Crush',false],['Feint',false],['Strike',true]]){
        for(const chill of [0,2]){
          const f={tier,wave,speed,enemySpeed,agility,intent,chill,defense:{reverse:false}}
          const timing=(await row('select gate_timing($1) r',[f])).r
          // The outgoing attack can have a different Frost state.
          const d=(await row('select gate_window($1,20,$2) r',[{...f,...timing,span:1234},second])).r
          assert.ok(Math.abs(d.radius-timing.outerZone*timing.span/100)<1e-7)
          assert.ok(Math.abs(d.perfect-timing.goldZone*timing.span/100)<1e-7)
          if(second)assert.equal(d.reverse,true)
          const entry=d.impact-d.radius
          const lastTurn=650+(entry-650)*d.path.at(-2)[0]/100
          assert.ok(lastTurn>650 && lastTurn<entry)
          for(const [index,[x,y]] of d.path.slice(0,-1).entries()){
            assert.ok(y<52 && (index===0 || x>d.path[index-1][0]))
          }
          for(const ms of [lastTurn,entry-10,entry,d.impact-d.perfect,d.impact,d.impact+d.perfect,d.impact+d.radius,d.impact+d.radius+10]){
            const expected=68+(ms-d.impact)*d.extent/d.radius
            assert.ok(Math.abs(defensePosition(ms,d,intent)-expected)<1e-6)
          }
        }
      }
    }
  } finally {await db.exec('set role authenticated')}
})

const combatFor=owner=>async (action,extra={})=>
  (await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r

// Align a server-owned snapshot to the gold center without relying on browser timing.
test('automatic assists rest through three hunter swings, even within one combo',async()=>{
  const play=combatFor(await newHunter('b9'))
  let {fight}=await play('start',{tier:0})
  await db.exec(`reset role;update dungeon_state set fight=fight||
    '{"buddy":"ember","power":1,"hunterHits":6,"boss":1000,"maxBoss":1000}' where hunter=auth.uid();set role authenticated`)
  for(const cd of [3,2,1,0,3]){
    fight=await goldSwing(play,fight)
    assert.equal(fight.attackType,cd===3?'pet':'attack')
    assert.equal(fight.petCd,cd)
  }
})

async function goldSwing(play,f,move='attack'){
  await db.exec(`reset role; update dungeon_state set started=clock_timestamp()-interval '500 milliseconds',
    fight=fight||'{"span":1000,"target":50,"path":[[0,0],[100,100]]}' where hunter=auth.uid();set role authenticated`)
  return (await play('move',{nonce:f.nonce,move,swing:999,hunterHits:999})).fight
}

test('hunter chains use fresh clocks, carry actual HP to both later waves and stop on a kill or timeout',async()=>{
  const play=combatFor(await newHunter('b3'))
  await assessed(18,50,50,50)
  const start=await play('start',{tier:0})
  let f=start.fight
  assert.equal(f.hunterHits,3)
  assert.equal(f.enemyHits,1)
  assert.equal(f.swing,1)
  for(let n=1;n<=3;n++){
    const old=f
    f=await goldSwing(play,old)
    assert.notEqual(f.nonce,old.nonce)
    assert.equal(f.turn,1)
    assert.equal(f.boss,old.boss-20)
    assert.equal(f.swing,Math.min(n+1,3))
    assert.equal(!!f.defense,n===3)
    await assert.rejects(play('move',{move:'attack',nonce:old.nonce}),/Turn changed/)
    if(n<3){
      const reload=await play('view')
      assert.equal(reload.fight.swing,n+1)
      assert.equal(reload.fight.nonce,f.nonce)
      await assert.rejects(play('defend',{nonce:f.nonce}),/No attack/)
    }
  }
  const hurt=(await play('defend',{nonce:f.nonce})).fight
  assert.equal(hurt.hp,start.fight.hp-f.defense.hit)
  assert.equal(hurt.swing,1)
  assert.equal(hurt.turn,2)
  f=await goldSwing(play,await goldSwing(play,hurt))
  assert.equal(f.boss,0)
  assert.equal(f.defense,undefined)
  const elite=(await play('advance',{nonce:f.nonce,hp:999})).fight
  assert.equal(elite.hp,hurt.hp)
  assert.equal(elite.energy,undefined)
  assert.equal(elite.swing,1)
  assert.equal(elite.hunterHits,2)
  f=await goldSwing(play,elite)
  await db.exec("reset role;update dungeon_state set started=now()-interval '1 hour' where hunter=auth.uid();set role authenticated")
  f=(await play('view')).fight
  assert.equal(f.timedOut,true)
  assert.equal(f.damage,0)
  assert.equal(f.defense.count,1)
  const second=(await play('defend',{nonce:f.nonce})).fight
  assert.ok(second.hp<hurt.hp)
  f=second
  for(let n=0;n<5 && f.boss;n++){
    f=await goldSwing(play,f)
    if(f.defense){
      await defenseTime(f)
      f=(await play('defend',{nonce:f.nonce})).fight
    }
  }
  assert.equal(f.boss,0)
  const boss=(await play('advance',{nonce:f.nonce})).fight
  assert.equal(boss.wave,2)
  assert.equal(boss.hp,second.hp)
  assert.equal(boss.swing,1)
  assert.equal((await play('view')).fight.hp,boss.hp)
})

test('enemy chains require every reaction, keep one counter, apply a boss drain once and stop on death',async()=>{
  const play=combatFor(await newHunter('b4'))
  await assessed(3,50,55,100)
  const f=(await play('start',{tier:1})).fight
  assert.equal(f.enemyHits,5)
  assert.equal(f.hunterHits,1)
  await db.exec(`reset role;update dungeon_state set fight=fight||'{"wave":2,"intent":"Crush","hit":20,"maxBoss":600,"boss":400}'
    where hunter=auth.uid();set role authenticated`)
  let hit=await goldSwing(play,f)
  const remaining=hit.boss
  let taken=0
  for(let n=1;n<=5;n++){
    const {nonce,defense}=hit
    assert.equal(defense.index,n)
    assert.equal(defense.count,5)
    assert.equal(defense.hit,17)
    assert.equal(hit.turn,1)
    if(n===2 || n===4)await defenseTime(hit)
    else taken+=17
    hit=(await play('defend',{nonce,count:1,index:5})).fight
    assert.equal(hit.taken,taken)
    assert.equal(hit.hp,f.hp-taken)
    assert.equal(hit.boss,remaining+10)
    if(n<5){
      assert.notEqual(hit.defense.reverse,defense.reverse)
      await assert.rejects(play('move',{move:'attack',nonce:hit.nonce}),/Defend/)
      await assert.rejects(play('defend',{nonce}),/Turn changed/)
    }
  }
  assert.equal(hit.turn,2)
  assert.equal(hit.defense,undefined)
  assert.equal(hit.parries,2)
  assert.equal(hit.counter,true)
  assert.equal(hit.effects,'Drained. ')
  hit=await goldSwing(play,hit)
  assert.equal(hit.damage,40)
  assert.equal(hit.counter,false)
  await db.exec(`reset role;update dungeon_state set fight=fight||'{"hp":1}' where hunter=auth.uid();set role authenticated`)
  await defenseTime(hit,2000)
  const lost=(await play('view')).fight
  assert.equal(lost.status,'lost')
  assert.equal(lost.defense,undefined)
  assert.equal(lost.hp,0)
})

test('uncapped scouting agrees with the actual zero-speed encounter, and no minimum window overrides low agility',async()=>{
  const play=combatFor(await newHunter('b5'))
  await assessed(0,50,0,50)
  await db.exec("reset role;update progression_state set rank='Monarch' where user_id=auth.uid();set role authenticated")
  const scout=(await play('view')).scouting[24]
  const f=(await play('start',{tier:8})).fight
  assert.deepEqual(scout,[f.maxBoss,280,280,f.enemyAgility,1])
  assert.equal(f.enemyHits,280)
  assert.ok(f.span<300 && f.span>0)
  assert.ok(f.outerZone<1 && f.goldZone>0)
  const d=(await goldSwing(play,f)).defense
  assert.equal(d.count,280)
  assert.equal(d.extent,f.outerZone)
  assert.ok(d.perfect>0 && d.perfect<d.radius)
  assert.ok(Math.abs(defensePosition(d.impact,d,'Strike')-68)<1e-6)
})

test('a pending phase 72 split hit keeps its deadline and damage before switching to full strikes',async()=>{
  const play=combatFor(await newHunter('b6'))
  await assessed(2,50,50)
  const f=(await play('start',{tier:0})).fight
  await db.exec(`reset role;update dungeon_state set fight=(fight-array['swing','hunterHits','enemyHits'])||
    '{"double":true,"energy":100,"recovery":7,"defense":{"impact":2100,"radius":220,"perfect":85,"hit":5,"reverse":true,"followup":4}}'
    where hunter=auth.uid();set role authenticated`)
  const saved=(await play('view')).fight
  assert.equal(saved.nonce,f.nonce)
  assert.equal(saved.enemyHits,3)
  assert.equal(saved.energy,undefined)
  assert.equal(saved.recovery,undefined)
  assert.equal(saved.defense.count,2)
  assert.equal(saved.defense.impact,2100)
  const second=(await play('defend',{nonce:f.nonce})).fight
  assert.equal(second.defense.hit,4)
  const restored=(await play('defend',{nonce:second.nonce})).fight
  assert.equal(restored.hp,f.hp-9)
  assert.equal((await goldSwing(play,restored)).defense.count,3)
})

test('precision combat separates speed and agility, scales past old limits and upgrades an existing fight',async()=>{
  const owner=await newHunter('a2')
  const play=async(action,extra={})=>(await row('select dungeon_gate($1) r',[{owner,combat:5,action,...extra}])).r
  const fight=(await play('start',{tier:0})).fight
  await db.exec(`reset role; update dungeon_state set started=now()-interval '1 day',
    fight=(fight-array['attackLimit','agility','goldZone','outerZone'])||'{"skillCd":2,"crit":10}' where hunter=auth.uid();set role authenticated`)
  const upgraded=await play('view')
  assert.equal(upgraded.fight.hp,fight.hp)
  assert.equal(upgraded.fight.skillCd,undefined)
  assert.ok(upgraded.elapsed<500)
  await db.exec('reset role')
  try {
    const sample=async (enemySpeed,agility)=>{
      const f={...fight,speed:50,enemySpeed,agility}
      const timing=(await row('select gate_timing($1) r',[f])).r
      const d=(await row('select gate_window($1,20,false) r',[{...f,...timing}])).r
      return {...timing,d}
    }
    const slower=await sample(10,25)
    const faster=await sample(160,25)
    const agile=await sample(160,90)
    const extreme=await sample(100000,0)
    assert.ok(faster.span<slower.span)
    assert.ok(faster.d.radius<slower.d.radius)
    assert.equal(faster.goldZone,slower.goldZone)
    assert.equal(agile.span,faster.span)
    assert.ok(agile.goldZone>faster.goldZone && agile.outerZone>faster.outerZone)
    assert.ok(agile.d.perfect>faster.d.perfect)
    assert.ok(extreme.span>0 && extreme.span<1000 && extreme.goldZone<4.5 && extreme.outerZone<12)
    assert.ok(slower.span>1850 && agile.outerZone>21 && agile.goldZone>7.5)
    assert.ok((await sample(200000,0)).span<extreme.span)
    assert.ok(extreme.d.perfect>0 && extreme.d.radius>extreme.d.perfect)
  } finally {await db.exec('set role authenticated')}
})
