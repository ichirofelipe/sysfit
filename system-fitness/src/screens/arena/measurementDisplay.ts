import {experiments,type Experiment} from '../../lib/movementLab';
import {lookupExercisePosePreviewAsset} from '../../lib/exerciseMedia';
export const units=['reps','sec','sec','reps','reps'];
export function artwork(key:Experiment){
  const name=key==='jumps'?'Jump squats':key==='burpees'?'Burpees (no jump)':experiments[key][0];
  return lookupExercisePosePreviewAsset(name);
}
export const labSeconds=(key:Experiment)=>key==='knees'||key==='jumps'?30:60;
