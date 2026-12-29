import { durationSeconds } from './workoutTarget';
import type { FitnessGoal, WorkoutType, SessionBlock, SessionTemplate } from '../domain/types';
import type { Run, Move } from './trials';

const rotation:Record<FitnessGoal,WorkoutType[]>={
  strength:['upper-body','lower-body','cardio-endurance','full-body','core-stability'],
  endurance:['cardio-endurance','full-body','cardio-endurance','core-stability','lower-body'],
  general:['full-body','cardio-endurance','upper-body','lower-body','core-stability'],
  'weight-loss':['full-body','cardio-endurance','lower-body','upper-body','cardio-endurance'],
};
export const labels:Record<WorkoutType,string>={
  'upper-body':'Upper body','lower-body':'Lower body','full-body':'Full body',
  'cardio-endurance':'Cardio endurance','core-stability':'Core stability','mobility-recovery':'Recovery',
};
const focus:Record<Move,WorkoutType>={push:'upper-body',squat:'lower-body',plank:'core-stability'};
// A new promotion closes its preparation. A daily clear must not erase a missed rank exam.
export function nextPractice(runs:Run[],today:string,practiced?:Partial<Record<Move,string>>) {
  const rank=runs.find(r=>r.mode==='rank');
  const last=rank?.passed===false ? rank : runs[0];
  if(!last || last.passed!==false || !last.finished_at || !last.results.length)return;
  const finished=Date.parse(last.finished_at);
  const i=last.results.length-1;
  const match=practiced?.[last.movements[i]];
  if(match && Date.parse(match)>=finished)return;
  const day=new Date(finished+8*3600000).toISOString().slice(0,10);
  if(last.mode!=='rank' && Date.parse(today)-Date.parse(day)>7*86400000)return;
  return {move:last.movements[i],achieved:last.results[i],goal:last.goals[i],trial:last};
}

export function weekPlan(goal:FitnessGoal, days:number[], runs:Run[], today:string, fatigue:number, practiced?:Partial<Record<Move,string>>) {
  const weekday=(new Date(today).getUTCDay()+6)%7;
  const monday=Date.parse(today)-weekday*86400000;
  const practice=nextPractice(runs,today,practiced);
  const gap=practice?.move;
  const base=[...rotation[goal]];
  const scheduled=[...days].sort((a,b)=>a-b);
  // Rotate smaller schedules through the whole cycle instead of always repeating Monday.
  const offset=scheduled.length<5 ? Math.floor(monday/604800000)*scheduled.length : 0;
  const types:WorkoutType[]=scheduled.map((_,i)=>base[(offset+i)%base.length]);
  let next=-1;
  if(gap) {
    const start=weekday+1+(fatigue>75?1:0);
    next=scheduled.findIndex(n=>n>=start);
    if(next!==-1) {
      const swap=types.indexOf(focus[gap],next);
      if(swap>=0) types[swap]=types[next];
      types[next]=focus[gap];
    }
  }
  return Array.from({length:7},(_,i)=>{
    const key=new Date(monday+i*86400000).toISOString().slice(0,10);
    const rest=!scheduled.includes(i+1);
    const light=rest || (key===today && fatigue>75);
    const type:WorkoutType=light?'mobility-recovery':types[scheduled.indexOf(i+1)];
    return {key,rest,type,focus:gap && scheduled[next]===i+1 && type===focus[gap]?gap:undefined};
  });
}

export function sessionMinutes(blocks:SessionBlock[]) {
  const seconds=blocks.reduce((sum,b)=>{
    const duration=typeof b.reps==='number'?b.reps*3:
      durationSeconds(b.reps)||30;
    return sum+b.sets*duration+(b.sets-1)*b.restSeconds+15;
  },0);
  return Math.max(1,Math.ceil(seconds/60));
}

// Keep the existing warm-up, cool-down and session volume. Practice one missed
// movement at a smaller target rather than repeating the entire exam at maximum effort.
export function prepareStage(template:SessionTemplate,move:Move,achieved:number) {
  const exerciseName={push:'Push-ups',squat:'Bodyweight squats',plank:'Plank'}[move];
  const blocks=[...template.blocks];
  const main=blocks.findIndex(b=>b.phase==='main');
  if(main<0)return template;
  const existing=blocks.findIndex(b=>b.exerciseName===exerciseName && b.phase==='main');
  if(existing>main) [blocks[main],blocks[existing]]=[blocks[existing],blocks[main]];
  const amount=Math.max(1,Math.floor(achieved*.7));
  const reps=move==='plank'?Math.min(30,amount)+'s':Math.min(12,amount);
  blocks[main]={exerciseName,reps,sets:1,restSeconds:45,trackingMethod:'manual',phase:'main',
    notes:achieved===0?'Try one short practice effort. Skip this block if the movement is uncomfortable.':'Practice the movement from your last trial. Skip it if it feels uncomfortable.'};
  return {...template,blocks,estimatedMinutes:sessionMinutes(blocks)};
}

/** Shorten optional workouts only. Preserve the warm-up, cool-down and rest intervals. */
export function fitWorkout(template:SessionTemplate, minutes:number) {
  if(!minutes || sessionMinutes(template.blocks)<=minutes)return template;
  const blocks=template.blocks.map(b=>({...b}));
  const main=blocks.filter(b=>!b.phase || b.phase==='main');
  while(sessionMinutes(blocks)>minutes && main.length){
    const extra=main.reduce((a,b)=>a.sets>b.sets?a:b);
    if(extra.sets>1)extra.sets--;
    else if(main.length>1)blocks.splice(blocks.indexOf(main.pop()!),1);
    else break;
  }
  return {...template,blocks,estimatedMinutes:sessionMinutes(blocks)};
}
