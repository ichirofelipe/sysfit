import type { SessionTemplate } from '../domain/types';
import { sessionMinutes } from '../lib/plan';
import { getSupabaseBrowserClient } from '../lib/supabase';

export type ProgramRules = { start:string|null; week:number; targets:Record<string,number> };
export type ExerciseEntry = {
  day:string; target:string; sets:number; done:boolean; effort:number|null;
  amounts:number[]; weights:(number|null)[]|null;
};
export type ExerciseHistory = {
  name:string; timed:boolean; best:number; heaviest:number|null; last_day:string;
  entries:ExerciseEntry[];
};
export type WeekSummary = {
  week:number; first_day:string; active:number; sessions:number; sets:number; partial:number; hard:number;
};
export type TrainingProgress = ProgramRules & { exercises:ExerciseHistory[]; weeks:WeekSummary[] };

async function read<T>(name:string):Promise<T>{
  const {data,error}=await getSupabaseBrowserClient().rpc(name);
  if(error || !data) throw new Error('Could not load your program. Check your connection and database version.');
  return data;
}
export const loadTrainingProgress=()=>read<TrainingProgress>('training_progress');
export const loadProgramRules=()=>read<ProgramRules>('program_rules');
export const startTrainingCycle=()=>read<string>('start_training_cycle');

export const phases=[
  {title:'Baseline',detail:'Follow your schedule and log your sets. Your first week establishes a starting point.'},
  {title:'Build',detail:'Two matching training days can raise a daily target by one rep or five seconds. Difficult ratings take priority.'},
  {title:'Challenge prep',detail:'Keep building on your daily sets. Practice your weakest exam movement before a full rehearsal.'},
  {title:'Recovery & review',detail:'Daily exercises drop one set where possible. Compare your results and recheck your benchmark when ready.'},
];

// Keep the same bounds as valid_training_plan. Never change exam, weekly or custom targets.
export function applyProgram(template:SessionTemplate, rules:ProgramRules, multiplier:number):SessionTemplate {
  if(![2,3,4].includes(rules.week))return template;
  const blocks=template.blocks.map(block=>{
    if(block.phase!=='main')return block;
    if(rules.week===4)return {...block,sets:Math.max(1,block.sets-1)};
    const goal=rules.targets[block.exerciseName];
    if(!goal || multiplier!==1)return block;
    const timed=typeof block.reps==='string';
    if(timed && !/^\d+s$/.test(String(block.reps)))return block;
    const base=parseInt(String(block.reps),10);
    const next=Math.max(base,Math.min(goal,base+(timed?10:3)));
    return {...block,reps:timed?next+'s':next};
  });
  return {...template,blocks,estimatedMinutes:sessionMinutes(blocks)};
}

export function setSummary(entry:ExerciseEntry,timed:boolean){
  return entry.amounts.map((amount,i)=>{
    const weight=entry.weights?.[i];
    return amount+(timed?'s':amount===1?' rep':' reps')+(weight==null?'':weight===0?' BW':' @ '+weight+' kg');
  }).join(' · ');
}

// Compare matched sets, keeping changes in load separate from changes in repetitions.
export function exerciseChange(exercise:ExerciseHistory){
  const [latest,previous]=exercise.entries;
  if(!previous)return 'First recorded effort';
  const sameCount=latest.amounts.length===previous.amounts.length;
  if(!sameCount)return 'Set count changed · Compare individual sets below';
  const matchedWeights=latest.amounts.every((_,i)=>(latest.weights?.[i]??null)===(previous.weights?.[i]??null));
  const delta=latest.amounts.reduce((sum,n,i)=>sum+n-previous.amounts[i],0);
  if(!matchedWeights){
    if(latest.amounts.every((n,i)=>n===previous.amounts[i] && latest.weights?.[i]!=null && previous.weights?.[i]!=null)){
      const changes=latest.amounts.map((_,i)=>latest.weights![i]!-previous.weights![i]!);
      const change=changes[0];
      if(changes.every(n=>Math.abs(n-change)<.001))return (change>0?'+':'')+Number(change.toFixed(2))+' kg per set at the same '+(exercise.timed?'duration':'reps');
    }
    return 'Load changed · Compare individual sets below';
  }
  if(delta===0)return 'Same total as the previous entry';
  return (delta>0?'+':'')+delta+(exercise.timed?'s':Math.abs(delta)===1?' rep':' reps')+' across the same number of sets';
}

export function weekReview(week:WeekSummary, previous:WeekSummary){
  if(!week.active)return 'No main sets recorded yet. Your next workout will appear here.';
  const delta=week.sets-previous.sets;
  const change=!previous.active?'Your first comparison starts next week.':
    delta===0?'Same number of full sets as last week.':
    Math.abs(delta)+(Math.abs(delta)===1?' set':' sets')+(delta>0?' more':' fewer')+' than last week.';
  const note=week.hard?'You rated '+week.hard+' workout'+(week.hard===1?'':'s')+' difficult. Review your next targets.':
    week.partial?'You ended '+week.partial+' session'+(week.partial===1?'':'s')+' early. Try a shorter session if time is tight.':
    'All recorded sessions completed.';
  return change+' '+note;
}
