import { useAuthStore } from '../stores/useAuthStore';
import { useSessionStore, type SessionV3State } from '../stores/useSessionStore';
const key=(user:string)=>'sysfit:workout:v1:'+user;

export function clearFinishedWorkout(user:string,startTime:string) {
  try {
    const raw=localStorage.getItem(key(user));
    if(raw && JSON.parse(raw).session?.startTime===startTime)localStorage.removeItem(key(user));
  } catch { /* A storage failure must not prevent opening the receipt. */ }
}

export function hasPendingWorkout(user:string,startTime:string) {
  try {
    const raw=localStorage.getItem(key(user));
    const saved=raw && JSON.parse(raw).session;
    return saved?.phase==='summary' && saved.startTime===startTime;
  } catch { return false; }
}

export function isWorkoutSaved(user:string,session:SessionV3State) {
  try {
    const raw=localStorage.getItem(key(user));
    return !!raw && JSON.stringify(JSON.parse(raw).session)===JSON.stringify(session);
  } catch { return false; }
}

// Camera evidence and trials never enter storage.
export function resumeTraining(user:string) {
  try {
    const raw=localStorage.getItem(key(user));
    if(!raw || useSessionStore.getState().sessionV3)return;
    const {saved,session}:{saved:number;session:SessionV3State}=JSON.parse(raw);
    const pending=session?.phase==='summary';
    if(!Number.isFinite(saved) || !session || !Number.isFinite(Date.parse(session.startTime)) ||
      session.missionId==='exam' || !Array.isArray(session.blocks) || !session.blocks.length ||
      !Array.isArray(session.templateBlocks) || session.templateBlocks.length!==session.blocks.length ||
      session.totalBlocks!==session.blocks.length || !Array.isArray(session.difficultyFeedback) ||
      !['block-active','resting','paused','block-complete','end-early','summary'].includes(session.phase) ||
      session.blocks.some((b,i)=>!b || !session.templateBlocks[i] || typeof b.exerciseName!=='string' ||
        !Number.isInteger(b.targetSets) || b.targetSets<1 || b.targetSets>20 ||
        !Number.isInteger(b.completedSets) || b.completedSets<0 || b.completedSets>b.targetSets ||
        (b.restTaken!=null && (!Array.isArray(b.restTaken) || b.restTaken.some(n=>!Number.isInteger(n) || n<0))) ||
        (b.setAmounts!=null && (!Array.isArray(b.setAmounts) || b.setAmounts.length!==b.completedSets))) ||
      (!pending && (!session.blocks[session.currentBlockIndex] ||
        (Date.now()-saved>24*3600000 && !session.timedSeconds && !session.blocks.some(b=>b.completedSets))))) {
      localStorage.removeItem(key(user));
      return;
    }
    // Older checkpoints used placeholder repetitions for timed sets. Keep the
    // session, but never turn those placeholders into measured seconds.
    const legacy=session.blocks.some(b=>!b.setAmounts);
    for (const block of session.blocks) {
      if (block.setAmounts) continue;
      const target=block.targetReps;
      let remaining=typeof target==='number' ? block.completedReps : 0;
      block.setAmounts=Array.from({length:block.completedSets},()=>{
        const n=typeof target==='number'?Math.min(target,remaining):0;
        remaining-=n;
        return n;
      });
      if (typeof target==='string') block.completedReps=0;
      block.done=typeof target==='number' && block.completedReps===target*block.targetSets;
    }
    if(legacy){
      const base=session.blocks.map(b=>typeof b.targetReps==='number'?28*(b.setAmounts??[]).filter(n=>n===b.targetReps).length:0);
      session.reps=session.blocks.reduce((sum,b)=>sum+b.completedReps,0);
      session.xpEarned=base.reduce((sum,n)=>sum+n,0);
      session.blockXpEarned=base[session.currentBlockIndex];
    }
    useSessionStore.setState({sessionV3:{...session,timerRunning:false,swapAlternatives:null}});
  } catch (error) {
    if(error instanceof SyntaxError) {
      try { localStorage.removeItem(key(user)); } catch { /* Storage disabled. */ }
    }
  }
}

export function trackTraining(user:string) {
  return useSessionStore.subscribe(({sessionV3:session},prior)=>{
    if(session===prior.sessionV3)return;
    const previous=prior.sessionV3;
    if(!session || session.missionId==='exam' || session.phase==='pre-session') {
      if(previous && previous.phase!=='summary')clearFinishedWorkout(user,previous.startTime);
      return;
    }
    try {
      const raw=localStorage.getItem(key(user));
      const saved=raw && JSON.parse(raw).session;
      // A stale view must not replace a finished workout awaiting its receipt.
      if(saved?.phase==='summary')return;
      if(saved && saved.startTime!==session.startTime && Date.parse(saved.startTime)>Date.parse(session.startTime))return;
      localStorage.setItem(key(user),JSON.stringify({saved:Date.now(),session}));
    } catch { /* Storage limits must not block training. */ }
  });
}

// Detach synchronously, before clearing memory. An account switch is not a discard.
export function watchTrainingAccounts(){
  let owner=useAuthStore.getState().currentUser?.id;
  if(owner)resumeTraining(owner);
  let stop=owner?trackTraining(owner):undefined;
  const unsubscribe=useAuthStore.subscribe(({currentUser})=>{
    if(owner===currentUser?.id)return;
    stop?.();
    const store=useSessionStore.getState();
    store.endSession();
    store.clearFocusSelection();
    owner=currentUser?.id;
    if(owner)resumeTraining(owner);
    stop=owner?trackTraining(owner):undefined;
  });
  return ()=>{unsubscribe();stop?.();};
}
