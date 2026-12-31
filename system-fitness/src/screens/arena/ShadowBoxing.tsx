import { cameraStartMs } from '../../lib/poseStart';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Camera,ChevronsDown,Square} from 'lucide-react';
import {Link} from 'react-router-dom';
import {Hub} from '../../components/Hub/Hub';
import {actionFor,actions,boxingReader,boxingRun,checkBoxingMoves,interval,type BoxFrame,type BoxState} from '../../lib/shadowBoxing';
import type {CameraRate} from '../../lib/cameraSampling';
import {checkKeys,checkpoint,useAssessment} from '../../services/hunterAssessment';
import {readActiveRestrictions} from '../../services/sessionPersistence';
import {restrictedMoves} from '../../services/trainingRestrictions';
import {useAuthStore} from '../../stores/useAuthStore';
import {CameraStage} from './CameraStage';
import {useCameraTones} from './useCameraTones';
import {RecordDetail} from './RecordDetail';
import s from './Arena.module.css';
import a from './Assessment.module.css';
import b from './ShadowBoxing.module.css';

const symbols={Left:ArrowLeft,Right:ArrowRight,Duck:ChevronsDown};
const practicePath='/recalibration?test=agility&mode=practice';
const setupHint='Face the camera · Hands up';
type Mode='idle'|'setup'|'starting'|'live'|'saving';

export function ShadowBoxing({practice}:{practice:boolean}){
  const {data,request,error}=useAssessment();
  const {enableAudio,tone}=useCameraTones();
  const owner=useAuthStore(store=>store.currentUser?.id);
  const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const active=useRef<AbortController|null>(null);
  const [mode,setMode]=useState<Mode>('idle');
  const [message,setMessage]=useState(''),[hint,setHint]=useState(setupHint);
  const [progress,setProgress]=useState(0),[rate,setRate]=useState<CameraRate>();
  const [paused,setPaused]=useState(false),[practiceOnly,setPracticeOnly]=useState(false);
  const [checking,setChecking]=useState(false);
  const [check,setCheck]=useState<ReturnType<ReturnType<typeof checkBoxingMoves>>>();
  const [game,setGame]=useState<BoxState>();
  const [gpu,setGpu]=useState(true);
  const [simple,setSimple]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false);
  const record=data?.records?.agility;
  const locked=!practice && !!record && Date.parse(record.next)>Math.max(Date.now(),Date.parse(data!.serverTime));
  const blocked=restrictedMoves(['squat','push','plank'],readActiveRestrictions()).length>0;
  const stage=data?.stage;
  const pending=!practice && (data?.agilityMode!=='boxing' || !!stage || locked);
  const stop=useRef<()=>void>(()=>{});
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[owner]);
  async function start(checkOnly=false){
    if(active.current || (pending && !checkOnly) || blocked || !video.current)return;
    enableAudio();
    let hits=0,misses=0,round=-1;
    const inspectMoves=checkBoxingMoves();
    setChecking(checkOnly);setCheck(undefined);
    const controller=new AbortController(),signal=controller.signal;
    active.current=controller;
    const target=video.current;
    const read=boxingReader(checkOnly || practice || !!data?.boxingMotion,checkOnly || practice,cameraStartMs);
    let play:ReturnType<typeof boxingRun>|undefined;
    let nonce='',origin=-1,last=-1,chunk=0,frames:BoxFrame[]=[],starting=false,saving=false;
    let uploads=Promise.resolve(),recovering=false,local=practice,samples=0;
    setPaused(false);setPracticeOnly(false);
    function unrate(){
      if(local)return;
      local=true;setPracticeOnly(true);frames=[];
      // Retire the live attempt without submitting a score or spending
      // today's result. A failed reset can still be retried from the page.
      uploads=uploads.then(()=>request('retry',{nonce})).then(()=>{}).catch(()=>{});
    }
    function pause(hint:string){
      recovering=true;setPaused(true);setHint(hint);unrate();
    }
    setGame(undefined);setMessage('');setHint(setupHint);setRate(undefined);setProgress(0);setMode('setup');
    function end(text:string){
      if(active.current!==controller)return;
      controller.abort();active.current=null;setMode('idle');setMessage(text);
    }
    const fail=(reason:unknown)=>end(reason instanceof Error?reason.message:'Camera interrupted. Retry when ready.');
    stop.current=()=>{if(!saving)end(checkOnly?'Camera check complete · No rating changes.':'Stopped · No result saved.');};
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden && !saving)end('Camera paused · No result saved.');
    },{signal});
    async function begin(){
      starting=true;setMode('starting');setHint('Get ready');
      let seed=1+Math.floor(Math.random()*2147483646);
      if(!practice){
        const result=await request('begin',{stage:2,protocol:'individual',agilityMode:'boxing'});
        if(signal.aborted)return;
        if(!result.stage?.nonce || !result.stage.seed)throw Error('Update the assessment service to start shadow boxing.');
        nonce=result.stage.nonce;seed=result.stage.seed;
      }
      play=boxingRun(seed);
      last=performance.now();
      setHint('Hands up · Hold guard');
    }
    async function finish(){
      saving=true;controller.abort();
      if(local){
        end(practice?'Practice complete · Ratings unchanged.':'Practice only · Tracking was interrupted. Rating unchanged. You can retry today.');
        return;
      }
      setMode('saving');setHint('Verifying your run…');
      await uploads;
      if(active.current!==controller)return;
      await request('submit',{nonce,frames});
      end('Agility updated · Come back tomorrow for another official run.');
    }
    const recoverHint='Return to guard to resume';
    const watch=setInterval(()=>{
      if(!play || saving)return;
      const gap=performance.now()-last;
      if(gap>12000){
        unrate();end('Out of view for 12 seconds · No result saved.');
      }else if(origin>=0 && !recovering && gap>1100)pause(recoverHint);
    },200);
    signal.addEventListener('abort',()=>clearInterval(watch),{once:true});
    try{
      const {capture}=await import('./camera');
      if(signal.aborted)return;
      await capture(target,signal,()=>{},()=>end('Check camera access and lighting, then retry.'),canvas.current,
        (poses,w,h,ms,world)=>{
          if(signal.aborted || saving)return false;
          const sample=read(poses,world,w,h,ms);
          if(checkOnly){
            const result=inspectMoves(sample.frame,ms);
            if(result){
              const total=result.counts.Left+result.counts.Right+result.counts.Duck;
              if(total>hits)tone(700);
              hits=total;
            }
            setCheck(result);setHint(sample.hint==='Ready' && result?result.hint:sample.hint);setProgress(sample.progress);
            return sample.progress>0;
          }
          if(!play){
            if(!starting){
              setHint(sample.hint);setProgress(sample.progress);
              if(sample.frame)void begin().catch(fail);
            }
            return sample.progress>0;
          }
          // Ignore a brief ambiguous observation without scoring it. A
          // persistent second person still breaks the live evidence chain.
          if(origin>=0 && !recovering && ms-last>600)pause(recoverHint);
          if(!sample.frame){
            if(recovering)setHint(poses.length>1?'One person only · Return to guard':recoverHint);
            else if(origin<0 || ms-last>250)setHint(sample.hint);
            return false;
          }
          const frame=sample.frame;
          const move=actionFor(frame);
          if(origin<0){
            if(move!=='Guard'){setHint('Hands up · Return to guard');return false;}
            origin=ms;setMode('live');
          }else if(recovering){
            if(move!=='Guard'){setHint(recoverHint);return false;}
            // Resume private play only, with a real guard sample. Freeze
            // the clock across the gap and never upload adjusted times.
            origin+=ms-last-32;
            recovering=false;setPaused(false);
          }else if(ms-last<32)return true;
          last=ms;frame[0]=ms-origin;
          const state=play(frame);
          if(state.misses>misses)tone(220);
          else if(state.hits>hits)tone(700);
          if(!state.resolved && state.armed && round!==state.round){
            if(state.misses===misses)tone(960);
            round=state.round;
          }
          hits=state.hits;misses=state.misses;
          setGame(state);
          const reaching=move==='Moving' && Math.max(frame[3],frame[4])>=20;
          setHint(state.resolved?state.feedback+(state.armed?' · Ready':' · Back to guard'):
            !state.armed?'Hands up · Reset guard':state.target==='Duck'?'Duck under the hook':
              sample.hint!=='Ready'?sample.hint:reaching?'Reach farther forward · '+state.target:'Punch '+state.target.toLowerCase());
          if(!local){
            frames.push(frame);samples++;
            // Phase 78 requires four samples per second per checkpoint
            // and across the whole run. Keep slow cameras in private play.
            const segmentMs=frame[0]-chunk;
            if(state.over?samples*250<frame[0]:segmentMs>=8000 && frames.length*250<segmentMs)unrate();
          }
          if(state.over){void finish().catch(fail);return true;}
          if(!local && frame[0]-chunk>=8000){
            const segment=frames;
            frames=[];chunk=frame[0];
            uploads=uploads.then(async()=>{
              if(!local && active.current===controller)await checkpoint(owner!,nonce,segment);
            }).catch(reason=>{if(!local)fail(reason);});
          }
          return true;
        },undefined,undefined,{onRate:setRate,privatePractice:practice || checkOnly,boxing:true,preferGpu:gpu,fast:true});
    }catch(e){if(!signal.aborted)fail(e);}
  }
  const current=mode==='live'?game:undefined;
  const needsGuard=current && !current.armed && !current.resolved;
  const cue=current && !paused && current.armed && !current.resolved?current.target:undefined;
  const Icon=cue?symbols[cue]:undefined;
  const ready=mode==='idle';
  return <Hub><div className={a.page}>
    <div className={s.head}><Link className={s.back} to={'/recalibration'+(practice?'?mode=practice':'')}><ArrowLeft/>All tests</Link>
      <span className={s.label}>{practice?'Private practice':'Official test'}</span></div>
    <section className={b.hero}>
      <span className={s.label}>Agility · Survival</span><h1>Shadow boxing</h1>
      <p>Beat the clock. Three misses end your run.</p>
    </section>
    {ready && game?.over && <section className={b.result} aria-label="Run result">
      <span>Survived<b>{Math.floor(game.elapsed/1000)}s</b></span>
      <span>Hits<b>{game.hits}</b></span><span>Misses<b>{game.misses}</b></span>
    </section>}
    {ready && (message || (!practice && error)) && <p role="status" className={a.notice}>{message||error}</p>}
    {ready && rate && <small>Last 2 seconds · {rate.device} · {rate.detector} FPS · {rate.tracked}% tracked · {rate.latencyMs} ms processing.
      {rate.detector<12?' Quick jabs can fall between frames. Use a controlled reach and return.':''}</small>}
    <section className={s.card}>
      <div className={b.guide}>{actions.map(action=>{
        const Symbol=symbols[action];
        return <div key={action}><div data-side={action}><Symbol/></div>{action==='Duck'?'Duck':'Punch '+action.toLowerCase()}</div>;
      })}</div>
      <p>Match the red side with your own hand. Punch toward the lens and return to guard. Keep your other fist up. When both sides turn red, lower your head and hips together.</p>
      <p>Signals get faster. A wrong move, early punch or timeout costs one miss.</p>
      <label className={b.toggle}><input type="checkbox" checked={simple} onChange={e=>setSimple(e.target.checked)}/>Use arrows only · No red flashes</label>
      <label className={b.toggle}><input type="checkbox" checked={gpu} onChange={e=>setGpu(e.target.checked)}/>Use GPU when available</label>
      {!practice && data?.agilityMode==='boxing' && !data.boxingMotion && <small>Fast punch recognition is available in practice. Official tests need the phase 79 update for the same detection.</small>}
      <small>Face the front camera. Keep your head and hips in view and leave room for both fists at full reach. Hold guard for 3 seconds to start.</small>
      {blocked?<Link className={s.secondary} to="/fatigue/injury">Paused · Review movement restrictions</Link>:
        !practice && stage?stage.index===2?<button className={s.secondary} onClick={()=>void request('retry',{nonce:stage.nonce}).catch(()=>request().catch(()=>{}))}>Reset interrupted run</button>:
          <Link className={s.secondary} to={'/recalibration?test='+checkKeys[stage.index-1]}>Review active check</Link>:
        !practice && !data?<button className={s.secondary} onClick={()=>void request().catch(()=>{})}>{error?'Retry':'Checking eligibility…'}</button>:
        pending?<p>{locked?'Official result saved for today.':'Official shadow boxing needs the phase 78 database update.'}</p>:
        <button className={s.action} disabled={!ready} onClick={()=>start()}><Camera/>Enable camera · {practice?'Practice':'Start test'}</button>}
      {!blocked && <button className={s.secondary} disabled={!ready} onClick={()=>start(true)}>Check my moves · No timer</button>}
      {!practice && <><Link className={s.secondary} to={practicePath}>Practice shadow boxing</Link>
        <small>Survival time sets your personal best. {data && (data.agilityTarget??40)+' correct moves score '+(data.ratingCap??100)+' for this test. '}One official result per day. Only timing and movement measurements are sent for scoring. Video stays on your device.</small></>}
    </section>
    {!practice && record && <RecordDetail record={record} index={1}/>}
    <CameraStage open={!ready} video={video} canvas={canvas} name="Shadow boxing" label={checking?'Agility · Camera check':practiceOnly?'Agility · Practice only':practice?'Agility · Practice':'Agility · Official'}
      detail={checking?'Try each move at your own pace. Return to guard between moves.':practiceOnly?'Tracking interrupted · Your rating is safe. Retry the official test today.':undefined}
      tone={paused || needsGuard || current?.feedback && current.feedback!=='Hit'?'warning':current || check?'tracking':'waiting'}
      status={check?'Checking':paused?'Paused':current?current.hits+' hits':mode==='saving'?'Saving':'Guard'} hint={hint} rate={rate}
      countdown={!current && !check && progress>0 && progress<1?Math.ceil(3*(1-progress)):undefined}
      metric={current?{value:current.misses,unit:'Misses',goal:3}:undefined}
      clock={current?{seconds:Math.floor(current.elapsed/1000),label:'Survived'}:undefined}
      progress={check?undefined:current?{label:'Time to react',percent:100*current.left/interval(current.round)}:{label:'Guard ready',percent:100*progress}}
      prompt={check?<div className={b.check}>
        <div className={b.counts} aria-label="Moves detected">
          {actions.map(move=><div key={move} data-counted={check.counts[move]>0}>{move}<b>{check.counts[move]}</b></div>)}
        </div>
        {check.feedback && <div className={b.feedback} data-hit={check.feedback!=='One at a time'}>{check.feedback}</div>}
      </div>:paused || needsGuard?undefined:cue && Icon?<div key={current!.round} className={b.flash} data-side={cue} data-simple={simple} aria-hidden="true">
        <strong><Icon/>{cue}</strong></div>:current?<div className={b.feedback} data-hit={current.feedback==='Hit'}>{current.feedback}</div>:undefined}
      onCancel={()=>stop.current()}>
      <button className={s.secondary} disabled={mode==='saving'} onClick={()=>stop.current()}><Square size={16}/>{checking?'Finish check':'Stop run'}</button>
    </CameraStage>
  </div></Hub>;
}
