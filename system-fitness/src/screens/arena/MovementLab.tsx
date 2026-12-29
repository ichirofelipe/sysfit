import {detectionReview,type ObserverCheck} from '../../lib/detectionReview';
import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Download, LockKeyhole, RotateCcw, Square, Target } from 'lucide-react';
import { detectorVersion, experiments, labCounter, labReader, type Experiment, type LabResult } from '../../lib/movementLab';
import {edgeCue} from '../../lib/posePipeline';
import {CameraPlacement} from './CameraPlacement';
import {prepareOrientation} from './cameraOrientation';
import {artwork,labSeconds} from './measurementDisplay';
import { readActiveRestrictions, getSafeSubstituteForRestrictions } from '../../services/sessionPersistence';
import s from './Arena.module.css';
import p from './MovementLab.module.css';
import { CameraStage } from './CameraStage';
import {useCameraTones} from './useCameraTones';
import type {CameraRate} from '../../lib/cameraSampling';

const keys=Object.keys(experiments) as Experiment[];
const goals:Record<Experiment,number[]>={
  jacks:[5,10,20],knees:[6,12,20],lunges:[4,8,12],climbers:[6,12,20],
  calves:[5,10,15],wall:[10,20,30],jumps:[3,5,8],burpees:[2,4,6],
};

type Comparison=ObserverCheck;
function SessionChecks({rows,clear}:{rows:Comparison[];clear:()=>void}){
  return <div className={p.panel}>
    <h2>Detection checks · {rows.length}</h2>
    <small>Compared with your independent counts. Positive bias means overcounting. This session clears when you leave practice.</small>
    {detectionReview(rows).map(g=><div className={p.summary} key={g.key}>
      <strong>{g.key} · {g.n} checks</strong>
      <p>Mean absolute error · {g.mae.toFixed(1)} {g.unit}</p>
      <small>Bias {g.bias>0?'+':''}{g.bias.toFixed(1)} · {g.usable}% usable frames · {g.gaps} gaps</small>
      <small>Extra {g.over} · Missed {g.under} {g.unit}</small>
      {g.goal!==null && <small>False clears {g.falseClears} · Missed clears {g.missedClears}</small>}
    </div>)}
    <a className={s.secondary} download="sysfit-session.json"
      href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(rows))}><Download/>Export session</a>
    <button className={s.back} onClick={clear}>Clear checks</button>
  </div>;
}

export function MovementLab({timedExercise}:{timedExercise?:Experiment}={}){
  const restrictions=readActiveRestrictions();
  const restricted=(key:Experiment)=>getSafeSubstituteForRestrictions(experiments[key][0],restrictions).restricted ||
    (key==='jacks' && restrictions.some(r=>r.area==='upper-body'));
  const [selected,select]=useState<Experiment>(()=>timedExercise??keys.find(key=>!restricted(key))??'jacks');
  const duration=timedExercise?labSeconds(selected):0;
  const [left,setLeft]=useState(duration);
  const [goal,setGoal]=useState(0);
  const [active,setActive]=useState(false);
  const {enableAudio,tone}=useCameraTones();
  const [rate,setRate]=useState<CameraRate>();
  const [error,setError]=useState('');
  const [result,setResult]=useState<LabResult>();
  const [checks,setChecks]=useState<Comparison[]>([]);
  const [added,setAdded]=useState(false);
  const [blind,setBlind]=useState(false);
  const [actual,setActual]=useState('');
  const video=useRef<HTMLVideoElement>(null);
  const overlay=useRef<HTMLCanvasElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const [name,view,instructions]=experiments[selected];
  const wall=selected==='wall';
  const unit=wall?'seconds':'reps';
  const disabled=restricted(selected);
  const finished=!!result?.calibrations && !active;
  const reached=finished && goal>0 && result.total>=goal;
  const usable=result && result.frames?Math.round(result.valid/result.frames*100):0;
  function reset(){
    setAdded(false);setResult(undefined);setActual('');setError('');
  }
  useEffect(()=>{
    if(!active && (finished || error))panel.current?.scrollIntoView?.({block:'start'});
  },[active,finished,error]);
  useEffect(()=>{
    if(!active || !video.current || disabled)return;
    const controller=new AbortController();
    const target=video.current;
    const count=labCounter(selected);
    const read=labReader(selected);
    let started:number|undefined;
    let previous=0,ready=false;
    function stop(message=''){
      if(controller.signal.aborted)return;
      controller.abort();
      setActive(false);
      setError(message);
    }
    function fail(){stop('Camera unavailable. Check permissions and try again.');}
    function visibility(){if(document.hidden)stop('Camera stopped when this page was hidden.');}
    if(document.hidden){visibility();return;}
    document.addEventListener('visibilitychange',visibility);
    void import('./camera').then(async({capture})=>{
      if(selected==='climbers')await prepareOrientation(selected,controller.signal);
      if(!controller.signal.aborted)return capture(target,controller.signal,()=>{},fail,overlay.current,
        (poses,w,h,ms)=>{
          if(controller.signal.aborted)return false;
          const observation=read(poses,w,h,ms);
          if(duration && started!=null){
            const remaining=duration-(ms-started)/1000;
            setLeft(Math.max(0,Math.ceil(remaining)));
            if(remaining<0){queueMicrotask(()=>stop());return false;}
          }
          const next=count(ms,observation,poses.length>1);
          if(!ready && next.calibrated)tone(960);
          else if(next.total>previous && (!wall || next.total%5===0))tone(700);
          ready=next.calibrated;previous=next.total;
          if(duration && next.calibrated)started??=ms;
          const cue=poses.length>1?'Only one person can be in the camera view.':
            !poses.length?'Step into the frame with your full body visible.':
            !observation?selected==='jumps'||selected==='calves'?'Keep both heels and toes in the frame.':
              selected==='jacks'||selected==='burpees'||selected==='climbers'?'Keep both wrists and ankles in the frame.':
              'Keep both shoulders, hips, knees and ankles visible.':next.cue;
          const edge=!observation && poses.length===1?
            edgeCue(poses[0],['jacks','climbers','burpees'].includes(selected),true,w,h):undefined;
          setResult({...next,cue:edge??cue});
          // Let capture release the MediaPipe result before closing its model.
          if(goal && next.total>=goal)queueMicrotask(()=>stop());
          return next.tracked && (next.calibrated || next.progress>0);
        },undefined,undefined,{onRate:setRate});
    }).catch(fail);
    return ()=>{controller.abort();document.removeEventListener('visibilitychange',visibility);};
  },[active,disabled,selected,goal,duration,tone,wall]);

  const comparison=finished && /^\d+$/.test(actual) && Number.isSafeInteger(Number(actual)) ? {
    detectorVersion,movement:name,view,unit,goal:goal||null,observed:Number(actual),detected:result.total,
    difference:result.total-Number(actual),usableFrames:result.valid,totalFrames:result.frames,
    trackingGaps:result.lost,calibrations:result.calibrations,interruptedSequences:result.discarded,
    elapsedMs:result.elapsed,incrementTimesMs:result.events,
  }:null;

  return <section className={s.card}>
    {!active && !timedExercise && <>
      <div className={s.head}><h2>Movement lab</h2><span className={s.tag}>Practice only</span></div>
      <p>Choose a private camera drill. These experimental counts never change your rank, rewards or training record.</p>
      <div className={p.grid}>{keys.map(key=>{
        const locked=restricted(key);
        return <button key={key} aria-pressed={selected===key} disabled={locked}
          onClick={()=>{if(key!==selected){select(key);setGoal(0);reset();}}}>
          <img src={artwork(key)} alt="" loading="lazy"/>
          <span>{experiments[key][0]}{locked && <small>Restricted</small>}</span>
          {locked?<LockKeyhole/>:selected===key?<Check/>:null}
        </button>;
      })}</div>
    </>}
    <div ref={panel} className={p.panel}>
      <div className={s.head}><h2>{name}</h2><span className={s.tag}>{view}</span></div>
      {disabled?<p>Choose a movement that matches your current restrictions.</p>:active?<>
        <CameraStage video={video} canvas={overlay} rate={rate} name={name} label={'Movement lab · '+view}
          clock={duration && result?.calibrations?{label:'Remaining',seconds:left}:undefined}
          status={!result?'Setup':!result.tracked?'Adjust':result.calibrated?'Calibrated':'Calibrating'}
          tone={!result?'waiting':!result.tracked?'warning':result.calibrated?'tracking':'waiting'}
          hint={result?.cue??'Keep your full body in view.'}
          detail={blind?'Estimate hidden':wall?'Best hold · '+(result?.total??0)+'s':goal?'Target drill':'Free practice'}
          metric={!blind && result?.calibrated?{value:result.current,unit,goal}:undefined}
          progress={!result?.calibrated?{label:'Calibration',percent:100*(result?.progress??0)}:
            goal && !blind?{label:'Drill progress',percent:100*result.current/goal}:undefined}
          onCancel={()=>setActive(false)}>
          <button className={s.secondary} onClick={()=>setActive(false)}><Square fill="currentColor"/>Stop camera</button>
        </CameraStage>
      </>:<>
        {finished?blind&&!added?<p>Record the observer’s count before revealing the estimate.</p>:<div className={p.summary}>
          <span className={s.label}>{reached?'Target reached':wall?'Longest hold':'Practice summary'}</span>
          <div className={p.readout}><div><b>{result.total}</b> {goal>0 && '/ '+goal} {unit}</div>
            <span>{Math.round(result.elapsed/1000)}s on camera</span></div>
          <small>{result.discarded} interrupted sequences · {result.calibrations} calibration{result.calibrations===1?'':'s'}</small>
          <p>{result.lost?'Tracking dropped. Return to the starting pose after a gap.':
            wall?'Each break starts a new hold. Only the longest interval counts.':
            'Use an independent count below to check the estimate.'}</p>
        </div>:<>
          <label><input type="checkbox" checked={blind} onChange={e=>setBlind(e.target.checked)}/> Hide estimate until observer count is saved</label>
          <p>{instructions}</p>
          <CameraPlacement move={selected}/>
          {duration?<div className={s.label}>Private practice · {duration} seconds after setup</div>:<>
          <div className={s.label}><Target size={14}/> Practice target · {unit}</div>
          <div className={p.goals}>{[0,...goals[selected]].map(n=>
            <button key={n} aria-pressed={goal===n} onClick={()=>setGoal(n)}>{n?(wall?n+'s':n):'Free'}</button>)}</div>
          </>}
          <small>{duration?'The timer keeps running if tracking drops.':goal?'The camera stops automatically at your target.':'Stop the camera whenever you’re done.'}{' '}
            {selected==='knees'?'Stand still or do two alternating setup lifts. These lifts don’t count.':
              selected==='wall'?'Hold still standing or seated. Wait for the timer before counting.':
              selected==='calves'?'Set both heels down where you’ll exercise. Moving your feet can restart setup.':
              'Hold the starting pose for calibration.'}</small>
        </>}
        <button className={s.action} onClick={()=>{enableAudio();reset();setLeft(duration);setActive(true);}}>
          {finished?<RotateCcw/>:<Camera/>}{finished?'Recalibrate and retry':'Calibrate camera'}
        </button>
        {finished && !duration && <button className={s.back} onClick={reset}>Change target</button>}
      </>}
      {error && <p role="alert" className={s.danger}>{error}</p>}
      {result && <small>{usable}% usable frames · {result.lost} tracking gaps</small>}
      {finished && <>
        <label className={s.reference}>Independent count ({unit})
          <input disabled={added} type="number" inputMode="numeric" min="0" value={actual} onChange={e=>setActual(e.target.value)}/>
        </label>
        {comparison && <>
          {(!blind||added) && <strong>Difference · {comparison.difference>0?'+':''}{comparison.difference} {unit}</strong>}
          <button className={s.secondary} disabled={added} onClick={()=>{
            setChecks(rows=>[...rows,comparison]);setAdded(true);
          }}>{added?'Added to checks':'Add to session checks'}</button>
          {(!blind||added) && <a className={s.secondary} download={'sysfit-'+selected+'.json'}
            href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(comparison,null,2))}>
            <Download/>Save comparison</a>}
        </>}
      </>}
      {!active && <small>Video and landmarks stay on this device. Comparisons include drill details, counts and relative timings only.</small>}
    </div>
    {!active && !!checks.length && <SessionChecks rows={checks} clear={()=>{setChecks([]);setAdded(false);}}/>}
  </section>;
}
