import {getTrial,type Move,type Run,type Trial} from './trials';

// Each distinct single-stage target is a personal milestone, independent of promotion.
const exams=(['E','D','C','B','A','S','SS','SSS'] as const).map(rank=>getTrial(rank,'rank','')!);
export function mastery(move:Move,best:number){
  const marks=[...new Set(exams.flatMap(exam=>exam.goals.filter((_,i)=>exam.movements[i]===move)))].sort((a,b)=>a-b);
  return {earned:marks.filter(n=>best>=n).length,total:marks.length,next:marks.find(n=>n>best)};
}

export const benchmarkLink=(move:Move)=>'/exam/active?practice=benchmark&move='+move;

export type MovementRecords=Partial<Record<Move,{
  recent?:number|null; recent_since_exam?:number|null; last_at?:string|null;
  best:number; benchmark:number|null; latest:number|null; checks:number; since_exam:number|null;
}>>;

export function missedStage(latest:Run[]){
  const run=latest.find(r=>r.mode==='rank');
  if(!run || run.passed!==false || run.interrupted || !run.results.length || !run.finished_at)return;
  const i=run.results.length-1;
  return {target:run.target,move:run.movements[i],goal:run.goals[i],amount:run.results[i],at:run.finished_at};
}

// A demonstrated recovery can retire the reduced practice block, even if no
// manual workout was logged. Keep actual training dates separate in the journal.
export function practiceDates(latest:Run[],records?:MovementRecords,trained?:Partial<Record<Move,string>>){
  const miss=missedStage(latest);
  if(!miss || (records?.[miss.move]?.since_exam??0)<miss.goal)return trained;
  return {...trained,[miss.move]:miss.at};
}

export const prepType={push:'upper-body',squat:'lower-body',plank:'core-stability'} as const;
export const prepExercise={push:'Push-ups',squat:'Bodyweight squats',plank:'Plank'} as const;
export function prepState(move:Move){
  return {missionId:'general-training',archetype:prepType[move],prepMove:move,loadoutItemIds:['bodyweight']};
}

export function rehearsal(trial:Trial,results:number[]){
  const missed=trial.goals.findIndex((goal,i)=>(results[i]??0)<goal);
  const cleared=missed===-1?trial.goals.length:missed;
  const focus=trial.movements[cleared];
  return {cleared,focus,repeat:!!focus && trial.movements.slice(0,cleared).includes(focus)};
}

export function examProgress(trial:Trial,latest:Run[],records:MovementRecords,blocked:Move[],now=Date.now()){
  const miss=missedStage(latest);
  const rows=[...new Set(trial.movements)].map(move=>{
    // Compare single sets with the highest individual target. Separate sets
    // cannot attest to completing a full circuit in order.
    const stages=trial.goals.filter((_,i)=>trial.movements[i]===move);
    const goal=Math.max(...stages);
    const failed=miss?.target===trial.target && miss.move===move ? miss : undefined;
    const record=records[move];
    const best=record?.best??0;
    const cutoff=now-28*86400000;
    const recentMiss=failed && Date.parse(failed.at)>=cutoff?failed.amount:0;
    const measured=failed ? Math.max(recentMiss,record?.recent_since_exam??0) : record?.recent??0;
    const stale=best>0 && !measured && (!record?.last_at || Date.parse(record.last_at)<cutoff);
    const remaining=Math.max(0,goal-measured);
    return {move,stages,goal,best,stale,measured,failed,remaining,blocked:blocked.includes(move),
      ratio:Math.min(1,measured/goal)};
  });
  const met=rows.filter(row=>row.remaining===0).length;
  const focus=rows.filter(row=>!row.blocked && row.remaining)
    .sort((a,b)=>Number(!!b.failed)-Number(!!a.failed)||a.ratio-b.ratio)[0];
  return {rows,met,focus};
}
