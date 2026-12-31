import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Camera, Check, ShieldCheck, Timer } from 'lucide-react';
import { Hub } from '../../components/Hub/Hub';
import { counter, MOVES, onePersonCue, type Frame } from '../../lib/trials';
import { cameraStartMs, poseStart } from '../../lib/poseStart';
import { PoseSetup } from './PoseSetup';
import {useCameraTones} from './useCameraTones';
import type {CameraRate} from '../../lib/cameraSampling';
import {CameraPlacement} from './CameraPlacement';
import {RecordDetail} from './RecordDetail';
import {ShadowBoxing} from './ShadowBoxing';
import {OutdoorSpeed} from './OutdoorSpeed';
import {units} from './measurementDisplay';
import {ratingPercent} from '../../lib/starterStats';
import {legacyTrainingEnabled} from '../../lib/legacyTraining';
import {assessmentCheck,checkKeys,checkpoint, attributes, checks, effectiveRating, recommendation, useAssessment, type Assessment } from '../../services/hunterAssessment';
import {useAuthStore} from '../../stores/useAuthStore';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import s from './Arena.module.css';
import a from './Assessment.module.css';

function date(value:string){return new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});}

function Results({data}:{data:Assessment}){
  const [latest,previous]=data.history;
  const gate=data.gate;
  const focus=recommendation(data);
  const stale=latest && Date.parse(data.serverTime)-Date.parse(latest.finished)>=60*86400000;
  return <section className={s.card}>
    <div className={s.head}><h2>{latest?'Assessment record':'Provisional hunter'}</h2>
      <span className={s.label}>{latest?date(latest.finished):'No test yet'}</span></div>
    {!latest && <p>Keep your rank, gear and previous records. Complete all five checks to replace provisional stats and qualify for exams.</p>}
    {gate && <strong>Rank {gate.target} · {gate.qualified?'Assessment passed':'Requirements'}</strong>}
    {attributes.map(key=>{
      const score=effectiveRating(data,key), goal=gate?.requirements[key];
      const delta=previous?.scores[key]!=null && latest.scores[key]!=null?score-previous.scores[key]:0;
      return <div className={a.line} key={key}>
        <span>{key}</span><div><i style={{width:ratingPercent(score,data.ratingCap??100)+'%'}}/>{goal && <em style={{left:ratingPercent(goal,data.ratingCap??100)+'%'}}/>}</div>
        <b>{score}{goal?' / '+goal:''}</b>
        {delta!==0?<small>{delta>0?'+':''}{delta}</small>:score!=null && goal && score>=goal?<Check size={15}/>:null}
      </div>;
    })}
    {stale && <small>Assessment expired. Complete a new check to reopen your exam.</small>}
    {focus && (legacyTrainingEnabled?<Link className={s.secondary} to="/missions">Train for {focus.key} · {focus.gap} points to go</Link>:
      <small>Next focus · {focus.key} · {focus.gap} points to go</small>)}
    {gate?.qualified && <Link className={s.action} to="/arena?mode=rank">Review Rank {gate.target} exam</Link>}
    {latest && <details><summary>Measurement history</summary>
      <p>Scores average your last two assessments. Exam eligibility lasts 60 days. The gold marks show the next exam targets.</p>
      {data.history.map(entry=><div key={entry.finished} className={a.history}>
        <strong>{date(entry.finished)}</strong>
        {checks.map((check,i)=><div className={s.row} key={check.name}>{check.name}
          <b>{entry.results[i]} {i===1?'legacy points':MOVES[check.move].unit} · {entry.measured[check.name.toLowerCase() as keyof typeof entry.measured]}/100</b>
        </div>)}
      </div>)}</details>}
  </section>;
}

export function HunterAssessment({selected,practice=false}:{selected?:number;practice?:boolean}={}){
  if(selected===1)return <ShadowBoxing practice={practice}/>;
  return <TimedAssessment selected={selected} practice={practice}/>;
}

function TimedAssessment({selected,practice=false}:{selected?:number;practice?:boolean}){
  const [params]=useSearchParams();
  const fromProfile=params.get('from')==='profile';
  const owner=useAuthStore(s=>s.currentUser?.id);
  const {data,error,request}=useAssessment();
  const {enableAudio,tone}=useCameraTones();
  const video=useRef<HTMLVideoElement>(null), canvas=useRef<HTMLCanvasElement>(null);
  const control=useRef<AbortController|null>(null);
  const [mode,setMode]=useState<'idle'|'framing'|'starting'|'running'|'saving'>('idle');
  const [hint,setHint]=useState(''),[message,setMessage]=useState('');
  const [progress,setProgress]=useState(0);
  const [countdown,setCountdown]=useState(0);
  const [lost,setLost]=useState(false);
  const [rate,setRate]=useState<CameraRate>();
  const [practiceOnly,setPracticeOnly]=useState(false);
  const [timer,setTimer]=useState(0),[count,setCount]=useState(0);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const offset=data?Date.parse(data.serverTime)-Date.now():0;
    const tick=()=>setNow(Date.now()+offset);
    const id=setInterval(tick,500);
    return ()=>clearInterval(id);
  },[data]);
  const individual=selected!=null;
  const stage=practice?null:data?.stage, index=selected??(stage?.index??1)-1;
  const check=assessmentCheck(index,individual?data:undefined,practice && individual);
  const record=data?.records?.[checkKeys[index]];
  const nextDate=individual?record?.next:data?.next;
  const locked=!practice && !stage && nextDate && Date.parse(nextDate)>Math.max(now,Date.parse(data?.serverTime??''));
  const oldAgility=index===1;
  const needsUpdate=!practice && ((individual && !data?.records) || oldAgility);
  const [estimate,showEstimate]=useState<number>();
  const rest=stage?Math.max(0,Math.ceil((Date.parse(stage.ready)-now)/1000)):0;
  const limited=restrictedMoves(individual?[check.move]:['squat','push','plank'],readActiveRestrictions());
  const retry=!!stage?.nonce && Date.parse(stage.expires)>now;
  const expired=!!stage && Date.parse(stage.expires)<=now;
  const running=mode!=='idle';
  function stop(reason:string){
    control.current?.abort();control.current=null;
    setMode('idle');setMessage(reason);
  }
  useEffect(()=>()=>control.current?.abort(),[owner]);
  async function prepare(){
    if(control.current || (!practice && (needsUpdate || locked || stage?.nonce)) || limited.length)return;
    enableAudio();
    showEstimate(undefined);setRate(undefined);
    const controller=new AbortController();
    const {signal}=controller;
    control.current=controller;
    setMessage('');setMode('framing');setTimer(check.seconds);setCount(0);setHint('Opening camera…');
    const frames:Frame[]=[];
    setProgress(0);setCountdown(0);setLost(false);setPracticeOnly(false);
    const align=poseStart(check.move,cameraStartMs,individual);
    const score=counter(check.move,setHint);
    let live=false, token='',origin=-1,lastSeen=performance.now(),waiting=false;
    let lossCue='',localScore=0;
    const pushTest=individual && check.move==='push';
    let gapLimit=900, lostMs=0, unofficial=practice;
    const duration=check.seconds*1000;
    function toPractice(){
      if(unofficial)return;
      unofficial=true;
      setPracticeOnly(true);
    }
    let missedFrames=0,seenFrames=0,dropouts=0,missingSince:number|undefined;
    let weakReason='';
    const interrupt=()=>{
      if(signal.aborted)return;
      const tip=lossCue===onePersonCue?'The camera saw two outlines. If alone, offset the phone slightly.':
        lossCue || 'Reframe and retry this check.';
      stop('Tracking interrupted. '+tip+(individual?' Ratings unchanged.':' Completed checks are saved.'));
    };
    const tab=()=>{if(document.hidden)interrupt();};
    document.addEventListener('visibilitychange',tab,{signal});
    const begin=async()=>{
      if(signal.aborted || waiting || token)return;
      waiting=true;setMode('starting');setHint('Get ready…');
      try{
        if(practice){
          token='private';
          lastSeen=performance.now();waiting=false;setMode('running');
          return;
        }
        const fresh=await request('begin',{stage:index+1,...(individual?{protocol:'individual'}:{}),
          ...(individual && index===3 && data?.speedSeconds?{speedSeconds:check.seconds,speedMethod:'squat'}:{})});
        if(signal.aborted)return;
        token=fresh.stage!.nonce!;
        if(pushTest && fresh.pushRecoveryMs===3000)gapLimit=3000;
        lastSeen=performance.now();waiting=false;setMode('running');
      }catch(e){if(!signal.aborted)stop((e as Error).message);}
    };
    const submit=async()=>{
      if(practice){
        showEstimate(localScore);
        stop('Practice complete · Ratings unchanged.');
        return;
      }
      if(individual && (unofficial || frames.length<check.seconds*4)){
        controller.abort();setMode('saving');
        showEstimate(localScore);
        try{
          await request('retry',{nonce:token});
          stop('Practice only · Tracking was interrupted or too slow. Your rating is unchanged. You can retry today.');
        }catch{
          stop('Practice only · No score submitted. Reset the interrupted check to retry.');
        }
        return;
      }
      // A clean zero still counts. Don't convert a stream with persistent
      // tracking gaps into an official zero when the bottom may be missing.
      if((individual || check.move==='push') && !localScore && (dropouts>=3 || missedFrames*4>seenFrames)){
        controller.abort();setMode('saving');
        try{
          await request('retry',{nonce:token});
          stop('Tracking was unreliable. No zero saved. '+(weakReason||'Move the phone back and try a practice rep.'));
        }catch{
          stop('Tracking failed. No result submitted. Reset the interrupted check before retrying.');
        }
        return;
      }
      controller.abort();setMode('saving');
      try{
        const next=await request('submit',{nonce:token,frames});
        if(individual)showEstimate(localScore);
        stop(individual?'Official result saved · '+check.name+' updated.':next.stage?'Check saved · Recover before the next test.':'Assessment complete · Your record has been updated.');
      }catch(e){
        stop((e as Error).message);
        void request().catch(()=>{});
      }
    };
    // Use camera timestamps for both the watchdog and returning samples.
    // Only a server-enabled strength assessment may resume official scoring
    // after a gap over 900 ms. Other individual tests continue locally.
    function checkTracking(at:number,returning=false){
      if(!individual){
        if(at-lastSeen>900){interrupt();return false;}
        return true;
      }
      // Even an empty practice stream has a deadline.
      if(origin<0 && at-lastSeen>gapLimit)origin=Math.round(lastSeen);
      const end=origin+duration;
      const finished=origin>=0 && at>=end;
      const gap=(finished?end:at)-lastSeen;
      const loss=gap>(finished?550:900)?gap:0;
      const limit=finished && gapLimit===900?550:gapLimit;
      if(gap>limit || lostMs+loss>6000){
        // Keep the camera and local rep count live even when this trace
        // can no longer qualify for a rating. Never submit it as official.
        toPractice();
      }
      if(finished){void submit();return false;}
      if(origin>=0)setTimer(Math.ceil((end-at)/1000));
      if(returning){
        lostMs+=loss;
      }else if(gap>900){
        setLost(true);
        const resume=pushTest?'Back to the top':check.move==='plank'?'Return to view':'Stand tall';
        const unit=check.move==='plank'?'sec':localScore===1?'rep':'reps';
        setHint(resume+' · '+localScore+' '+unit+' kept. Clock running.');
      }
      return true;
    }
    const watchdog=setInterval(()=>{
      if(token && !signal.aborted)checkTracking(Math.round(performance.now()));
    },250);
    signal.addEventListener('abort',()=>clearInterval(watchdog),{once:true});
    try{
      const {capture}=await import('./camera');
      if(signal.aborted)return;
      await capture(video.current!,signal,(frame,_,cue,capturedAt)=>{
        if(signal.aborted || waiting)return;
        if(!token){
          const setup=align(frame,cue,capturedAt);
          setProgress(setup.progress);
          setCountdown(setup.countdown);
          if(setup.ready)void begin();
          else setHint(setup.hint);
          return setup.tracking;
        }
        seenFrames++;
        if(!frame){
          missedFrames++;
          const at=capturedAt??performance.now();
          missingSince??=at;
          lossCue=cue||'Return to view.';
          if(!checkTracking(at))return;
          // Don't flash an adjustment warning for a single dropped frame.
          // No missing observation enters the score or resets the watchdog.
          if(at-lastSeen>=300 && at-lastSeen<=900){
            weakReason=lossCue;
            setLost(true);
            setHint(lossCue===onePersonCue?'Two outlines detected · stay alone in view':lossCue);
          }
          return;
        }
        if(!checkTracking(frame[0],true))return;
        if(missingSince!=null && frame[0]-lastSeen>=400)dropouts++;
        missingSince=undefined;
        lossCue='';
        setLost(false);
        lastSeen=frame[0];
        if(origin<0){
          origin=frame[0];
          tone(960);
        }
        const ms=frame[0]-origin;
        if(ms>=check.seconds*1000){void submit();return;}
        const sample:Frame=[ms,frame[1],frame[2],frame[3],frame[4]];
        if(!unofficial)frames.push(sample);
        if(individual && !live && ms>=duration/2 && frames.length<check.seconds*2)toPractice();
        if(!unofficial && !live && ms>=check.seconds*500){
          live=true;
          void checkpoint(owner!,token,frames.slice()).catch(e=>{if(!signal.aborted && !unofficial)stop(e.message);});
        }
        setTimer(check.seconds-Math.floor(ms/1000));
        const nextScore=score(sample);
        if(nextScore>localScore && (check.move!=='plank' || nextScore%5===0))tone(700);
        localScore=nextScore;setCount(localScore);
      },interrupt,canvas.current,undefined,check.move==='push'?()=>true:undefined,()=>check.move,
        {onRate:setRate,fast:individual,privatePractice:practice});
    }catch{if(!signal.aborted)stop('Camera unavailable. Check permissions and retry.');}
  }

  async function reload(reset=false){
    setMessage('');
    try{await request(reset?'retry':'view',reset?{nonce:stage?.nonce}:{});}
    catch(e){setMessage((e as Error).message);}
  }
  if(!individual && data?.records && !running)return <Navigate to="/recalibration" replace/>;
  const outdoor=individual && index===3 && !practice && data?.speedRun;
  if(outdoor && data && owner && params.get('method')!=='squat')
    return <OutdoorSpeed key={owner} owner={owner} data={data} rules={outdoor} request={request} now={now}/>;
  return <Hub><div className={a.page}>
    <div className={s.head}><Link className={s.back} to={individual?'/recalibration'+(practice?'?mode=practice':''):fromProfile?'/profile':'/arena'}><ArrowLeft/>{individual?'All tests':fromProfile?'Profile':'Arena'}</Link><span className={s.label}>{practice?'Private practice':individual?'Official test':'Camera assessment'}</span></div>
    {!running && !individual && <div className={a.intro}><h1>Hunter Assessment</h1><p>Five timed checks · One score every 14 days</p></div>}
    {!running && individual && <>
      <h1>{check.name}</h1>
      {outdoor && <Link className={s.back} to="/recalibration?test=speed"><ArrowLeft/>Outdoor Speed test</Link>}
      {rate && <section className={s.card} aria-label="Camera performance">
        <strong>Last camera check</strong>
        <div className={s.row}>Detection<b>{rate.detector} FPS · {rate.background?'Background':'Standard'}</b></div>
        {rate.preview!=null && <div className={s.row}>Preview<b>{rate.preview} FPS</b></div>}
        <div className={s.row}>Pose tracked<b>{rate.tracked}%</b></div>
        <div className={s.row}>Usable samples<b>{rate.samples}/s</b></div>
        <small>Last two-second window. {rate.detector<5?'Detection is slow. Close other apps and try again.':rate.samples<4?'Too few clear poses. Try a slight side angle.':'Official tests need at least four usable samples per second on average.'}</small>
      </section>}
      {!practice && record && <RecordDetail record={record} index={index}/>}
      {estimate!=null && <div className={a.notice}>{estimate} {estimate===1 && units[index]==='reps'?'rep':units[index]}</div>}
      {needsUpdate && data && !oldAgility && <Link to="/recalibration" className={s.secondary}>Individual tests unavailable · Review assessment</Link>}
    </>}
    {!practice && data && oldAgility && <section className={s.card}>
      <p>Agility is now measured with shadow boxing. Open individual tests when the older session expires.</p>
      <Link className={s.action} to="/recalibration?mode=practice&test=agility">Practice shadow boxing</Link>
    </section>}
    {(message||(!practice && error)) && <p role="status" className={a.notice}>{message||error}</p>}
    {!practice && !data && (error?<button className={s.secondary} onClick={()=>reload()}>Reload assessment</button>:<p>Checking eligibility…</p>)}
    {(practice || (data && !needsUpdate)) && <>
      {!locked && <section className={s.card}>
        <PoseSetup open={running} video={video} canvas={canvas} move={check.move} rate={rate}
          label={check.name+(individual?practiceOnly?' · Practice only':practice?' · Practice':' · Official':' · Check '+(index+1)+' / '+checks.length)}
          phase={mode==='running'?'live':mode==='saving'||mode==='starting'?mode:'align'}
          progress={progress} countdown={countdown} hint={hint} lost={lost} score={count} left={timer} duration={check.seconds}
          unit={check.move==='plank'?'Best hold (s)':practiceOnly?'Practice reps':undefined}
          stop={()=>stop('Check stopped.')} stopLabel="Stop check"/>
        {!running && <>
        {!individual && <div className={a.sequence} aria-label="Assessment sequence">
          {checks.map((item,i)=><span key={item.name} aria-current={i===index?'step':undefined} data-done={i<index}>
            {i<index?<Check size={14} aria-label="Completed"/>:i+1}<small>{item.name}</small>
          </span>)}
        </div>}
        <div className={a.hero}>
          <div><span className={s.label}>{individual?check.name:'Check '+(index+1)+' / 5'}</span><h2>{individual?MOVES[check.move].name:check.name}</h2>
            <b><Timer size={16}/>{check.seconds} seconds</b></div>
          <img src={'/arena/pose-'+({squat:0,push:3,plank:5}[check.move])+'.webp'} alt={MOVES[check.move].name+' starting position'}/>
        </div>
        <p>{check.instruction}</p>
        {outdoor?<p className={a.notice}>One point per full squat, capped at {outdoor.squatCap}/{data?.ratingCap??100}. Saving replaces your current Speed even if it is higher and uses today’s Speed test.</p>:
          individual && index===3 && !practice && <p>{data?.speedTarget??18} full squats score 100 for this test.
          {!data?.speedSeconds && ' The 45-second official test needs the phase 80 database update.'}</p>}
        {individual && !practice && check.move==='push' && data?.pushRecoveryMs===3000 &&
          <p>If tracking drops, return to straight arms within 3 seconds. Completed reps stay. Long gaps switch this test to practice.</p>}
        {individual && !practice && check.move!=='push' &&
          <p>If tracking drops for over 0.9 seconds, the timer continues in practice. Your rating stays unchanged.</p>}
        {individual && <p>{practice?'Try as often as you like. No result is submitted.':'One result daily. Completing the timer automatically saves your result, even if your rating drops. Interrupted checks leave your rating unchanged.'}</p>}
        <CameraPlacement key={check.move} move={check.move}/>
        <div className={a.tip}>Stay alone in frame and hold the starting pose for 3 seconds.</div>
        {individual && stage && stage.index!==index+1?<Link className={s.secondary} to={'/recalibration?test='+checkKeys[stage.index-1]}>Review interrupted {checks[stage.index-1].name} check</Link>:
        expired?<button className={s.secondary} onClick={()=>reload()}>Assessment expired · Reload</button>:
        retry?<button className={s.secondary} onClick={()=>reload(true)}>Reset interrupted check</button>:
        limited.length?<Link className={s.secondary} to="/fatigue/injury">Paused · Review movement restrictions</Link>:
        <button disabled={!!rest} className={s.action} onClick={prepare}><Camera/>{rest?'Recovery · '+rest+'s':'Enable camera · Hands-free start'}</button>}
          {!individual && check.move==='push' && !limited.length && <Link className={s.secondary} to="/exam/active?practice=camera&move=push">Test push-up tracking · Private practice</Link>}
          {!practice && <small className={a.privacy}><ShieldCheck size={18}/>Only timing and joint angles are sent for scoring. No video is saved.</small>}
          {!individual && <details><summary>Test sequence · 45 seconds between checks</summary>
            {checks.map((c,i)=><p key={c.name}>{i<index?'✓ ':''}{c.seconds}s · {c.instruction}</p>)}
            <p>These game scores use full reps and timed holds. Finish within 45 minutes of starting.</p>
          </details>}
          {!individual && stage && <small>Finish by {date(stage.expires)}</small>}
        </>}
      </section>}
      {!running && <>
        {locked && <p className={a.notice}>Next assessment · {date(nextDate!)}</p>}
        {data && !individual && <Results data={data}/>}
        {!practice && <Link className={s.secondary} to={individual?'/recalibration?mode=practice&test='+checkKeys[index]:'/arena?mode=practice'}>Practice privately · No score changes</Link>}
      </>}
    </>}
  </div></Hub>;
}
