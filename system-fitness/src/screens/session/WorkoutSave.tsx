import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloudUpload, WifiOff } from 'lucide-react';
import { computeSQSv5Detailed } from '../../lib/formulas';
import { clearFinishedWorkout, hasPendingWorkout } from '../../services/checkpoint';
import { getLocalMissionDayKey, resetPauseTracking } from '../../services/sessionPersistence';
import { finalizeSupabaseSessionRun } from '../../services/supabaseSessionCompletion';
import { useAuthStore } from '../../stores/useAuthStore';
import { useSessionStore, type SessionV3State } from '../../stores/useSessionStore';
import s from '../arena/Arena.module.css';

type Props={session:SessionV3State;userId:string|null;heartRate?:number};
const saving=new Map<string,ReturnType<typeof submit>>();

async function submit(userId:string,session:SessionV3State){
  const {score:sqs,components:sqsComponents}=computeSQSv5Detailed({
    blocks:session.blocks,
    blocksDone:session.blocks.filter(b=>b.done).length,
    totalBlocks:session.totalBlocks,
    justRightRatings:session.difficultyFeedback.filter(f=>f==='just-right').length,
    totalRatings:session.difficultyFeedback.length,
    totalPauseDurationSeconds:session.totalPauseDurationSeconds,
    prescribedRestPerSetSeconds:session.templateBlocks.reduce((sum,b)=>sum+b.restSeconds,0)/session.templateBlocks.length,
    setsCompleted:session.blocks.reduce((sum,b)=>sum+b.completedSets,0),
  });
  const receipt=await finalizeSupabaseSessionRun({userId,session,sqs,sqsComponents});
  return {summaryV3:{...session,computedSqs:receipt.sqs??sqs,sqsComponents:receipt.sqsComponents??sqsComponents},receipt};
}

// A finished workout is immutable until the server acknowledges the original run ID.
export function WorkoutSave({session,userId,heartRate}:Props){
  const navigate=useNavigate();
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  const [discard,setDiscard]=useState(false);
  const [reading]=useState(heartRate);
  const [earlier]=useState(()=>getLocalMissionDayKey(new Date(session.startTime))!==getLocalMissionDayKey());
  const needsConfirmation=earlier && !attempt;
  const failed=!!error || !userId || needsConfirmation;
  const stored=!!userId && hasPendingWorkout(userId,session.startTime);

  useEffect(()=>{
    if(!userId || needsConfirmation || error)return;
    let current=true;
    const key=userId+':'+session.startTime;
    function stillOpen(){
      return current && useAuthStore.getState().currentUser?.id===userId &&
        useSessionStore.getState().sessionV3?.startTime===session.startTime;
    }
    const request=saving.get(key)??submit(userId,session).finally(()=>saving.delete(key));
    saving.set(key,request);
    void request.then(({summaryV3,receipt})=>{
      if(!stillOpen())return;
      const {newLevel,prevLevel,awardedXp,completionRatio}=receipt;
      const state={userId,summaryV3,receipt,newLevel,prevLevel,awardedXp,completionRatio,heartRate:reading};
      clearFinishedWorkout(userId,session.startTime);
      resetPauseTracking();
      useSessionStore.getState().clearFocusSelection();
      useSessionStore.getState().endSession();
      if(receipt.leveledUp)navigate('/level-up',{replace:true,state:{userId,returnState:state}});
      else navigate('/session/complete',{replace:true,state});
    }).catch(reason=>{
      if(stillOpen())setError(reason instanceof Error?reason.message:'Could not confirm your workout.');
    });
    return ()=>{current=false;};
  },[attempt,userId,session,reading,navigate,needsConfirmation,error]);

  useEffect(()=>{
    if(!error || discard)return;
    const online=()=>{setError('');retry(n=>n+1);};
    window.addEventListener('online',online);
    return ()=>window.removeEventListener('online',online);
  },[error,discard]);

  return <main data-hub="" className={s.stage}>
    <section className={s.card}>
      <div className={s.head}><span className={s.label}>Workout • {getLocalMissionDayKey(new Date(session.startTime))}</span>
        {failed?<WifiOff/>:<CloudUpload/>}</div>
      <h1 role="status">{failed?'Save pending':'Saving workout…'}</h1>
      <div className={s.row}>{session.missionTitle}<b>{session.blocks.filter(b=>b.done).length} / {session.totalBlocks} blocks</b></div>
      {stored?<p>Your workout is stored on this device until confirmed. Reopen it from Training with the same account.</p>:
        <p className={s.danger}>Device storage unavailable. Keep this screen open until saving finishes.</p>}
      {needsConfirmation && <p>This workout started on an earlier day. If the server hasn’t received it yet, mission credit will use today’s date.</p>}
      {error && <p role="alert">Save unconfirmed. {error} Reconnecting on this screen will retry automatically.</p>}
      {!userId && <p>Sign back in to save this workout.</p>}
      {userId && failed && !discard && <button className={s.action} onClick={()=>{setError('');retry(n=>n+1);}}>
        {needsConfirmation?'Confirm save':'Retry save'}</button>}
      {stored && <button className={s.secondary} onClick={()=>navigate('/missions',{replace:true})}>Back to training</button>}
      {userId && failed && (discard?<><p>Discard this device’s copy? Unsynced progress will be lost. An existing cloud receipt will be kept.</p>
        <button className={s.secondary} onClick={()=>setDiscard(false)}>Keep workout</button>
        <button className={s.back} onClick={()=>{
          clearFinishedWorkout(userId,session.startTime);
          useSessionStore.getState().endSession();
          navigate('/missions',{replace:true});
        }}>Confirm discard</button></>:<button className={s.back} onClick={()=>setDiscard(true)}>Discard local copy</button>)}
    </section>
  </main>;
}
