import { ReceiptSync } from '../../components/ReceiptSync';
import {useCameraTones} from '../arena/useCameraTones';
import {CameraPlacement} from '../arena/CameraPlacement';
import { poseStart, setupGraceMs } from '../../lib/poseStart';
import { pinned } from '../../lib/trophies';
import { prepState, rehearsal } from '../../lib/examProgress';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { gate,exams,rankArt,iconPath,variants } from '../../lib/hunterArt';
import { useRecord } from '../arena/useRecord';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Camera, ChevronLeft } from 'lucide-react';
import { calibrationCue, onePersonCue, extraRound, weeklyTheme, rankRules, raidBoss, practiceTrial, cueText, matchesCue, trialReward, getTrial, counter, MOVES, titleOf, type Frame, type Mode, type Run, type Trial } from '../../lib/trials';
import { getLocalMissionDayKey, readProgression, readActiveRestrictions } from '../../services/sessionPersistence';
import { startBenchmark, submitBenchmark, interruptTrial, confirmPresence, startTrial, submitStage } from '../../services/arena';
import { useAuthStore } from '../../stores/useAuthStore';
import { RankSigil } from '../../components/RankSigil/RankSigil';
import type { Rank } from '../../domain/types';
import { StagePlan, Targets } from '../arena/Arena';
import { CameraStage, type CameraProps } from '../arena/CameraStage';
import type {CameraRate} from '../../lib/cameraSampling';
import s from '../arena/Arena.module.css';

type Phase='intro'|'presence'|'setup'|'countdown'|'active'|'saving'|'rest'|'result'|'error';
export function ExamActiveScreen() {
  const [params]=useSearchParams();
  const owner=useAuthStore(state=>state.currentUser?.id);
  if(!owner)return null;
  return <TrialRoute key={owner+':'+params.toString()} params={params}/>;
}
function TrialRoute({params}:{params:URLSearchParams}) {
  const requested=params.get('mode');
  const mode:Mode=requested==='daily'||requested==='weekly'||requested==='survival'||requested==='raid'?requested:'rank';
  const benchmark=params.get('practice')==='benchmark';
  const drill=benchmark || params.get('practice')==='camera';
  const mock=mode==='rank' && params.get('practice')==='mock';
  const [today]=useState(()=>getLocalMissionDayKey());
  const {record,error}=useRecord();
  const initial=drill?practiceTrial(params.get('move')):getTrial(readProgression().rank,mode,today,record?.stats?.raid.damage);
  const [attempt,setAttempt]=useState(0);
  if(mode==='raid' && !drill && !record?.stats && !(params.has('practice') && (error || record?.legacy)))return <main className={s.stage}>
    <p>{error||'Checking boss phase…'}</p><Link className={s.secondary} to="/arena?mode=raid">Back to raids</Link></main>;
  if(!initial) return <Link className={s.action} to="/arena">Back to Arena</Link>;
  const blocked=restrictedMoves(initial.movements,readActiveRestrictions());
  if(blocked.length)return <main data-hub="" className={s.stage}><section className={s.card}>
    <h1>Trial paused</h1>
    <p>These movements match your restrictions · {blocked.map(m=>MOVES[m].name).join(', ')}</p>
    <Link className={s.secondary} to="/fatigue/injury">Review movement restrictions</Link>
    <Link className={s.action} to="/arena?mode=practice">Browse practice drills</Link>
  </section></main>;
  return <Attempt key={attempt} record={record} today={today} initial={initial} boss={mode==='raid' && !drill?raidBoss(today,record?.stats?.raid.damage):undefined}
    repeat={()=>setAttempt(n=>n+1)} drill={drill} benchmark={benchmark} mock={mock} practice={drill || mock || params.get('practice')==='1'}/>;
}

function Attempt({initial,today,record,practice,drill,benchmark,mock,boss,repeat}:{
  initial:Trial;today:string;record:ReturnType<typeof useRecord>['record'];practice:boolean;drill:boolean;benchmark:boolean;mock:boolean;boss?:ReturnType<typeof raidBoss>;repeat:()=>void;
}) {
  const manual=practice && !drill && !mock;
  const id=useAuthStore(st=>st.currentUser!.id);
  const [phase,setPhase]=useState<Phase>('intro');
  useLayoutEffect(()=>{
    if(['intro','setup','result','error'].includes(phase)) (document.scrollingElement??document.documentElement).scrollTop=0;
  },[phase]);
  const [index,setIndex]=useState(0);
  const [handsFree,setHandsFree]=useState(false);
  const [visible,setVisible]=useState(false);
  const [rate,setRate]=useState<CameraRate>();
  const [aligning,setAligning]=useState(false);
  const [setupProgress,setSetupProgress]=useState(0);
  const [value,setValue]=useState(0);
  const [framing,setFraming]=useState('');
  const [seconds,setSeconds]=useState(0);
  const [message,setMessage]=useState('');
  const [results,setResults]=useState<number[]>([]);
  const [failedSave,setFailedSave]=useState(false);
  const [trial,setTrial]=useState(initial);
  const sequence=rehearsal(trial,results);
  const [offer,setOffer]=useState(false);
  const [alignment,setAlignment]=useState('');
  const [drillResult,setDrillResult]=useState('');
  const measured=useRef({frames:0,detected:0,min:180,max:0,breaks:0,holding:false});
  const setup=useRef(poseStart(drill?initial.movements[0]:'body',drill?900:700));
  const overlay=useRef<HTMLCanvasElement>(null);
  const {enableAudio,tone}=useCameraTones();
  const video=useRef<HTMLVideoElement>(null);
  const [runId,setRunId]=useState('');
  const run=useRef<Run|null>(null);
  const samples=useRef<Frame[]>([]);
  const [prompt,setPrompt]=useState('');
  const [current,setCurrent]=useState(0);
  function feedback(text:string,n:number) {
    setPrompt(text);
    setCurrent(n);
  }
  const count=useRef(counter(trial.movements[0],feedback));
  const deadline=useRef(0);
  const lastSeen=useRef(0);
  const firstSeen=useRef(0);
  const challengeStart=useRef(0);
  const evidence=useRef<number[][][]>([[],[],[]]);
  const [step,setStep]=useState(0);
  const [matching,setMatching]=useState(false);
  const stopped=useRef(false);
  const busy=useRef(false);
  const live=useRef(true);
  const move=trial.movements[index];
  const privateDrill=drill && !benchmark;
  const goal=trial.goals[index];
  const {name,unit,cue}=MOVES[move];
  const liveHold=!manual && move==='plank' && phase==='active';
  const displayed=liveHold?current:value;
  const checking = phase==='saving' || (phase==='error' && failedSave);
  const betweenStages = !practice && (index+1 < trial.goals.length || trial.mode==='survival');
  const camera=!manual && (['setup','presence','countdown','active','rest'].includes(phase) ||
    (checking && betweenStages));
  const best=trial.movements.map(m=>record?.stats?.records?.[m]?.best??record?.stats?.best[m]??0);
  const back=drill?'/arena?mode=practice':'/arena?mode='+trial.mode;
  const practiceHome=trial.mode==='raid'?'/arena?group=dungeons':'/arena';
  const cleared=results.filter((n,i)=>n>=trial.goals[i]).length;
  const banked=trial.mode==='survival' && cleared>=9;
  const passed=benchmark ? results[0]>0 : banked || cleared===trial.goals.length;
  const breakdown=banked ? {...trial,goals:trial.goals.slice(0,results.length),movements:trial.movements.slice(0,results.length)}:trial;
  const theme=weeklyTheme(today);
  const rule=trial.mode==='rank'?rankRules[trial.target]:undefined;
  const locked=!practice && rule && record?.stats && (record.stats.daily<rule.daily || record.stats.weekly<rule.weekly ||
    (trial.target==='Monarch' && !record.stats.collection?.banked));
  function bank(){
    interrupt();
    stopped.current=true;
    setOffer(false);
    setPhase('result');
  }

  const interrupt=useCallback(()=>{
    const attempt=run.current;
    run.current=null;
    // If offline, starting another trial also closes any unfinished attempt.
    if(attempt)void interruptTrial(attempt.id,id).catch(()=>{});
  },[id]);
  function fail(reason:string,retryable=false) {
    if(banked && !retryable){bank();return;}
    setFailedSave(retryable);
    if(!retryable)interrupt();
    stopped.current=!retryable;
    setMessage(reason);
    setPhase('error');
  }
  function timer(next:Phase,length:number) {
    deadline.current=Math.round(performance.now())+length*1000;
    setSeconds(length);
    if(next==='active')tone(960);
    setPhase(next);
  }
  async function start() {
    if(busy.current) return;
    busy.current=true;
    try {
      if(benchmark){
        const key=await startBenchmark(move);
        if(!live.current || stopped.current)return;
        setRunId(key);
      } else if(!practice) {
        const r=await startTrial(trial.mode);
        run.current=r;
        if(!live.current || stopped.current){interrupt();return;}
        if(r.target!==trial.target || r.goals.join()!==trial.goals.join() || r.movements.join()!==trial.movements.join())
          throw new Error('Targets changed. Reopen the Arena. If this repeats, check that the app and database are up to date.');
        if(stopped.current)return;
        if(r.cues?.length!==3)throw new Error('Camera check unavailable. Update the database or restart the local demo to enable it.');
        setRunId(r.id);
        challengeStart.current=Math.round(performance.now());
        setSeconds(40);
        setPhase('presence');
        return;
      }
      timer('countdown',5);
    } catch(e) {fail(e instanceof Error?e.message:'Unable to start trial.');}
    finally {busy.current=false;}
  }
  async function verifyPresence() {
    busy.current=true;
    try {
      if(!await confirmPresence(run.current!.id,evidence.current))throw new Error();
      if(live.current && !stopped.current)timer('countdown',5);
    } catch {fail('Camera check failed. Check your connection, then restart the trial.');}
    finally {busy.current=false;}
  }
  async function finish(n:number) {
    if(busy.current) return;
    busy.current=true;
    setPhase('saving');
    stopped.current=false;
    setFailedSave(false);
    try {
      if(benchmark){
        if(n<1) {fail('No full movement detected. Try a private drill first.');return;}
        const result=await submitBenchmark(runId,samples.current);
        if(!Number.isInteger(result) || result<1)throw new Error('No benchmark receipt. Retry submission.');
        if(!live.current || stopped.current)return;
        setResults([result]);
        samples.current=[];
        setPhase('result');
        return;
      }
      const attempt=run.current;
      if(!practice && !attempt){fail('Attempt ended. Start a new trial.');return;}
      const receipt=attempt && await submitStage(attempt.id,index+1,samples.current);
      if(!live.current || stopped.current) return;
      if(!practice){
        if(!receipt || receipt.id!==attempt?.id || receipt.results?.length!==index+1 ||
           !receipt.results.every((score,i)=>Number.isInteger(score) && score>=0 && score<=trial.goals[i] &&
             (i===index || score===results[i]))) {
          throw new Error('No matching stage receipt. Retry submission.');
        }
        if(receipt.interrupted){fail('This trial was interrupted. Check your Arena history.');return;}
        if(index+1===trial.goals.length && receipt.results[index]>=goal && receipt.passed!==true){
          throw new Error('Waiting for a confirmed result. Retry submission.');
        }
      }
      if(drill){
        const m=measured.current;
        const seen=Math.round(100*m.detected/Math.max(1,m.frames));
        const range=move==='plank'?'Hold interruptions · '+m.breaks:
          (move==='squat'?'Knee':'Elbow')+' angle seen · '+m.min+'° to '+m.max+'°';
        setDrillResult(m.detected?range+' · '+seen+'% of frames tracked':'No usable frames. Check your starting position.');
      }
      const next=receipt?.results ?? [...results,n];
      setResults(next);
      samples.current=[];
      const extend=trial.mode==='survival' && next.length===trial.goals.length && next[index]>=goal && (manual || receipt?.overtime);
      if(next[index]<goal || (next.length===trial.goals.length && !extend)) {
        run.current=null;
        setPhase('result');
        return;
      }
      if(extend){
        const extra=extraRound(next.length/3+1);
        setTrial({...trial,movements:[...trial.movements,...extra.movements],goals:[...trial.goals,...extra.goals]});
        setOffer(true);
      }
      setValue(0);
      setIndex(index+1);
      feedback('',0);
      count.current=counter(extend?'squat':trial.movements[index+1],feedback);
      timer('rest',45);
    } catch(e) {
      if(!live.current || stopped.current)return;
      const retryable=!(e instanceof Error && /Duplicate movement|timing|started too late|live camera check|Movement restricted|No full movement|Restart the benchmark|Attempt ended|Invalid stage|Rank changed/i.test(e.message));
      fail(e instanceof Error?e.message:'Unable to confirm result.',retryable);
    } finally {busy.current=false;}
  }

  const receive=useEffectEvent((frame:Frame|null,height?:number,hint?:string)=>{
    const now=Math.round(performance.now());
    if(stopped.current)return;
    if(phase==='presence' && !busy.current && step<3) {
      const packet=evidence.current[step];
      const ms=now-challengeStart.current;
      const last=packet.at(-1)?.[0];
      const match=!!frame && height!==undefined && matchesCue(run.current!.cues![step],height);
      setMatching(match);
      if(!match || (last!==undefined && ms-last>500))packet.length=0;
      if(match && (last===undefined || ms-last>=75)) {
        packet.push([ms,height]);
        if(packet.length>=3 && ms-packet[0][0]>=450){
          tone(720);
          setMatching(false);
          setStep(step+1);
          if(step===2)void verifyPresence();
        }
      }
    }
    if(phase==='setup'){
      const state=setup.current(frame,hint,now);
      setSetupProgress(handsFree?Math.min(100,state.elapsed/20):state.progress);
      setAligning(state.tracking);
      setFraming(state.tracking?'Hold position':state.hint);
      setAlignment(!state.tracking?state.hint:state.ready?'Camera aligned · ready for practice':'Hold this position for one second.');
      setVisible(state.ready);
      if(frame)lastSeen.current=now;
      firstSeen.current=state.tracking?now-state.elapsed:0;
      if(handsFree && state.ready && state.elapsed>=2000 && !busy.current)void start();
      return state.tracking;
    }
    setFraming(hint??'');
    if(drill && phase==='active' && !busy.current){
      const m=measured.current;
      m.frames++;
      if(frame){
        m.detected++;
        const angle=frame[move==='squat'?1:2];
        m.min=Math.min(m.min,angle);m.max=Math.max(m.max,angle);
        const aligned=!calibrationCue(move,frame);
        if(m.holding && !aligned)m.breaks++;
        m.holding=aligned;
      }
    }
    if(!frame) {
      if(now-lastSeen.current<=setupGraceMs && hint!==onePersonCue)return visible;
      firstSeen.current=0;
      setVisible(false);
      return;
    }
    if(!privateDrill && phase==='active' && now-lastSeen.current>900) {
      fail('Tracking interrupted. Retry with your body in frame.');return;
    }
    if(!firstSeen.current || now-lastSeen.current>900) firstSeen.current=now;
    lastSeen.current=now;
    setVisible(now-firstSeen.current>=700);
    if(phase!=='active' || busy.current) return;
    frame[0]=Math.max(0,frame[0]-(deadline.current-240000));
    if(frame[0]>240000) return;
    if(!practice || benchmark)samples.current.push(frame);
    const score=count.current(frame);
    if(score>value && (move!=='plank' || score%5===0 || score===goal))tone(700);
    setValue(score);
    if(!benchmark && score>=goal) void finish(score);
  });
  const update=useEffectEvent(()=>{
    const now=performance.now();
    if(camera && document.hidden) {
      fail('The exam was interrupted. Return to the Arena to retry.');return;
    }
    if(checking && camera && now-lastSeen.current>8000){
      fail('Tracking lost while checking the stage. Review your Arena history before restarting.');return;
    }
    if(phase==='presence'){
      const left=40-Math.floor((now-challengeStart.current)/1000);
      setSeconds(Math.max(0,left));
      if(left<=0 && !busy.current)fail('Camera check timed out. Restart when you are ready.');
      return;
    }
    if(phase==='setup'){
      if(now-lastSeen.current>setupGraceMs){
        setVisible(false);
        setAligning(false);
        if(drill)setAlignment('Waiting for a steady camera signal…');
      }
    }
    if(!['rest','active','countdown'].includes(phase))return;
    if((!practice || mock) && phase!=='active' && now-lastSeen.current>8000) {
      fail('Tracking lost between stages. Keep one person in view during rests and countdowns.');return;
    }
    if(privateDrill && phase==='active' && now-lastSeen.current>900){
      setVisible(false);
      setCurrent(0);
      if(!framing)setFraming('Return to the starting position to resume.');
    }else if(!manual && phase==='active' && now-lastSeen.current>900) {
      fail('Tracking lost. Please retry with one person fully visible.');return;
    }
    const left=Math.max(0,Math.ceil((deadline.current-now)/1000));
    setSeconds(left);
    if(!manual && phase!=='active' && now-lastSeen.current>900)setVisible(false);
    if(left>0)return;
    if(offer){bank();return;}
    if(phase==='active') void finish(value);
    else if(!manual && (!visible || now-lastSeen.current>900)) {
      // Give players time to reposition before starting the scored clock.
      if(now-deadline.current>=8000) fail('Could not see one full body. Adjust your camera and retry.');
    }
    else timer('active',240);
  });
  useEffect(()=>{
    live.current=true;
    const clock=setInterval(()=>update(),150);
    const check=()=>update();
    document.addEventListener('visibilitychange',check);
    return ()=>{live.current=false;interrupt();clearInterval(clock);document.removeEventListener('visibilitychange',check);};
  },[interrupt]);
  useEffect(()=>{
    if(!camera || !navigator.wakeLock)return;
    let cancelled=false;
    let lock:WakeLockSentinel|undefined;
    void navigator.wakeLock.request('screen').then(handle=>{
      if(cancelled) void handle.release();
      else lock=handle;
    }).catch(()=>{ /* Unsupported or low power mode. */ });
    return ()=>{cancelled=true;void lock?.release();};
  },[camera]);
  useEffect(()=>{
    if(offer || (phase!=='rest' && phase!=='countdown') || seconds<1 || seconds>3)return;
    tone(440);
    const voice=window.speechSynthesis;
    if(!voice || typeof SpeechSynthesisUtterance==='undefined' || voice.speaking || voice.pending)return;
    try{
      const cue=new SpeechSynthesisUtterance(String(seconds));
      cue.lang='en-US';
      let finished=false;
      cue.onend=cue.onerror=()=>{finished=true;};
      voice.speak(cue);
      return ()=>{if(!finished && (voice.speaking || voice.pending))voice.cancel();};
    }catch{ /* Countdown tones still work without a speech engine. */ }
  },[offer,seconds,phase,tone]);
  const cameraError=useEffectEvent(()=>fail('Camera unavailable. Check permissions and lighting or use private practice.'));
  const pushStage=useEffectEvent(()=>move==='push' && phase!=='presence' && (phase!=='setup'||drill||mock));
  const includesPush=initial.movements.includes('push');
  const cameraMove=useEffectEvent(()=>phase==='presence'||(phase==='setup' && !drill && !mock)?undefined:move);
  useEffect(()=>{
    if(!camera || !video.current) return;
    const controller=new AbortController();
    const target=video.current;
    const problem=()=>{if(!controller.signal.aborted) cameraError();};
    void import('../arena/camera').then(({capture})=>{
      if(!controller.signal.aborted) return capture(target,controller.signal,(f,height,hint)=>receive(f,height,hint),problem,overlay.current,
        undefined,includesPush?()=>pushStage():undefined,()=>cameraMove(),{onRate:setRate});
    }).catch(problem);
    return ()=>controller.abort();
  },[camera,includesPush]);

  const roundChoice=offer && <>
    <strong>{cleared} stages secured{practice?'':' · '+trialReward(trial)}</strong>
    {!practice && [9,12,18].includes(cleared) && <span className={s.tag}>
      {pinned(['endless-'+cleared])[0]?.title} · Milestone reached
    </span>}
    <p>Choose before this rest ends, or finish here. Extra rounds count toward your record and fatigue.</p>
    <button className={s.action} onClick={()=>setOffer(false)}>Continue to round {index/3+1}</button>
    <button className={s.secondary} onClick={bank}>Finish with {cleared} stages</button>
  </>;
  const endStage=phase==='active' && <button className={s.secondary} disabled={(!manual && seconds>=239) || (benchmark && !value)}
    onClick={()=>void finish(value)}>{benchmark?'Save benchmark · ':'End stage with '}{value} {unit}</button>;
  const stageLabel=(trial.mode==='survival'||trial.target==='Monarch'?'Round '+(1+Math.floor(index/3))+' · ':'')+'Stage '+(index+1)+' / '+trial.goals.length;
  if(camera){
    const setup=phase==='setup',presence=phase==='presence',active=phase==='active';
    const preparing=phase==='rest'||phase==='countdown';
    const standing=presence || (setup && !drill && !mock);
    const aligned=visible || (setup && aligning);
    const warning=phase==='error' || (!aligned && !checking && (!!framing || !setup));
    const label=benchmark?'Benchmark':drill?'Private practice':mock?'Mock exam':titleOf(trial);
    const hud:Partial<CameraProps>={};
    if(setup){
      hud.hint=drill?alignment:visible?'Body detected':framing;
      hud.detail=handsFree?'Hold still for 2 seconds to start automatically.':standing?
        'Stand side-on with your wrists and ankles visible for the hand check.':move==='push'?'Front or side view. Keep both hands in frame.':'Front or side view. Show your whole body.';
      hud.progress={label:'Starting pose progress',percent:setupProgress};
    }else if(presence){
      hud.hint=step===3?'Checking…':cueText[run.current!.cues![step]];
      hud.detail=matching?'Hold still…':framing||'Stand upright. Use the hand closest to the camera.';
      hud.clock={label:'Time left',seconds};
      hud.progress={label:'Hand checks',percent:100*step/3};
    }else if(checking){
      hud.hint=phase==='saving'?'Checking stage… Stay in view.':'Stay in view while you retry.';
    }else{
      hud.clock={label:active?'Remaining':phase==='rest'?'Rest':'Get ready',seconds};
      hud.hint=active?(visible?prompt||cue:framing||'Tracking interrupted · move into frame'):
        !seconds?'Return to frame to begin. Hold still for a moment.':!visible?framing||'Return to view':cue;
      if(active){
        hud.metric={value:displayed,unit,goal:benchmark?undefined:goal};
        hud.detail=liveHold?'Best hold · '+value+'s':benchmark?'Personal best · '+(best[0]||'–')+' '+unit:undefined;
        hud.progress=benchmark?undefined:{label:'Stage progress',percent:100*displayed/goal};
      }else if(!practice && !visible)hud.detail='Return within eight seconds to keep your trial active.';
      else if(!benchmark)hud.detail='Target · '+goal+' '+unit;
    }
    const status=phase==='error'?'Retry':checking?'Saving':warning?'Adjust':active?'Live':presence?'Hand check':
      phase==='rest'?'Rest':aligned?'Aligned':'Setup';
    return <CameraStage video={video} canvas={overlay} rate={rate} label={presence?'Camera check · '+Math.min(step+1,3)+' / 3':drill?label:label+' · '+stageLabel}
      name={name} status={status} tone={warning?'warning':aligned?'tracking':'waiting'}
      image={setup||preparing?'/arena/pose-'+(standing?0:{squat:0,push:3,plank:5}[move])+'.webp':undefined}
      detail={hud.detail} progress={hud.progress} metric={hud.metric} clock={hud.clock} hint={hud.hint||'Opening camera…'}>
      {setup && <button className={s.action} disabled={!visible} onClick={()=>void start()}>
        {benchmark?'Start benchmark':mock?'Start mock exam':drill?'Start practice countdown':'Start camera check'}
      </button>}
      {phase==='error' && <><p role="alert" className={s.danger}>{message}</p>
        <button className={s.action} onClick={()=>void finish(value)}>Retry submission</button>
        {!practice && <Link className={s.secondary} to={'/exam/active?mode='+trial.mode+'&practice=1'}>Switch to private practice</Link>}
      </>}
      {roundChoice}
      {endStage}
      {banked && phase!=='saving' && !offer && <button className={s.secondary} onClick={bank}>Finish with {cleared} stages</button>}
      {!banked && <Link className={s.secondary} to={back}>{phase==='error'?'Back to Arena':'Stop and leave'}</Link>}
    </CameraStage>;
  }

  return <main data-hub="" className={s.stage}>
    <div className={s.head}><Link className={s.back} to={back}><ChevronLeft/>Arena</Link>
      <span className={s.tag}>{benchmark?'Saved benchmark':mock?'Mock exam':practice?'Private practice':'Camera trial'}</span></div>
    <h1>{benchmark?name+' benchmark':boss?.name??titleOf(trial)}</h1>
    {phase==='intro' && <section className={s.card}>
      <span className={s.label}>{exams[trial.target]??'Bodyweight challenge'}</span>
      {benchmark?<p>{cue} Keep counting beyond exam targets. End the check when you choose. We save {move==='plank'?'your longest continuous hold':'your completed reps'}.</p>:trial.goals.length>3?<><StagePlan trial={trial}/>
        <details><summary>Movement guide</summary><Targets trial={trial}/></details>
      </>:<Targets trial={trial}/>}
      {boss && !practice && <p><strong>{boss.ability}</strong> · {boss.detail} Clear all {trial.goals.length} stages for 2 personal damage, 40 Gold, one Token and 2 Iron Fragments. Each phase adds clan damage once. Finish before midnight UTC+8 in the same clan.</p>}
      {!manual && <CameraPlacement move={drill||mock?move:'squat'}/>}
      <p>Warm up before you begin. Set your device on a stable surface. Stop if you feel unwell.</p>
      <p>Up to four minutes per stage. Rest for 45 seconds between movements. Stay in view and keep this screen active.</p>
      {benchmark ? <p>We send timestamps and joint angles for scoring. Your private result, active time and a recording fingerprint are saved. Video stays on your device. A saved check adds 6 fatigue points and earns no rewards.</p> :
      mock ? <p>Rehearse the full rank sequence on camera. Results stay on this device for this attempt only. No qualification, rewards or promotion.</p> :
      drill ? <p>Practice with live form cues. Video and movement samples stay on your device. No rewards, rank changes or saved attempts.</p> : practice ? <p>Log each stage yourself. Practice results stay here and cannot change your rank.</p> :
      <p>Video stays on this device. Follow three short hand prompts before the countdown. We send wrist heights, timestamps and joint angles for scoring. We keep trial results and a fingerprint of each cleared stage to detect duplicates. Keep one person in view throughout the trial. You have up to eight seconds to reposition during breaks.</p>}
      {!manual && <label><input type="checkbox" checked={handsFree} onChange={e=>setHandsFree(e.target.checked)}/> Hands-free start after 2 seconds in view</label>}
      {rule && <p>{rule.brief}</p>}
      {trial.mode==='survival' && <p>{practice?'Rehearse the first nine stages.':'Clear nine stages to secure the daily result.'} Choose each bonus round during the rest. Your best stage count survives a miss.</p>}
      {locked?<Link className={s.action} to="/arena?mode=rank">View exam qualifications</Link>:<button className={s.action} onClick={()=>{enableAudio();if(manual)void start();else setPhase('setup');}}>
        {manual?'Begin practice':<><Camera/>Enable camera</>}</button>}
    </section>}
    {manual && ['rest','countdown','active'].includes(phase) && <section className={s.card}>
      <div className={s.head}><span className={s.label}>{stageLabel}</span>
        <strong>{phase==='active'?'Remaining':phase==='rest'?'Rest':'Get ready'} · {seconds}s</strong></div>
      <h2>{name}</h2>
      {phase==='rest' && <img src={'/arena/pose-'+({squat:1,push:3,plank:5}[move])+'.webp'} width="105" style={{borderRadius:12,margin:'auto'}} alt={name+' setup'}/>}
      <p>{cue}</p>
      <div className={s.count}>{displayed} / {goal} <small>{unit}</small></div>
      <div className={s.meter}><div style={{width:100*displayed/goal+'%'}}/></div>
      {phase==='active' && <div className={s.split}>
        <button className={s.secondary} onClick={()=>setValue(Math.max(0,value-1))}>−1</button>
        <button className={s.secondary} onClick={()=>setValue(Math.min(goal,value+1))}>+1 {unit}</button>
        <button className={s.action} onClick={()=>void finish(goal)}>Target reached</button>
      </div>}
      {roundChoice}
      {!offer && phase!=='active' && <button className={s.secondary} onClick={()=>timer('active',240)}>Start now</button>}
      {endStage}
    </section>}
    {phase==='saving' && <p role="status">Checking stage…</p>}
    {phase==='result' && (!practice || benchmark) && <ReceiptSync userId={id}/>}
    {phase==='result' && benchmark && <section className={s.card+' '+s.accent}>
      <span className={s.label}>Camera benchmark saved</span>
      <div className={s.count}>{results[0]} <small>{unit}</small></div>
      <strong>{results[0]>best[0]?'New personal best':'Personal best · '+best[0]+' '+unit}</strong>
      <p>Previous best · {best[0]||'–'} {unit}. Your activity and exam preparation have been updated.</p>
      <Link className={s.action} to="/arena?mode=rank">View exam preparation</Link>
      <Link className={s.secondary} to={back}>Practice grounds</Link>
    </section>}
    {phase==='result' && !benchmark && <section className={s.card}>
      <span className={s.label}>{mock?'Mock exam · Practice only':practice?'Practice summary':'Camera-checked result'}</span>
      <div className={s.result} style={{backgroundImage:'url('+(boss?.art??gate(trial.target))+')'}}>
      {passed && !practice && trial.mode==='rank' && <div className={s.honor}>
        <RankSigil rank={trial.target as Rank} size={128}/>
        <h2>{exams[trial.target]}</h2>
        <Link className={s.secondary} to="/profile/achievements?view=trophies">Equip {pinned(['rank-'+trial.target])[0]?.title} title &amp; frame</Link>
        <span className={s.tag}>All {cleared} stages cleared · {trialReward(trial)}</span>
      </div>}
      <h2>{!passed?'Trial incomplete':practice?'Practice complete':trial.mode==='rank'?'Promoted to Rank '+trial.target:'Challenge cleared'}</h2>
      {passed && !practice && trial.mode!=='rank' && <strong>{trialReward(trial)}</strong>}
      </div>
      {passed && !practice && trial.mode==='rank' && <Link className={s.spotlight} to="/profile?choose=picture">
        <span style={{display:'flex'}}>{variants.map(variant=><img key={variant} alt="" width={41} height={41}
          style={{borderRadius:'50%',border:'2px solid #193b5e',marginRight:-7}}
          src={iconPath(rankArt(trial.target as Rank,variant))}/>)}</span>
        <span><span className={s.label}>Rank {trial.target} portraits unlocked</span><strong style={{display:'block'}}>Choose profile picture →</strong></span>
      </Link>}
      {passed && !practice && trial.mode==='weekly' && <div className={s.spotlight}>
        <img src={'/arena/icon-'+theme.icon+'.webp'} width="58" alt=""/>
        <div><span className={s.label}>Weekly relic earned</span><h2>{theme.name}</h2></div>
      </div>}
      {trial.mode==='daily' && !practice && record?.stats && cleared>record.stats.dailyBest && <strong>New combination record · {cleared} stages</strong>}
      {trial.goals.length>3?<details><summary>Stage breakdown</summary><Targets trial={breakdown} results={results}/></details>:<Targets trial={trial} results={results}/>}
      {mock && <div className={s.card}>
        <span className={s.label}>Sequence review · {sequence.cleared} / {trial.goals.length} cleared</span>
        {sequence.focus?<><p>Stage {sequence.cleared+1} · {MOVES[sequence.focus].name} · {results[sequence.cleared]??0} / {trial.goals[sequence.cleared]} {MOVES[sequence.focus].unit}</p>
          {sequence.repeat && <small>You cleared this movement earlier. Rehearse the later set in sequence.</small>}
          <Link className={s.secondary} to="/session/focus" state={prepState(sequence.focus)}>Train {MOVES[sequence.focus].name.toLowerCase()}</Link></>
          :<p>All stages cleared in order. A scored rank exam is required for promotion.</p>}
        <small>This practice summary ends when you leave.</small>
      </div>}
      {!passed && !practice && trial.mode==='rank' && <Link className={s.secondary} to="/arena?mode=rank">Review exam preparation</Link>}
      {!passed && !practice && <Link className={s.secondary} to={'/exam/active?practice=camera&move='+move}>Practice {name.toLowerCase()} privately</Link>}
      {!practice && record && results.map((n,i)=>n>best[i] && n===Math.max(...results.map((x,j)=>trial.movements[i]===trial.movements[j]?x:0)) && <strong key={i}>Personal best · {MOVES[trial.movements[i]].name} · {n} {MOVES[trial.movements[i]].unit}</strong>)}
      {!passed && !mock && <p>Next focus · {name}. {practice?'Try this movement in your next session.':'Review your next training day for practice options.'}</p>}
      {passed && !practice && (trial.mode==='rank' || readProgression().rank!=='E') &&
        <Link className={s.secondary} to="/feed" state={{achievement:runId,draft:boss?'I contributed to the fight against '+boss.name+' in our clan raid!':'I cleared the '+titleOf(trial)+'!'}}>Post to Community</Link>}
      {passed && !practice && trial.mode==='rank' && <Link className={s.secondary} to="/social/share">Share rank card</Link>}
      {drill && <><span className={s.label}>Camera feedback</span><strong>{drillResult}</strong>
        <p>{move==='plank'?'The longest continuous hold counts. Breaking alignment starts a new hold.':
          move==='squat'?'The counter looks for both hip and knee flexion between two upright positions.':
            'The counter looks for an elbow bend followed by full extension while your body stays aligned.'}</p></>}
      {drill && <button className={s.secondary} onClick={repeat}>Practice again</button>}
      {trial.mode==='survival' && <p>{cleared} stages cleared{!practice && cleared>(record?.stats?.survivalBest??0)?' · New survival best':''}</p>}
      {trial.mode==='raid' && passed && !practice && <Link className={s.secondary} to={back}>View raid · +2 personal credit</Link>}
      <Link className={s.action} to={drill?back:!passed?'/missions':practice?practiceHome:'/profile?tab=record'}>{drill?'Practice grounds':!passed?'View training plan':practice?'Return to Arena':'View hunter record'}</Link>
    </section>}
    {phase==='error' && <section className={s.card}><p role="alert" className={s.danger}>{message}</p>
      {failedSave && <button className={s.action} onClick={()=>void finish(value)}>Retry submission</button>}
      {!failedSave && <button className={s.action} onClick={()=>window.location.reload()}>Restart trial</button>}
      {!practice && <Link className={s.secondary} to={'/exam/active?mode='+trial.mode+'&practice=1'}>Switch to private practice</Link>}
      <Link className={s.secondary} to={back}>Back to Arena</Link></section>}
  </main>;
}
