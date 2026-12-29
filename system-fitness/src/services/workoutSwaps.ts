import type { EquipmentItemId, MovementRestriction, SessionBlock } from '../domain/types';
import { filterTraining } from './trainingRestrictions';

// A replacement has its own unit and equipment. Only offer reviewed alternatives.
type Option = [string, number|string, EquipmentItemId?];
const options: Record<string,Option[]> = {
  'Push-ups': [['Knee push-ups',8],['Incline push-ups',8,'bench']],
  'Dumbbell bench press': [['Push-ups',8],['Floor press',8,'dumbbells']],
  'Pike push-ups': [['Push-ups',8],['Incline push-ups',8,'bench']],
  'Overhead press': [['Pike push-ups',6],['Arnold press (lighter)',8,'dumbbells']],
  'Dumbbell rows': [['Superman holds','20s'],['Resistance band rows',10,'resistance-bands']],
  'Tricep dips': [['Tricep push-downs (band)',8,'resistance-bands'],['Diamond push-ups',5]],
  'Chin-up negatives': [['Band-assisted rows',8,'resistance-bands'],['Dumbbell rows',8,'dumbbells']],
  'Bodyweight squats': [['Wall sit','20s'],['Reverse lunges',6]],
  'Goblet squats': [['Bodyweight squats',10],['Split squats',6]],
  'Romanian deadlifts': [['Good mornings (bodyweight)',8],['Glute bridges',8]],
  'Single-leg deadlifts': [['Glute bridges',8],['Romanian deadlifts',8,'dumbbells']],
  'Reverse lunges': [['Bodyweight squats',8],['Split squats',6]],
  'Glute bridges': [['Hip thrusts (floor)',8],['Donkey kicks',8]],
  'Calf raises': [['Seated calf raises',10],['Single-leg calf raises',6]],
  'Plank': [['Dead bug',6],['Bird dog',6]],
  'Mountain climbers': [['High knees','20s'],['Jumping jacks','20s']],
  'Bicycle crunches': [['Dead bugs',8],['Leg raises',6]],
  'Dead bugs': [['Bird dogs',6],['Hollow body hold','20s']],
  'Dumbbell thrusters': [['Goblet squats',8,'dumbbells'],['Burpees (no jump)',5]],
  'Burpees': [['Squat thrust',6],['Burpees (no jump)',6]],
  'Run intervals': [['High knees','20s'],['Brisk walk','60s']],
  'High knees': [['Marching in place','30s'],['Step touch','30s']],
  'Jumping jacks': [['Step jacks','30s'],['High knees','20s']],
};

export function workoutSwaps(source:SessionBlock, equipment:EquipmentItemId[], restrictions:MovementRestriction[]) {
  const choices:SessionBlock[]=[];
  for (const [exerciseName,dose,required] of options[source.exerciseName]??[]) {
    if (required && !equipment.includes(required)) continue;
    const reps=typeof source.reps==='number' && typeof dose==='number' ? Math.min(source.reps,dose) : dose;
    choices.push({exerciseName,sets:source.sets,reps,restSeconds:source.restSeconds,phase:source.phase,trackingMethod:'manual'});
  }
  return filterTraining(choices,restrictions).blocks;
}
