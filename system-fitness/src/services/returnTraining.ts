import type { ReturnProtocol, SessionTemplate } from '../domain/types';
import { RETURN_PROTOCOL_DAYS } from '../lib/formulas';
import { sessionMinutes } from '../lib/plan';
import { readActiveRestrictions } from './sessionPersistence';
import { filterTraining, hasMainWork } from './trainingRestrictions';

function buildComebackSession(): SessionTemplate {
  return {
    id: 'return-protocol-session',
    workoutType: 'mobility-recovery',
    label: 'Return to training',
    description: 'A reduced-intensity session designed to ease you back into training after time away. Light movement, breathing, and mobility work.',
    estimatedMinutes: 20,
    blocks: [
      { exerciseName: 'Cat-cow stretch', sets: 1, reps: '60s', restSeconds: 0, phase: 'warm-up' },
      { exerciseName: "World's greatest stretch", sets: 1, reps: 6, restSeconds: 0, notes: 'Each side - slow and controlled', phase: 'main' },
      { exerciseName: 'Bodyweight squats', sets: 2, reps: 10, restSeconds: 45, notes: 'Light tempo - focus on form', phase: 'main' },
      { exerciseName: 'Wall push-ups', sets: 2, reps: 12, restSeconds: 45, notes: 'Reduced load - rebuilding baseline', phase: 'main' },
      { exerciseName: 'Hip 90/90 stretch', sets: 1, reps: '45s', restSeconds: 0, notes: 'Each side', phase: 'main' },
      { exerciseName: 'Deep breathing', sets: 1, reps: '2 min', restSeconds: 0, notes: 'Full reset', phase: 'cool-down' },
    ],
    equipment: ['bodyweight'],
    tier: 'foundation',
    rpeRange: [3, 5],
  };
}

export function daysSinceTraining(last:string|null,now=Date.now()){
  const time=Date.parse(last??'');
  return Number.isFinite(time)?Math.max(0,Math.floor((now-time)/86400000)):0;
}

export function returnTraining(last:string|null):ReturnProtocol|null{
  const daysOffline=daysSinceTraining(last);
  if(daysOffline<RETURN_PROTOCOL_DAYS)return null;
  const template=buildComebackSession();
  const {blocks}=filterTraining(template.blocks,readActiveRestrictions());
  return {
    daysOffline,missionTitle:'Return to training',
    missionDescription:'A short bodyweight session with mobility work and a cooldown. Standard workout XP applies.',
    comebackSession:hasMainWork(blocks)?{...template,blocks,estimatedMinutes:sessionMinutes(blocks)}:undefined,
  };
}
