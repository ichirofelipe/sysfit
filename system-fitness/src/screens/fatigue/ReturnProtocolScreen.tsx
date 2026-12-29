import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Timer } from 'lucide-react';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { readPendingCalibration } from '../../services/sessionPersistence';
import { workoutArt } from '../../lib/workoutArt';
import { RETURN_PROTOCOL_DAYS } from '../../lib/formulas';
import type { ReturnProtocol } from '../../domain/types';
import s from '../arena/Arena.module.css';

export function ReturnProtocolScreen(){
  const user=useAuthStore(state=>state.currentUser?.id);
  const session=useSessionStore(state=>state.sessionV3);
  const [protocol,setProtocol]=useState<ReturnProtocol|null|'error'>();
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!user)return;
    let current=true;
    void services.fatigue.getReturnProtocol(user).then(value=>{if(current)setProtocol(value);},()=>{
      if(current)setProtocol('error');
    });
    return ()=>{current=false;};
  },[user,attempt]);
  const template=protocol && protocol!=='error'?protocol.comebackSession:undefined;
  return <div className={s.stack}>
    <div className={s.head}><Link className={s.back} to="/missions"><ChevronLeft/>Training</Link>
      <span className={s.tag}>Optional workout</span></div>
    <h1>Return to training</h1>
    {!user?<Link className={s.action} to="/auth/login">Sign in to see your workout</Link>:protocol==='error'?<button className={s.secondary} onClick={()=>{setProtocol(undefined);retry(n=>n+1);}}>Can’t load workout. Retry</button>:
      protocol===undefined?<p role="status">Checking your training history…</p>:
      session && session.phase!=='pre-session'?<Link className={s.action} to={'/session/'+session.missionId}>
        {session.phase==='summary'?'Finish saving':'Resume'} {session.missionTitle}</Link>:
      readPendingCalibration()?<Link className={s.action} to="/recalibration">Finish calibration</Link>:
      !protocol?<section className={s.card}><p>A shorter return workout becomes available after {RETURN_PROTOCOL_DAYS} days away from training.</p>
        <Link className={s.action} to="/missions">View training plan</Link></section>:
      !template?<section className={s.card}><p>No main exercises match your current restrictions.</p>
        <Link className={s.secondary} to="/fatigue/injury">Review movement restrictions</Link></section>:
      <section className={s.trial}>
        <div className={s.portal} style={{backgroundImage:'linear-gradient(90deg,#031128ee,#0a1d3755),url('+workoutArt(template.workoutType)+')'}}>
          <span className={s.label}>{protocol.daysOffline} days since training</span>
          <h2>Mobility &amp; recovery</h2><span className={s.prize}><Timer size={16}/>About {template.estimatedMinutes} min</span>
        </div>
        <div className={s.brief}>
          <p>{protocol.missionDescription}</p>
          <Link className={s.action} to="/session/general-training" state={{template,reviewed:true}}>Start return workout</Link>
          <div className={s.rows}>{template.blocks.map(block=><div key={block.exerciseName} className={s.row}>
            <span>{block.exerciseName}<small>{block.phase}</small></span>
            <b>{block.sets} × {block.reps}{typeof block.reps==='number'?' reps':''}</b>
          </div>)}</div>
          <Link className={s.back} to="/fatigue/injury">Movement restrictions</Link>
        </div>
      </section>}
  </div>;
}
