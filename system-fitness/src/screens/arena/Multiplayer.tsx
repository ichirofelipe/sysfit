import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Bot,Camera,ChevronLeft,Coins,Copy,Crown,Shield,Swords,Users} from 'lucide-react';
import {Hub} from '../../components/Hub/Hub';
import {CombatBonuses} from '../../components/HunterKit';
import {TokenIcon,TokenReward} from '../../components/HunterTokens';
import {gate} from '../../lib/hunterArt';
import {meterPosition} from '../../lib/dungeon';
import {useAuthStore} from '../../stores/useAuthStore';
import {multiplayer,modes,rules,type Game,type Action,type Lobby,type MatchOptions,type Room,type Rule} from '../../services/multiplayer';
import {syncSupabasePlayerCompatibilityState} from '../../services/supabasePlayerState';
import type {Stage,Competition} from '../../services/championship';
import {ChampionshipCamera} from './ChampionshipCamera';
import {CameraPlacement} from './CameraPlacement';
import {useCameraTones} from './useCameraTones';
import s from './Arena.module.css';
import m from './Multiplayer.module.css';

type Send=(action:Action,params?:Record<string,unknown>)=>void;
const rounds=['Quarterfinals','Semifinals','Final'];
const label=(room:Room,seat:number)=>seat===room.me?'You':room.players.find(p=>p.seat===seat)?.name??'Hunter';

function Pick({game,options:match,busy,send}:{game:Game;options:MatchOptions;busy:boolean;send:Send}){
  const {balance,relics,tier,stake}=match;
  const fitness=game==='fitness';
  const options:Rule[]=fitness?['squat','push']:['hunter','equal'];
  const [rule,setRule]=useState<Rule>(options[0]);
  const [paid,pay]=useState(false);
  const [code,invite]=useState('');
  const seats=game==='royale'?8:2;
  return <>
    <section className={s.card}>
      <div className={s.head}><h2>Find a match</h2><span className={s.label}>{seats} players</span></div>
      <small>Only PvP rank {tier} opponents. Your five stats can raise your matchmaking rank above your exam rank.</small>
      <div className={s.tabs}>{options.map(v=><button key={v} disabled={busy} aria-pressed={rule===v} onClick={()=>setRule(v)}>{rules[v]}</button>)}</div>
      <p>{fitness?'One camera attempt each. Most full reps in 60 seconds wins. Both hunters perform the same exercise.':
        rule==='hunter'?'Your stats set power, HP, resistance, speed and timing zones. '+(relics?'Equipped relics apply. Companions stay out.':'Gear and companions sit out.'):
        'Everyone starts with 50 in every stat. Gear and companions stay out.'}</p>
      {rule==='hunter' && relics && <Link className={s.back} to="/profile/gear">Review equipped relics →</Link>}
      {fitness && <details><summary>Check your camera setup</summary><CameraPlacement move={rule==='push'?'push':'squat'}/></details>}
      <div className={s.tabs}><button disabled={busy} aria-pressed={!paid} onClick={()=>pay(false)}>Free</button>
        <button disabled={busy} aria-pressed={paid} onClick={()=>pay(true)}>{stake} Gold entry</button></div>
      {paid && <div className={m.pool}><Coins size={22}/><span>Winner takes {seats*stake} Gold<small>Net win +{(seats-1)*stake} · Loss −{stake} · Draw refunded</small></span></div>}
      <button className={s.action} disabled={busy||(paid&&balance<stake)} onClick={()=>send('find',{mode:game,rules:rule,paid})}>
        <Users/>{paid && balance<stake?'Need '+stake+' Gold':paid?'Find a '+stake+' Gold match':'Find a free match'}</button>
      {paid && <small>Charged when everyone is ready. Leaving during play can cost your entry. In-game Gold only.</small>}
    </section>
    <section className={s.card}><h2>Play with friends</h2>
      <button disabled={busy} className={s.secondary} onClick={()=>send('create',{mode:game,rules:rule})}>Create free room · {rules[rule]}</button>
      <form className={m.form} onSubmit={e=>{e.preventDefault();if(!busy&&code.length===10)send('join',{code});}}>
        <input aria-label="Room code" placeholder="Room code" value={code} onChange={e=>invite(e.target.value.toUpperCase().replace(/[^A-F0-9]/g,'').slice(0,10))}/>
        <button disabled={busy||code.length!==10} className={s.secondary}>Join</button>
      </form>
      <small>Friends need PvP rank {tier}. Your name and match results are visible to the room. All matches are unrated.</small>
    </section>
  </>;
}

function Combat({room,offset,busy,send}:{room:Room;offset:number;busy:boolean;send:Send}){
  const marker=useRef<HTMLSpanElement>(null);
  const windowBar=useRef<HTMLSpanElement>(null);
  const [phase,setPhase]=useState({seconds:0,step:'wait'});
  const start=Date.parse(room.starts);
  const span=room.meter!.span;
  useEffect(()=>{
    let raf=0;
    let prior='';
    const draw=()=>{
      const elapsed=performance.now()+offset-start;
      const step=elapsed<0?'wait':elapsed<5000?'attack':elapsed<10000?'defend':'resolve';
      const seconds=Math.max(0,Math.ceil(((elapsed<0?0:elapsed<5000?5000:10000)-elapsed)/1000));
      if(prior!==step+seconds){prior=step+seconds;setPhase({step,seconds});}
      const phaseTime=Math.min(5000,Math.max(0,elapsed-(elapsed>=5000?5000:0)));
      if(marker.current)marker.current.style.left=meterPosition(phaseTime,span)+'%';
      if(windowBar.current)windowBar.current.style.transform='scaleX('+(1-phaseTime/5000)+')';
      raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(raf);
  },[offset,start,span]);
  const attack=phase.step==='attack';
  const defend=phase.step==='defend';
  const locked=attack?room.attacked:defend?room.defended:true;
  const target=defend?room.guard:room.target;
  const mine=room.players.find(p=>p.seat===room.me)!;
  const rival=room.players.find(p=>p.seat===room.rival)!;
  const feedback=room.feedback;
  const idle=feedback?.attack===null && feedback.defense===null;
  const tap=()=>{if(!busy&&!locked)send(attack?'attack':'defend',{stage:room.stage,turn:room.turn});};
  return <section className={s.card+' '+m.battle} data-phase={phase.step}>
    <div className={s.head}><span className={s.label}>{room.mode==='royale'?rounds[room.stage-1]:'Hunter Clash'}</span>
      <b>Exchange {room.turn}/10</b></div>
    <div className={m.duo}>{[mine,rival].map(p=><div key={p.seat}>
      <b>{label(room,p.seat)}</b><progress max={p.max} value={p.hp}/><small>{p.hp} / {p.max} HP {p.counter?' · Power ×2':''}</small>
    </div>)}</div>
    <div className={m.exchange} role="status">{idle?<b>Act this turn to avoid a forfeit</b>:feedback?<>
      <span>{feedback.dealt} dealt</span>
      <b>{mine.counter?'Parry · ×2 ready':feedback.defense===1?'Gold guard':feedback.defense===.5?'Dodge':feedback.attack===1?'Gold strike':feedback.attack===.5?'Glancing hit':'Miss'}</b>
      <span>{feedback.taken} taken</span>
    </>:'Attack first · Defend second'}</div>
    <div className={m.clock}>{phase.step==='wait'?'Get ready':attack?'Attack':defend?'Defend':'Resolving'} {phase.seconds>0&&phase.seconds+'s'}</div>
    <div className={m.window} aria-hidden><span ref={windowBar}/></div>
    <div className={m.meter} data-guard={defend}>
      {[room.meter!.blue,room.meter!.gold].map(zone=><i key={zone} style={{left:(target-zone)+'%',width:zone*2+'%'}}/>)}
      <span ref={marker}/>
    </div>
    <button className={s.action+' '+m.tap} disabled={busy||locked}
      onPointerDown={e=>{if(e.isPrimary&&e.button===0)tap();}} onClick={e=>{if(e.detail===0)tap();}}>
      {defend?<Shield/>:<Swords/>}{!attack&&!defend?'Stand by':locked?'Locked in':defend?'Defend':mine.counter?'Power attack':'Attack'}
    </button>
    <small>{defend?'Gold parries a hit and charges your next attack. Blue dodges.':'Aim for gold to hit at full power. Blue deals half damage.'}</small>
    <CombatBonuses stats={room.gear}/>
  </section>;
}

function Board({room}:{room:Room}){
  const [copied,copy]=useState('');
  const waiting=room.status==='waiting';
  const fitness=room.mode==='fitness';
  return <section className={s.card}>
    <div className={s.head}><h2>{waiting?'Match room':fitness?'Scorecard':room.mode==='royale'?'Tournament':'Hunters'}</h2>
      <span className={s.label}>{room.players.length} / {room.seats}</span></div>
    {waiting && room.code && <button className={s.secondary} onClick={async()=>{
      try{await navigator.clipboard.writeText(room.code!);copy('Copied');}catch{copy('Share this code');}
    }}><Copy/>{room.code} {copied}</button>}
    {room.mode==='royale' && room.status==='playing' && <div className={m.bracket}>
      <span className={s.label}>{rounds[room.stage-1]} · Live</span>
      {Array.from({length:8>>room.stage},(_,i)=>{
        const pair=room.players.filter(p=>!p.out && (p.seat-1)>>room.stage===i);
        if(!pair.length)return null;
        return <div key={i} data-mine={pair.some(p=>p.seat===room.me)}>
          <span>{label(room,pair[0].seat)}</span><b>{pair.length===2?'VS':'→'}</b>
          <span>{pair.length===2?label(room,pair[1].seat):'Advancing'}</span>
        </div>;
      })}
    </div>}
    <div className={s.rows}>{room.players.map(p=><div className={s.row} key={p.seat}>
      <span>#{p.seat} · {label(room,p.seat)}</span>
      <b>{waiting?p.ready?'Ready':'Joined':p.withdrawn?'Forfeit':fitness?
        p.reps!=null?p.reps+' reps':p.done?'Submitted':p.started?'In motion':'Setting up':
        p.out?'Out · R'+p.out:p.seat===room.champion?'Champion':p.hp+' HP'}</b>
    </div>)}</div>
    {room.mode==='royale' && rounds.map((name,i)=>{
      const pairs=room.results.filter(result=>result.stage===i+1);
      return pairs.length>0 && <div key={name}><span className={s.label}>{name}</span>
        {pairs.map(match=><p key={match.pair.join()}>{match.pair.map(n=>label(room,n)).join(' vs ')} · {match.winner?label(room,match.winner)+(i===2?' · Final winner':' · Advanced'):'Both out'}{match.forfeit?' · Forfeit':match.tieBreak?' · Exact tie':''}</p>)}
      </div>;
    })}
  </section>;
}

function Rules({game}:{game:Game}){
  return <details className={s.card}><summary>Match rules</summary>
    {game==='fitness'?<p>Begin within 75 seconds. Each player gets one continuous 60-second attempt with a halfway camera check. Scores stay hidden until both finish. Leaving camera view or switching apps may end your attempt. Camera checks measure motion and cannot confirm identity.</p>:
    <><p>Both hunters attack for five seconds, then defend for five. Tap once per window. Gold attacks deal full damage, blue deals half. Gold defense parries an incoming hit and doubles your next gold strike. Blue dodges. Two idle exchanges forfeit the fight.</p>
    <p>After ten exchanges the higher HP percentage wins. Accuracy breaks ties. Timing uses server arrival, so a stable connection helps.</p>
    {game==='royale'&&<p>Adjacent seeds face off in four simultaneous fights. Winners recover full HP for the next round. Exact ties eliminate both and can give the next opponent a bye.</p>}</>}
    <p>Your PvP rank is the higher of your exam rank and the rank your combined stats qualify for. Each tier uses the total of its five exam minimums. This doesn’t promote your hunter.</p>
    <p>Paid matches deduct the displayed entry at the start. The winner gets the entire pool. Draws and matches with fewer than two participants playing refund entries. Disconnects after starting can count as forfeits.</p>
    <p>After passing the Rank A exam, your first public win each week against another active hunter earns <TokenIcon size={15}/> 1 Hunter Token. AI and private rooms are excluded.</p>
    <p>Ranks E through C can switch to AI practice after 20 seconds alone in a public queue. Practice has no entry fee or Gold prize.</p>
  </details>;
}

export function Multiplayer(){
  const owner=useAuthStore(state=>state.currentUser?.id)??'';
  const [params]=useSearchParams();
  return <LiveRoom key={owner} owner={owner} selected={params.get('game')}/>;
}

function LiveRoom({owner,selected}:{owner:string;selected:string|null}){
  const [state,setState]=useState<{data:Lobby;offset:number}>();
  const [busy,lock]=useState(false);
  const [error,fail]=useState('');
  const [notice,message]=useState('');
  const [confirm,ask]=useState(false);
  const [camera,open]=useState<Stage>();
  const {enableAudio,tone}=useCameraTones();
  const latest=useRef(0);
  const writing=useRef(false);
  const reading=useRef(false);
  const clock=useRef<{room:string;offset:number;latency:number}|null>(null);
  const wallet=useRef<number|undefined>(undefined);
  const [now,setNow]=useState(0);
  const room=state?.data.id?state.data:undefined;
  const game=room?.mode??(selected==='fitness'||selected==='royale'?selected:'clash');
  const load=useCallback(async(action:Action='view',input:Record<string,unknown>={})=>{
    if(!owner||writing.current||(action==='view'&&reading.current))return;
    const seq=++latest.current;
    if(action==='view')reading.current=true;
    if(action!=='view'){writing.current=true;lock(true);message('');ask(false);fail('');}
    const sent=performance.now();
    try{
      const data=await multiplayer(owner,action,input);
      if(seq!==latest.current)return;
      const received=performance.now();
      // Estimate server arrival for the next tap using the last round trip.
      const latency=received-sent;
      const estimate=data.id?Date.parse(data.now)-received+Math.min(450,latency):0;
      if(data.id && (!clock.current || clock.current.room!==data.id || clock.current.latency>latency
          || Math.abs(clock.current.offset-estimate)>1000)){
        clock.current={room:data.id,offset:estimate,latency};
      }
      const offset=clock.current?.offset??estimate;
      setState({data,offset});setNow(received+offset);
      if(wallet.current!==data.balance){
        wallet.current=data.balance;
        void syncSupabasePlayerCompatibilityState(owner).catch(()=>{wallet.current=undefined;});
      }
      if(action==='view')fail(old=>old.startsWith('Reconnect')?'':old);
    }catch(e){
      if(seq===latest.current)fail((action==='view'?'Reconnect · ':'')+(e as Error).message);
    }finally{
      if(action==='view')reading.current=false;
      if(action!=='view'){writing.current=false;lock(false);}
    }
  },[owner]);
  useEffect(()=>{
    void load();
  },[load]);
  const active=room?.status==='playing';
  const waiting=room?.status==='waiting';
  useEffect(()=>{
    if(!state||camera||(!waiting&&!(active&&game==='fitness')))return;
    const timer=setInterval(()=>setNow(performance.now()+state.offset),250);
    return ()=>clearInterval(timer);
  },[state,camera,waiting,active,game]);
  useEffect(()=>{
    if(camera||(!active&&!waiting))return;
    const refresh=()=>{if(!document.hidden)void load();};
    const timer=setInterval(refresh,active&&game!=='fitness'?1200:3000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[active,waiting,camera,game,load]);
  const done=useCallback((_:Competition|undefined,text?:string)=>{
    open(undefined);message(text??'');void load();
  },[load]);
  const send:Send=(action,extra)=>void load(action,{id:room?.id,...extra});
  const mine=room?.players.find(p=>p.seat===room.me);
  const finished=room?.status==='finished';
  const canExit=!active||mine?.out||mine?.withdrawn;
  const pool=(room?.fee??0)*(room?.seats??0);
  const aiWait=room?.aiAt?Math.max(0,Math.ceil((Date.parse(room.aiAt)-now)/1000)):null;
  const move=room?.rules==='push'?'push':'squat';
  if(camera&&room)return <ChampionshipCamera owner={owner} stage={camera} duelId={room.id}
    setupDeadline={Date.parse(room.starts)+75000-state!.offset} tone={tone} done={done}/>;
  return <Hub><div className={m.page}>
    <div className={s.head}><Link className={s.back} to="/arena?group=versus"><ChevronLeft/>Versus</Link>
      {state && <span className={m.gold}><Coins size={16}/>{state.data.balance} Gold</span>}</div>
    {(!active||game==='fitness') && <header className={m.hero} style={{backgroundImage:'linear-gradient(95deg,#07132afc,#0a1b3760),url('+gate(modes[game].art)+')'}}>
      <span className={s.label}>{room?.players.some(p=>p.bot)?'AI practice':'Multiplayer'} · {room?rules[room.rules]:modes[game].caption}{state?.data.tier && ' · PvP '+state.data.tier}</span>
      <h1>{modes[game].name}</h1>
      {room && <b>{pool?room.fee+' Gold entry · '+pool+' Gold prize':'Free match'}</b>}
    </header>}
    {error && <button className={s.secondary} role="alert" onClick={()=>{fail('');void load();}}>{error} · Refresh</button>}
    {notice && <p role="status">{notice}</p>}
    {!state&&!error&&<p role="status">Looking for your room…</p>}
    {state && 'stake' in state.data && <Pick key={game} game={game} options={state.data} busy={busy} send={send}/>}
    {room&&mine&&<>
      {waiting && <section className={s.card}>
        <span className={s.label}>{room.code?'Private room':'Public matchmaking'} · {Math.max(0,Math.ceil((Date.parse(room.expires)-now)/1000))}s left</span>
        <p>{room.players.length<room.seats?'Waiting for more hunters. Keep this screen open.':'The match starts when everyone is ready.'}</p>
        {room.gear && <><small>Relic bonuses lock in when everyone is ready.</small><CombatBonuses stats={room.gear}/></>}
        {game==='fitness' && <details><summary>Camera setup · 75s to align after ready</summary><CameraPlacement move={move}/></details>}
        {pool>0 && <div className={m.pool}><Coins/><span>Winner takes {pool} Gold<small>Entry charged at start · Draw refunded · Forfeit risks {room.fee} Gold</small></span></div>}
        <button className={mine.ready?s.secondary:s.action} disabled={busy} onClick={()=>send('ready',{ready:!mine.ready,fee:room.fee})}>
          {mine.ready?'Cancel ready':pool?'Ready · Pay '+room.fee+' Gold at start':'Ready up'}</button>
        {aiWait!==null && (aiWait>0?<small>AI practice available in {aiWait}s if you’re still alone.</small>:<>
          <button className={s.secondary} disabled={busy} onClick={()=>send('ai',{fee:0})}><Bot size={18}/>Play against AI</button>
          <small>Leave matchmaking for a free practice match. No Gold won or lost.</small>
        </>)}
      </section>}
      {active && game!=='fitness' && (room.meter?<Combat key={room.starts} room={room} offset={state!.offset} busy={busy} send={send}/>:
        <p role="status">{mine.out||mine.withdrawn?'You’re out. Watch the remaining fights or leave.':'Waiting for the other fights to finish…'}</p>)}
      {active && game==='fitness' && <section className={s.card}>
        {mine.done?<strong>Saved · {mine.reps} reps. Waiting for your rival…</strong>:
          mine.withdrawn?<p>Attempt ended. Waiting for your rival.</p>:mine.started?<p>Attempt started. Return to the original camera or wait for the result.</p>:<>
          <h2>{rules[move]} · 60s</h2>
          <p>Start within {Math.max(0,Math.ceil((Date.parse(room.starts)+75000-now)/1000))}s. Keep the camera on throughout. Stop if you feel pain or dizziness.</p>
          <button className={s.action} disabled={busy} onClick={()=>{enableAudio();open({kind:move==='push'?'strength':'speed',move,season:''});}}><Camera/>Set up camera</button>
          <CameraPlacement move={move}/>
        </>}
      </section>}
      {finished && <section className={s.card}>
        <span className={s.label}>Match complete</span>
        <h2><Crown size={22}/> {room.champion===room.me?'Victory':room.champion?label(room,room.champion)+' wins':'No winner'}</h2>
        {room.champion===room.me && <TokenReward source="pvp" eventId={room.id}/>}
        {pool>0 && <strong>{room.champion===null?room.fee+' Gold refunded':room.credit?room.credit+' Gold paid · Net +'+(room.credit-room.fee):'Entry spent · −'+room.fee+' Gold'}</strong>}
      </section>}
      {room.status==='expired' && <p>Room expired. No Gold charged.</p>}
      {(!active||game==='fitness'||game==='royale')&&<Board room={room}/>}
      {canExit?<button className={s.secondary} disabled={busy} onClick={()=>send('leave')}>{finished?'Play again':'Leave room'}</button>:
        !mine.done && (confirm?<div className={s.tabs}>
          <button onClick={()=>ask(false)}>Stay</button><button className={s.danger} disabled={busy} onClick={()=>send('leave',{forfeit:true})}>Confirm forfeit{pool?' · −'+room.fee+' Gold':''}</button>
        </div>:<button className={s.back} onClick={()=>ask(true)}>Forfeit match</button>)}
    </>}
    <Rules game={game}/>
  </div></Hub>;
}
