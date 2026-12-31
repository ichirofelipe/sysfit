// ──────────────────────────────────────────────
// Mock Prescription Engine (v3)
// ──────────────────────────────────────────────

import { ratingPercent } from '../lib/starterStats';
import type { PrescriptionEngine } from '../domain/contracts';
import type {
  EquipmentInventory,
  FitnessGoal,
  WorkoutType,
  ExperienceTier,
  SessionTemplate,
  SessionBlock,
  EquipmentItemId,
  MovementRestriction,
  PrescriptionScore,
  SessionArchetype,
  SessionFocusTarget,
  StatBlock,
  TrainingAdaptationProfile,
  UserProfile,
  WorkoutPrescription,
} from '../domain/types';
import {
  computeTrainingHistoryScore,
  computeAnthroModifier,
  computeCalibrationComposite,
  computeInitialPrescriptionScore,
  scoreToTier,
  TIER_SESSION_RULES,
  fatigueToModifier,
  computeLivePrescriptionScore,
} from '../lib/formulas';
import { normalizeMissionLoadoutItemIds } from '../lib/equipmentCatalog';
import {
  readFeedback,
  readFatigue,
  readAdaptationProfile,
  readProgression,
  readRecentExercises,
} from './sessionPersistence';
import type { FeedbackState } from './sessionPersistence';
import { filterTraining } from './trainingRestrictions';
import { sessionMinutes } from '../lib/plan';
import { buildFocusTarget } from '../lib/sessionFocus';

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Move recently-used items to end of array (deprioritize them) */
function deprioritizeRecent<T extends { exerciseName: string }>(
  blocks: T[],
  recentNames: string[],
): T[] {
  if (recentNames.length === 0) return blocks;
  const recentSet = new Set(recentNames);
  const fresh: T[] = [];
  const stale: T[] = [];
  for (const blockEntry of blocks) {
    if (recentSet.has(blockEntry.exerciseName)) {
      stale.push(blockEntry);
    } else {
      fresh.push(blockEntry);
    }
  }
  return [...fresh, ...stale];
}

function prioritizeMainBlock(
  blocks: SessionBlock[],
  priorityMatchers: Array<(exerciseName: string) => boolean> = [],
): SessionBlock[] {
  for (const matcher of priorityMatchers) {
    const priorityIndex = blocks.findIndex((blockEntry) => matcher(blockEntry.exerciseName.toLowerCase()));
    if (priorityIndex > 0) {
      const priorityBlock = blocks[priorityIndex];
      return [
        priorityBlock,
        ...blocks.slice(0, priorityIndex),
        ...blocks.slice(priorityIndex + 1),
      ];
    }
    if (priorityIndex === 0) return blocks;
  }

  return blocks;
}

// ── Session template catalog ──

const GOAL_TO_PRIMARY_TYPE: Record<FitnessGoal, WorkoutType> = {
  strength: 'upper-body',
  endurance: 'cardio-endurance',
  'weight-loss': 'full-body',
  general: 'full-body',
};

const GOAL_ALTERNATIVES: Record<FitnessGoal, WorkoutType[]> = {
  strength: ['lower-body', 'full-body'],
  endurance: ['full-body', 'mobility-recovery'],
  'weight-loss': ['cardio-endurance', 'core-stability'],
  general: ['upper-body', 'cardio-endurance'],
};

function block(
  exerciseName: string,
  sets: number,
  reps: number | string,
  restSeconds: number,
  notes?: string,
  trackingMethod?: 'motion' | 'manual',
): SessionBlock {
  return { exerciseName, sets, reps, restSeconds, notes, trackingMethod };
}

function withPhase(blocks: SessionBlock[]): SessionBlock[] {
  if (blocks.length < 2) return blocks;
  return blocks.map((blockEntry, index) => ({
    ...blockEntry,
    phase: index === 0 ? 'warm-up' : index === blocks.length - 1 ? 'cool-down' : 'main',
  }));
}

function buildVariedPhasedBlocks(
  warmUp: SessionBlock,
  mainBlocks: SessionBlock[],
  coolDown: SessionBlock,
  recentNames: string[],
  priorityMatchers: Array<(exerciseName: string) => boolean> = [],
): SessionBlock[] {
  const variedMainBlocks = [...mainBlocks.slice(0,1), ...deprioritizeRecent(mainBlocks.slice(1), recentNames)];

  return withPhase([
    warmUp,
    ...prioritizeMainBlock(variedMainBlocks, priorityMatchers),
    coolDown,
  ]);
}

function sliceMainBlocks(blocks: SessionBlock[], maxMain: number): SessionBlock[] {
  const warmUp = blocks.find((blockEntry) => blockEntry.phase === 'warm-up');
  const coolDown = blocks.find((blockEntry) => blockEntry.phase === 'cool-down');
  const mainBlocks = blocks
    .filter((blockEntry) => blockEntry.phase === 'main')
    .slice(0, maxMain);

  return [
    ...(warmUp ? [warmUp] : []),
    ...mainBlocks,
    ...(coolDown ? [coolDown] : []),
  ];
}

function resolveEquipmentCapabilities(equipment: EquipmentItemId[]) {
  return {
    hasBands: equipment.includes('resistance-bands'),
    hasDumbbells: equipment.includes('dumbbells'),
    hasPullUpBar: equipment.includes('pull-up-bar'),
    hasBench: equipment.includes('bench'),
    hasBarbell: equipment.includes('barbell'),
    hasCableMachine: equipment.includes('cable-machine'),
    hasTreadmill: equipment.includes('treadmill'),
    hasStationaryBike: equipment.includes('stationary-bike'),
    hasKettlebell: equipment.includes('kettlebell'),
    hasSquatRack: equipment.includes('squat-rack'),
    hasLegPress: equipment.includes('leg-press'),
  };
}

function upperBodyBlocks(
  sets: number,
  caps: ReturnType<typeof resolveEquipmentCapabilities>,
  focusId: string,
  recentNames: string[],
): SessionBlock[] {
  const pressName = caps.hasBarbell && caps.hasBench
    ? 'Barbell bench press'
    : caps.hasDumbbells
      ? caps.hasBench ? 'Dumbbell bench press' : 'Floor press'
      : caps.hasCableMachine
        ? 'Cable chest press'
        : 'Push-ups';
  const rowName = caps.hasCableMachine
    ? 'Seated cable rows'
    : caps.hasBarbell
      ? 'Barbell rows'
      : caps.hasDumbbells
        ? 'Dumbbell rows'
        : caps.hasPullUpBar
          ? 'Pull-ups'
          : caps.hasBands ? 'Resistance band rows' : 'Prone Y raises';
  const overheadName = caps.hasBarbell
    ? 'Barbell overhead press'
    : caps.hasDumbbells
      ? 'Overhead press'
      : caps.hasCableMachine
        ? 'Cable shoulder press'
        : 'Pike push-ups';
  const pullApartName = caps.hasBands
    ? 'Band pull-apart'
    : caps.hasCableMachine
      ? 'Cable face pulls'
      : 'Superman holds';
  const curlName = caps.hasCableMachine
    ? 'Cable curls'
    : caps.hasBands
      ? 'Band bicep curls'
      : caps.hasDumbbells
        ? 'Hammer curls'
        : caps.hasPullUpBar ? 'Chin-up negatives' : 'Shoulder taps';
  const warmUp = block('Dynamic upper-body warm-up', 1, '60s', 0);
  const coolDown = block('Upper-body cool-down stretch', 1, '75s', 0);
  const balancedMain = [
    block(pressName, sets, /Push-ups|press/i.test(pressName) && !caps.hasBarbell && !caps.hasDumbbells && !caps.hasCableMachine ? 12 : 10, 60, undefined, pressName === 'Push-ups' ? 'motion' : undefined),
    block(pullApartName, sets, caps.hasBands || caps.hasCableMachine ? 15 : '30s', 45),
    block(overheadName, sets, caps.hasBarbell || caps.hasDumbbells || caps.hasCableMachine ? 8 : 10, 60, undefined, overheadName === 'Pike push-ups' ? 'motion' : undefined),
    block(rowName, sets, rowName === 'Pull-ups' ? 8 : 10, 60),
    block(caps.hasBench ? 'Tricep dips' : 'Close-grip push-ups', sets, 12, 45),
    block(curlName, sets, 10, 45),
  ];

  switch (focusId) {
    case 'chest-triceps':
      return buildVariedPhasedBlocks(warmUp, [
        block(pressName, sets, pressName === 'Push-ups' ? 12 : 10, 60, undefined, pressName === 'Push-ups' ? 'motion' : undefined),
        block(caps.hasBench ? 'Tricep dips' : 'Close-grip push-ups', sets, 12, 45),
        block(caps.hasDumbbells ? 'Floor press' : caps.hasCableMachine ? 'Cable fly' : 'Diamond push-ups', sets, caps.hasDumbbells || caps.hasCableMachine ? 10 : 8, 50, undefined, !caps.hasDumbbells && !caps.hasCableMachine ? 'motion' : undefined),
        block(overheadName, sets, caps.hasBarbell || caps.hasDumbbells || caps.hasCableMachine ? 8 : 10, 60, undefined, overheadName === 'Pike push-ups' ? 'motion' : undefined),
        block(rowName, sets, rowName === 'Pull-ups' ? 8 : 10, 60),
        block(curlName, sets, 10, 45),
      ], coolDown, recentNames);
    case 'back-biceps':
      return buildVariedPhasedBlocks(warmUp, [
        block(rowName, sets, rowName === 'Pull-ups' ? 8 : 10, 60),
        block(caps.hasBands ? 'Resistance band rows' : caps.hasCableMachine ? 'Lat pulldown' : 'Superman holds', sets, caps.hasBands || caps.hasCableMachine ? 12 : '30s', 45),
        block(curlName, sets, 10, 45),
        block(overheadName, sets, caps.hasBarbell || caps.hasDumbbells || caps.hasCableMachine ? 8 : 10, 60, undefined, overheadName === 'Pike push-ups' ? 'motion' : undefined),
        block(pressName, sets, pressName === 'Push-ups' ? 12 : 10, 60, undefined, pressName === 'Push-ups' ? 'motion' : undefined),
        block(caps.hasBench ? 'Tricep dips' : 'Close-grip push-ups', sets, 12, 45),
      ], coolDown, recentNames, [
        (name) => /row|chin|inverted/.test(name),
        (name) => /pull|lat/.test(name),
      ]);
    case 'shoulders':
      return buildVariedPhasedBlocks(warmUp, [
        block(overheadName, sets, caps.hasBarbell || caps.hasDumbbells || caps.hasCableMachine ? 8 : 10, 60, undefined, overheadName === 'Pike push-ups' ? 'motion' : undefined),
        block(caps.hasDumbbells ? 'Arnold press' : caps.hasCableMachine ? 'Cable lateral raise' : 'Shoulder taps', sets, caps.hasDumbbells || caps.hasCableMachine ? 10 : 20, 45),
        block(pullApartName, sets, caps.hasBands || caps.hasCableMachine ? 15 : '30s', 45),
        block(pressName, sets, pressName === 'Push-ups' ? 12 : 10, 60, undefined, pressName === 'Push-ups' ? 'motion' : undefined),
        block(rowName, sets, rowName === 'Pull-ups' ? 8 : 10, 60),
        block(caps.hasBench ? 'Tricep dips' : 'Close-grip push-ups', sets, 12, 45),
      ], coolDown, recentNames);
    case 'arms':
      return buildVariedPhasedBlocks(warmUp, [
        block(curlName, sets, 12, 45),
        block(caps.hasBench ? 'Tricep dips' : 'Close-grip push-ups', sets, 12, 45),
        block(caps.hasDumbbells ? 'Floor press' : caps.hasCableMachine ? 'Cable tricep pressdown' : 'Diamond push-ups', sets, caps.hasDumbbells || caps.hasCableMachine ? 10 : 8, 50, undefined, !caps.hasDumbbells && !caps.hasCableMachine ? 'motion' : undefined),
        block(caps.hasDumbbells ? 'Arnold press' : overheadName, sets, caps.hasDumbbells ? 10 : 10, 60, undefined, !caps.hasDumbbells && overheadName === 'Pike push-ups' ? 'motion' : undefined),
        block(rowName, sets, rowName === 'Pull-ups' ? 8 : 10, 60),
        block(pressName, sets, pressName === 'Push-ups' ? 12 : 10, 60, undefined, pressName === 'Push-ups' ? 'motion' : undefined),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

function lowerBodyBlocks(
  sets: number,
  caps: ReturnType<typeof resolveEquipmentCapabilities>,
  focusId: string,
  recentNames: string[],
): SessionBlock[] {
  const squatName = caps.hasBarbell && caps.hasSquatRack
    ? 'Back squats'
    : caps.hasKettlebell
      ? 'Kettlebell goblet squats'
      : caps.hasDumbbells
        ? 'Goblet squats'
        : caps.hasLegPress
          ? 'Leg press'
          : 'Bodyweight squats';
  const hingeName = caps.hasBarbell
    ? 'Romanian deadlifts'
    : caps.hasKettlebell
      ? 'Kettlebell deadlifts'
      : caps.hasDumbbells
        ? 'Romanian deadlifts'
        : 'Single-leg deadlifts';
  const warmUp = block('Leg swings', 1, '30s', 0, 'Each side');
  const coolDown = block('Standing quad stretch', 1, '45s', 0, 'Each side');
  const balancedMain = [
    block(squatName, sets, 15, 60, undefined, squatName === 'Bodyweight squats' ? 'motion' : undefined),
    block(hingeName, sets, 12, 60),
    block('Reverse lunges', sets, 12, 60, 'Each side', 'motion'),
    block('Glute bridges', sets, 15, 45),
    block('Calf raises', sets, 20, 30),
    block('Wall sit', sets, '30s', 45),
  ];

  switch (focusId) {
    case 'quads':
      return buildVariedPhasedBlocks(warmUp, [
        block(squatName, sets, 15, 60, undefined, squatName === 'Bodyweight squats' ? 'motion' : undefined),
        block(caps.hasBench ? 'Step-ups' : 'Reverse lunges', sets, 12, 45, 'Each side'),
        block('Reverse lunges', sets, 12, 60, 'Each side', 'motion'),
        block('Wall sit', sets, '30s', 45),
        block('Glute bridges', sets, 15, 45),
        block('Calf raises', sets, 20, 30),
      ], coolDown, recentNames, [
        (name) => /squat|step-up|lunge|wall sit/.test(name),
      ]);
    case 'hamstrings-glutes':
      return buildVariedPhasedBlocks(warmUp, [
        block(hingeName, sets, 12, 60),
        block('Glute bridges', sets, 15, 45),
        block('Reverse lunges', sets, 12, 60, 'Each side', 'motion'),
        block(caps.hasBarbell ? 'Good mornings' : 'Hip hinge reach', sets, caps.hasBarbell ? 12 : 10, 50),
        block('Calf raises', sets, 20, 30),
        block('Wall sit', sets, '30s', 45),
      ], coolDown, recentNames);
    case 'glutes':
      return buildVariedPhasedBlocks(warmUp, [
        block(caps.hasBarbell && caps.hasBench ? 'Hip thrusts' : 'Glute bridges', sets, caps.hasBarbell && caps.hasBench ? 12 : 15, 45),
        block('Reverse lunges', sets, 12, 60, 'Each side', 'motion'),
        block('Bodyweight squats', sets, 15, 45, undefined, 'motion'),
        block('Donkey kicks', sets, 14, 30, 'Each side'),
        block('Calf raises', sets, 20, 30),
        block('Wall sit', sets, '30s', 45),
      ], coolDown, recentNames);
    case 'calves':
      return buildVariedPhasedBlocks(warmUp, [
        block('Calf raises', sets, 20, 30),
        block('Single-leg calf raises', sets, 12, 30, 'Each side'),
        block(caps.hasBench ? 'Step-ups' : 'Reverse lunges', sets, 12, 45, 'Each side'),
        block(squatName, sets, 15, 60, undefined, squatName === 'Bodyweight squats' ? 'motion' : undefined),
        block('Glute bridges', sets, 15, 45),
        block('Wall sit', sets, '30s', 45),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

function fullBodyBlocks(
  sets: number,
  caps: ReturnType<typeof resolveEquipmentCapabilities>,
  focusId: string,
  recentNames: string[],
): SessionBlock[] {
  const powerName = caps.hasBarbell
    ? 'Barbell thrusters'
    : caps.hasDumbbells
      ? 'Dumbbell thrusters'
      : caps.hasKettlebell
        ? 'Kettlebell swings'
        : 'Burpees';
  const rowName = caps.hasCableMachine
    ? 'Cable rows'
    : caps.hasDumbbells
      ? 'Dumbbell rows'
      : 'Superman holds';
  const warmUp = block("World's greatest stretch", 1, 5, 0, 'Each side');
  const coolDown = block('Deep breathing', 1, '2 min', 0);
  const balancedMain = [
    block(powerName, sets, powerName === 'Burpees' ? 8 : powerName === 'Kettlebell swings' ? 14 : 10, 60, undefined, powerName === 'Burpees' ? 'motion' : undefined),
    block('Push-ups', sets, 12, 45, undefined, 'motion'),
    block('Bodyweight squats', sets, 15, 45, undefined, 'motion'),
    block('Plank', sets, '30s', 30),
    block(rowName, sets, rowName === 'Superman holds' ? '30s' : 10, 60),
    block('Mountain climbers', sets, '30s', 30),
  ];

  switch (focusId) {
    case 'strength-bias':
      return buildVariedPhasedBlocks(warmUp, [
        block(powerName === 'Burpees' ? 'Bodyweight squats' : powerName, sets, powerName === 'Burpees' ? 15 : 10, 60, undefined, powerName === 'Burpees' ? 'motion' : undefined),
        block('Push-ups', sets, 12, 45, undefined, 'motion'),
        block(rowName === 'Superman holds' ? 'Prone Y raises' : rowName, sets, 10, 60),
        block(caps.hasBarbell || caps.hasDumbbells || caps.hasKettlebell ? 'Romanian deadlifts' : 'Reverse lunges', sets, 12, 60, undefined, !(caps.hasBarbell || caps.hasDumbbells || caps.hasKettlebell) ? 'motion' : undefined),
        block('Plank', sets, '30s', 30),
        block('Mountain climbers', sets, '30s', 30),
      ], coolDown, recentNames);
    case 'endurance-bias':
      return buildVariedPhasedBlocks(warmUp, [
        block(powerName, sets, powerName === 'Burpees' ? 8 : powerName === 'Kettlebell swings' ? 16 : 10, 45, undefined, powerName === 'Burpees' ? 'motion' : undefined),
        block('Mountain climbers', sets, '30s', 20),
        block('Jumping jacks', sets, '45s', 20),
        block('Push-ups', sets, 12, 30, undefined, 'motion'),
        block('Bodyweight squats', sets, 18, 30, undefined, 'motion'),
        block('Plank', sets, '30s', 20),
      ], coolDown, recentNames);
    case 'power-bias':
      return buildVariedPhasedBlocks(warmUp, [
        block(powerName === 'Burpees' ? 'Jump squats' : powerName, sets, powerName === 'Burpees' ? 10 : 8, 60, undefined, powerName === 'Burpees' ? 'motion' : undefined),
        block(caps.hasBarbell ? 'Push press' : caps.hasDumbbells ? 'Push press' : 'Burpees', sets, 8, 60, undefined, !(caps.hasBarbell || caps.hasDumbbells) ? 'motion' : undefined),
        block('High knees', sets, '30s', 30),
        block('Reverse lunges', sets, 10, 45, 'Each side', 'motion'),
        block('Push-ups', sets, 10, 45, undefined, 'motion'),
        block('Plank', sets, '30s', 30),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

function coreBlocks(
  sets: number,
  caps: ReturnType<typeof resolveEquipmentCapabilities>,
  focusId: string,
  recentNames: string[],
): SessionBlock[] {
  const antiRotationName = caps.hasCableMachine
    ? 'Cable Pallof press'
    : caps.hasBands
      ? 'Pallof press iso'
      : 'Bodyweight brace hold';
  const warmUp = block('Cat-cow stretch', 1, '30s', 0);
  const coolDown = block("Child's pose breathing", 1, '45s', 0);
  const balancedMain = [
    block('Plank', sets, '30s', 30),
    block('Dead bugs', sets, 12, 30, 'Each side'),
    block('Bird dogs', sets, 10, 30, 'Each side'),
    block('Bicycle crunches', sets, 20, 30),
    block('Side plank', sets, '20s', 30, 'Each side'),
    block(antiRotationName, sets, '20s', 30, caps.hasBands ? 'With band' : caps.hasCableMachine ? 'Cable stack' : 'Bodyweight'),
  ];

  switch (focusId) {
    case 'anti-rotation':
      return buildVariedPhasedBlocks(warmUp, [
        block(antiRotationName, sets, '20s', 30, caps.hasBands ? 'With band' : caps.hasCableMachine ? 'Cable stack' : 'Bodyweight'),
        block('Bird dogs', sets, 10, 30, 'Each side'),
        block('Single-arm carry march', sets, '30s', 30, 'Each side'),
        block('Side plank', sets, '20s', 30, 'Each side'),
        block('Dead bugs', sets, 12, 30, 'Each side'),
        block('Plank', sets, '30s', 30),
      ], coolDown, recentNames);
    case 'bracing':
      return buildVariedPhasedBlocks(warmUp, [
        block('Plank', sets, '30s', 30),
        block('Hollow hold', sets, '20s', 30),
        block('Dead bugs', sets, 12, 30, 'Each side'),
        block(antiRotationName, sets, '20s', 30, caps.hasBands ? 'With band' : caps.hasCableMachine ? 'Cable stack' : 'Bodyweight'),
        block('Side plank', sets, '20s', 30, 'Each side'),
        block('Bird dogs', sets, 10, 30, 'Each side'),
      ], coolDown, recentNames);
    case 'balance':
      return buildVariedPhasedBlocks(warmUp, [
        block('Bird dogs', sets, 10, 30, 'Each side'),
        block('Dead bugs', sets, 12, 30, 'Each side'),
        block('Side plank', sets, '20s', 30, 'Each side'),
        block('Single-leg deadlift reach', sets, 10, 30, 'Each side'),
        block(antiRotationName, sets, '20s', 30, caps.hasBands ? 'With band' : caps.hasCableMachine ? 'Cable stack' : 'Bodyweight'),
        block('Plank', sets, '30s', 30),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

function cardioBlocks(
  sets: number,
  caps: ReturnType<typeof resolveEquipmentCapabilities>,
  focusId: string,
  recentNames: string[],
): SessionBlock[] {
  const intervalName = caps.hasTreadmill
    ? 'Treadmill intervals'
    : caps.hasStationaryBike
      ? 'Bike intervals'
      : 'Run intervals';
  const steadyName = caps.hasTreadmill
    ? 'Treadmill steady run'
    : caps.hasStationaryBike
      ? 'Stationary bike ride'
      : 'Steady jog';
  const warmUp = block('Warm-up walk', 1, '3 min', 0);
  const coolDown = block('Cool-down walk', 1, '3 min', 0);
  const balancedMain = [
    block(intervalName, sets, intervalName === 'Bike intervals' ? '60s hard / 60s easy' : '60s run / 60s walk', 0),
    block('High knees', sets, '30s', 30),
    block('Jumping jacks', sets, '45s', 30),
    block('Bodyweight squats', sets, 15, 30),
  ];

  switch (focusId) {
    case 'steady-state':
      return buildVariedPhasedBlocks(warmUp, [
        block(steadyName, sets, '4 min', 0),
        block('Marching reset', sets, '45s', 15),
        block(caps.hasBench ? 'Step-ups' : 'Reverse lunges', sets, 12, 30, 'Each side'),
        block('Brisk walk', sets, '3 min', 0),
      ], coolDown, recentNames);
    case 'hiit':
      return buildVariedPhasedBlocks(warmUp, [
        block(intervalName, sets, intervalName === 'Bike intervals' ? '30s sprint / 60s easy' : '30s sprint / 60s walk', 0),
        block('High knees', sets, '30s', 20),
        block('Burpees', sets, 8, 30),
        block('Jumping jacks', sets, '45s', 20),
      ], coolDown, recentNames);
    case 'emom':
      return buildVariedPhasedBlocks(warmUp, [
        block('EMOM push pace', sets, '60s', 0),
        block('Bodyweight squats', sets, 15, 20),
        block('High knees', sets, '30s', 20),
        block('Mountain climbers', sets, '30s', 20),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

function mobilityBlocks(focusId: string, recentNames: string[]): SessionBlock[] {
  const warmUp = block('Gentle mobility warm-up', 1, '45s', 0);
  const coolDown = block('Deep breathing reset', 1, '90s', 0);
  const balancedMain = [
    block('World\'s greatest stretch', 1, 8, 0, 'Each side'),
    block('Hip 90/90 stretch', 1, '45s', 0, 'Each side'),
    block('Thoracic rotation', 1, 10, 0, 'Each side'),
    block('Foam roll (or self-massage)', 1, '60s', 0, 'Focus on tight areas'),
    block('Deep breathing', 1, '2 min', 0),
  ];

  switch (focusId) {
    case 'lower-mobility':
      return buildVariedPhasedBlocks(warmUp, [
        block('Hip 90/90 stretch', 1, '45s', 0, 'Each side'),
        block('Hamstring floss', 1, '45s', 0, 'Each side'),
        block('Ankle rocks', 1, 12, 0, 'Each side'),
        block('Figure-four stretch', 1, '45s', 0, 'Each side'),
        block('Deep breathing', 1, '2 min', 0),
      ], coolDown, recentNames);
    case 'upper-mobility':
      return buildVariedPhasedBlocks(warmUp, [
        block('Thoracic rotation', 1, 10, 0, 'Each side'),
        block('Chest opener stretch', 1, '45s', 0),
        block('Shoulder CARs', 1, 8, 0, 'Each side'),
        block('Wall slides', 1, 12, 0),
        block('Cat-cow stretch', 1, '60s', 0),
        block('Deep breathing', 1, '2 min', 0),
      ], coolDown, recentNames);
    case 'breathe-reset':
      return buildVariedPhasedBlocks(warmUp, [
        block('Child\'s pose breathing', 1, '60s', 0),
        block('Box breathing', 1, '2 min', 0),
        block('Thoracic rotation', 1, 8, 0, 'Each side'),
        block('Hip 90/90 stretch', 1, '45s', 0, 'Each side'),
        block('Deep breathing', 1, '2 min', 0),
      ], coolDown, recentNames);
    default:
      return buildVariedPhasedBlocks(warmUp, balancedMain, coolDown, recentNames);
  }
}

/** Generate session blocks based on workout type, focus, tier, and equipment. */
function generateBlocks(
  workoutType: WorkoutType,
  tier: ExperienceTier,
  equipment: EquipmentItemId[],
  focusTarget?: SessionFocusTarget | null,
  recentExercises: string[] = [],
): SessionBlock[] {
  const rules = TIER_SESSION_RULES[tier];
  const sets = rules.setsRange[0];
  const caps = resolveEquipmentCapabilities(equipment);
  const focusId = focusTarget?.focusId ?? buildFocusTarget(workoutType as SessionArchetype).focusId;

  const catalog: Record<WorkoutType, SessionBlock[]> = {
    'upper-body': upperBodyBlocks(sets, caps, focusId, recentExercises),
    'lower-body': lowerBodyBlocks(sets, caps, focusId, recentExercises),
    'full-body': fullBodyBlocks(sets, caps, focusId, recentExercises),
    'core-stability': coreBlocks(sets, caps, focusId, recentExercises),
    'cardio-endurance': cardioBlocks(sets, caps, focusId, recentExercises),
    'mobility-recovery': mobilityBlocks(focusId, recentExercises),
  };

  return sliceMainBlocks(catalog[workoutType] ?? catalog['full-body'], rules.blocks);
}

const WORKOUT_LABELS: Record<WorkoutType, string> = {
  'upper-body': 'Upper Body Session',
  'lower-body': 'Lower Body Session',
  'full-body': 'Full Body Session',
  'core-stability': 'Core Stability Session',
  'cardio-endurance': 'Cardio Endurance Session',
  'mobility-recovery': 'Mobility & Recovery Session',
};

const WORKOUT_DESCRIPTIONS: Record<WorkoutType, string> = {
  'upper-body': 'Chest, shoulders, back, and arms. Build pressing and pulling strength.',
  'lower-body': 'Quads, hamstrings, glutes, and calves. Build lower body power.',
  'full-body': 'Compound movements targeting all major muscle groups in one session.',
  'core-stability': 'Anti-rotation, bracing, and stabilization work for a stronger core.',
  'cardio-endurance': 'Sustained effort and interval training to build stamina and speed.',
  'mobility-recovery': 'Stretch, breathe, reset. Active recovery to maintain performance.',
};

function buildTemplate(
  workoutType: WorkoutType,
  tier: ExperienceTier,
  equipment: EquipmentItemId[],
  focusTarget?: SessionFocusTarget | null,
  recentExercises: string[] = [],
): SessionTemplate {
  const rules = TIER_SESSION_RULES[tier];
  const blocks = generateBlocks(workoutType, tier, equipment, focusTarget, recentExercises);
  const avgMin = sessionMinutes(blocks);
  const resolvedFocus = focusTarget ?? buildFocusTarget(workoutType as SessionArchetype);
  const label = resolvedFocus.isBalanced
    ? WORKOUT_LABELS[workoutType]
    : `${WORKOUT_LABELS[workoutType]} - ${resolvedFocus.label}`;
  const description = resolvedFocus.isBalanced
    ? WORKOUT_DESCRIPTIONS[workoutType]
    : `${WORKOUT_DESCRIPTIONS[workoutType]} Focus bias: ${resolvedFocus.label}.`;

  return {
    id: `${workoutType}-${tier}-${resolvedFocus.focusId}`,
    workoutType,
    label,
    description,
    estimatedMinutes: avgMin,
    blocks,
    equipment,
    tier,
    rpeRange: rules.rpeRange as [number, number],
    focusTarget: resolvedFocus,
  };
}

// ── Engine implementation ──

type LivePrescriptionSignals = {
  profile: Pick<UserProfile, 'age' | 'heightCm' | 'weightKg' | 'sex'> | null;
  stats: Pick<StatBlock, 'strength' | 'speed' | 'stamina'>;
  totalSessionsCompleted: number;
  streakDays: number;
  fatigueValue: number;
  adaptation: TrainingAdaptationProfile;
  feedbackState?: FeedbackState | null;
  restrictions: MovementRestriction[];
};

function defaultAdaptationProfile(): TrainingAdaptationProfile {
  return {
    recentTooEasyCount: 0,
    recentTooHardCount: 0,
    recentJustRightCount: 0,
    recentCompletionRatios: [],
    lastPrescribedWorkoutTypes: [],
    nextSessionTuning: {
      repMultiplier: 1.0,
      setReduction: 0,
      preferSaferAlternatives: false,
      intensityNote: '',
    },
  };
}

function fatigueValueToLabel(fatigueValue: number): 'Fresh' | 'Active' | 'Strained' | 'Overloaded' {
  if (fatigueValue <= 25) return 'Fresh';
  if (fatigueValue <= 50) return 'Active';
  if (fatigueValue <= 75) return 'Strained';
  return 'Overloaded';
}

export function computeLiveScoreFromSignals({
  profile,
  stats,
  totalSessionsCompleted,
  streakDays,
  fatigueValue,
  adaptation,
  feedbackState,
  restrictions,
}: LivePrescriptionSignals): PrescriptionScore {
  const safeAdaptation = adaptation ?? defaultAdaptationProfile();
  const fatigueModifierVal = fatigueToModifier(fatigueValue);
  const currentStatComposite = Math.round(ratingPercent((stats.strength + stats.stamina + stats.speed) / 3));
  const ratios = safeAdaptation.recentCompletionRatios;
  const fallbackSessionCount = Math.max(totalSessionsCompleted, feedbackState?.totalSessions ?? 0);
  const recentCompletionScore = ratios.length > 0
    ? Math.min(100, Math.round((ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length) * 100))
    : fallbackSessionCount > 0
      ? Math.min(100, 40 + fallbackSessionCount * 8)
      : 40;

  const sessionBonus = Math.min(60, totalSessionsCompleted * 4);
  const streakBonus = Math.min(20, streakDays * 2);
  const trainingHistoryScore = Math.min(100, 20 + sessionBonus + streakBonus);
  const anthroModifier = profile
    ? computeAnthroModifier(profile.age, profile.heightCm, profile.weightKg, profile.sex)
    : 55;

  let total = computeLivePrescriptionScore(
    currentStatComposite,
    recentCompletionScore,
    fatigueModifierVal,
    trainingHistoryScore,
    anthroModifier,
  );

  const tuning = safeAdaptation.nextSessionTuning;
  if (tuning.repMultiplier > 1.05) total = Math.min(100, total + 6);
  else if (tuning.repMultiplier < 0.95) total = Math.max(0, total - 6);

  if (fatigueValue > 75) total = Math.min(total, 45);
  else if (fatigueValue > 50) total = Math.min(total, 70);

  const restrictionPenalty = restrictions.length > 0 ? Math.min(restrictions.length * 5, 15) : 0;
  const adjustedTotal = Math.max(0, total - restrictionPenalty);

  return {
    calibrationComposite: currentStatComposite,
    trainingHistoryScore,
    anthroModifier,
    fatigueModifier: fatigueModifierVal,
    recentCompletionScore,
    total: adjustedTotal,
    tier: scoreToTier(adjustedTotal),
  };
}

type PrescriptionCompositionInput = {
  score: PrescriptionScore;
  goal: FitnessGoal;
  equipment: EquipmentInventory;
  restrictions: MovementRestriction[];
  adaptation: TrainingAdaptationProfile;
  focusTarget?: SessionFocusTarget | null;
  fatigueValue?: number;
};

export function buildWorkoutPrescriptionFromState({
  score,
  goal,
  equipment,
  restrictions,
  adaptation,
  focusTarget = null,
  fatigueValue = 10,
}: PrescriptionCompositionInput): WorkoutPrescription {
  const recentExercises = readRecentExercises();
  const safeAdaptation = adaptation ?? defaultAdaptationProfile();
  const primaryType = focusTarget?.archetype ?? GOAL_TO_PRIMARY_TYPE[goal];
  const altTypes = [
    ...GOAL_ALTERNATIVES[goal],
    ...(focusTarget ? [focusTarget.archetype] : []),
  ].filter((type, index, arr) => arr.indexOf(type) === index);
  const equipItems = normalizeMissionLoadoutItemIds(
    equipment.ownedEquipmentItemIds,
    equipment.preferredMissionLoadoutItemIds,
  );
  const tuning = safeAdaptation.nextSessionTuning;

  const restrictedAreas = restrictions.map((restriction) => restriction.area);
  const filteredAlts = altTypes.filter((type) => {
    if (restrictedAreas.includes('upper-body') && type === 'upper-body') return false;
    if (restrictedAreas.includes('lower-body') && type === 'lower-body') return false;
    if (restrictedAreas.includes('core-back') && type === 'core-stability') return false;
    return true;
  }).filter((type) => type !== primaryType);

  // Keep an explicit mission or focus in its requested category. Adapt its volume in place.
  const resolvedPrimaryType = !focusTarget && tuning.preferSaferAlternatives && filteredAlts.length > 0
    ? filteredAlts[filteredAlts.length - 1]
    : primaryType;
  const resolvedFocusTarget = focusTarget
    ? buildFocusTarget(resolvedPrimaryType as SessionArchetype, focusTarget.focusId)
    : buildFocusTarget(resolvedPrimaryType as SessionArchetype);

  function buildTunedTemplate(type: WorkoutType, target?: SessionFocusTarget | null) {
    const template = buildTemplate(type, score.tier, equipItems, target, recentExercises);
    const tunedBlocks = filterTraining(template.blocks,restrictions).blocks.map((blockEntry) => {
      if (blockEntry.phase !== 'main') return blockEntry;
      const ramp = score.tier==='foundation' ? .6 : score.tier==='starter' ? .8 : 1;
      const tunedReps = typeof blockEntry.reps === 'number'
        ? Math.max(1, Math.round(blockEntry.reps * tuning.repMultiplier * ramp))
        : /^\d+s$/.test(blockEntry.reps) ? Math.max(5,Math.round(parseInt(blockEntry.reps)*tuning.repMultiplier*ramp))+'s' : blockEntry.reps;
      const tunedSets = Math.max(1, blockEntry.sets - Math.abs(tuning.setReduction));
      return { ...blockEntry, reps: tunedReps, sets: tunedSets };
    });
    return { ...template, blocks: tunedBlocks, estimatedMinutes:sessionMinutes(tunedBlocks) };
  }

  const primary = buildTunedTemplate(resolvedPrimaryType, resolvedFocusTarget);
  const alternatives = filteredAlts.slice(0, 2).map((type) => buildTunedTemplate(type));

  const tierLabel = score.tier.charAt(0).toUpperCase() + score.tier.slice(1);
  const adaptiveNote = tuning.intensityNote ? ` ${tuning.intensityNote}` : '';
  const totalFb = safeAdaptation.recentTooEasyCount + safeAdaptation.recentJustRightCount + safeAdaptation.recentTooHardCount;
  const feedbackSummary = totalFb > 0
    ? `Last ${totalFb} ratings: ${safeAdaptation.recentTooEasyCount} easy, ${safeAdaptation.recentJustRightCount} right, ${safeAdaptation.recentTooHardCount} hard.`
    : 'No difficulty history yet - calibrating.';
  const fatigueLabel = fatigueValueToLabel(fatigueValue);
  const lastTypes = safeAdaptation.lastPrescribedWorkoutTypes.slice(-3);
  const varietyNote = lastTypes.length === 3 && lastTypes.every((type) => type === resolvedPrimaryType)
    ? ` Variety recommended - you have trained ${resolvedPrimaryType.replace('-', ' ')} 3 times in a row.`
    : '';

  const focusNote = resolvedFocusTarget.isBalanced
    ? ' Focus bias: balanced.'
    : ` Focus bias: ${resolvedFocusTarget.label}. Primary and secondary blocks were reordered and exercise selection was biased around that target.`;

  const reasoning =
    `${tierLabel} tier assigned. Stats composite: ${score.calibrationComposite}. ` +
    `Fatigue: ${fatigueLabel} (modifier ${score.fatigueModifier}). ` +
    `Recent completion avg: ${score.recentCompletionScore}%. ` +
    feedbackSummary +
    focusNote +
    adaptiveNote +
    varietyNote;

  return {
    primary,
    alternatives,
    prescriptionScore: score.total,
    tier: score.tier,
    reasoning,
  };
}

export const mockPrescriptionEngine: PrescriptionEngine = {
  async computeInitialScore(profile, goal, trainingHistory, _equipment, calibrationStats, restrictions) {
    await delay(200);

    const trainingHistoryScore = computeTrainingHistoryScore(trainingHistory);
    const anthroModifier = computeAnthroModifier(profile.age, profile.heightCm, profile.weightKg, profile.sex);

    // Use goal to pick the primary workout type for composite weighting
    const primaryType = GOAL_TO_PRIMARY_TYPE[goal];
    const calibrationComposite = computeCalibrationComposite(calibrationStats, 50, primaryType);

    const total = computeInitialPrescriptionScore(calibrationComposite, trainingHistoryScore, anthroModifier);

    // Apply conservative adjustment for movement restrictions
    const restrictionPenalty = restrictions.length > 0 ? Math.min(restrictions.length * 5, 15) : 0;
    const adjustedTotal = Math.max(0, total - restrictionPenalty);

    const tier = scoreToTier(adjustedTotal);

    return {
      calibrationComposite,
      trainingHistoryScore,
      anthroModifier,
      fatigueModifier: 100, // fresh at onboarding
      recentCompletionScore: 0,
      total: adjustedTotal,
      tier,
    };
  },

  async computeLiveScore(_userId, _goal, _equipment, restrictions) {
    await delay(200);

    // Read real persisted state — no more hardcoded placeholder values
    const fat = readFatigue();
    const feedback = readFeedback();
    const prog = readProgression();
    const adaptation = readAdaptationProfile();
    const tuning = adaptation.nextSessionTuning;

    return computeLiveScoreFromSignals({
      profile: null,
      stats: prog.stats,
      totalSessionsCompleted: prog.totalSessionsCompleted,
      streakDays: prog.streakDays,
      fatigueValue: fat.value,
      adaptation,
      feedbackState: feedback,
      restrictions,
    });

    const fatigueModifierVal = fatigueToModifier(fat.value);

    // The prescription engine expects a percentage, even for 300-point ratings.
    const { strength, stamina, speed } = prog.stats;
    const currentStatComposite = Math.round(ratingPercent((strength + stamina + speed) / 3));

    // RecentCompletionScore: driven by stored completion ratios in adaptation profile
    const ratios = adaptation.recentCompletionRatios;
    const recentCompletionScore = ratios.length > 0
      ? Math.min(100, Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100))
      : feedback.totalSessions > 0
        ? Math.min(100, 40 + feedback.totalSessions * 8)
        : 40;

    // TrainingHistoryScore: session count + streak bonus
    const sessionBonus = Math.min(60, prog.totalSessionsCompleted * 4);
    const streakBonus = Math.min(20, prog.streakDays * 2);
    const trainingHistoryScore = Math.min(100, 20 + sessionBonus + streakBonus);
    const anthroModifier = 55; // no live anthropometric source

    let total = computeLivePrescriptionScore(
      currentStatComposite, recentCompletionScore, fatigueModifierVal,
      trainingHistoryScore, anthroModifier,
    );

    // Apply adaptation tuning (conservative: uses computed hints, not raw feedback counts)
    if (tuning.repMultiplier > 1.05) total = Math.min(100, total + 6);
    else if (tuning.repMultiplier < 0.95) total = Math.max(0, total - 6);

    // Additional fatigue penalty: overloaded state caps score
    if (fat.value > 75) total = Math.min(total, 45); // overloaded caps at foundation/starter
    else if (fat.value > 50) total = Math.min(total, 70); // strained caps at builder

    const restrictionPenalty = restrictions.length > 0 ? Math.min(restrictions.length * 5, 15) : 0;
    const adjustedTotal = Math.max(0, total - restrictionPenalty);

    return {
      calibrationComposite: currentStatComposite,
      trainingHistoryScore,
      anthroModifier,
      fatigueModifier: fatigueModifierVal,
      recentCompletionScore,
      total: adjustedTotal,
      tier: scoreToTier(adjustedTotal),
    };
  },

  async prescribeSession(score, goal, equipment, restrictions, focusTarget = null) {
    await delay(200);

    const adaptation = readAdaptationProfile();
    const currentFatigue = readFatigue();

    return buildWorkoutPrescriptionFromState({
      score,
      goal,
      equipment,
      restrictions,
      adaptation,
      focusTarget,
      fatigueValue: currentFatigue.value,
    });
    /*
    


    // Build an explainable reasoning string with real numbers
    const totalFb = adaptation.recentTooEasyCount + adaptation.recentJustRightCount + adaptation.recentTooHardCount;
    const feedbackSummary = totalFb > 0
      ? `Last ${totalFb} ratings: ${adaptation.recentTooEasyCount} easy, ${adaptation.recentJustRightCount} right, ${adaptation.recentTooHardCount} hard.`
      : 'No difficulty history yet — calibrating.';

    const fatigue = readFatigue();
    const fatigueLabel = fatigue.value <= 25 ? 'Fresh' : fatigue.value <= 50 ? 'Active' : fatigue.value <= 75 ? 'Strained' : 'Overloaded';

    // Variety nudge: if last 3 prescribed types are the same, add note
    const lastTypes = adaptation.lastPrescribedWorkoutTypes.slice(-3);
    const varietyNote = lastTypes.length === 3 && lastTypes.every(t => t === resolvedPrimaryType)
      ? ` Variety recommended — you have trained ${resolvedPrimaryType.replace('-', ' ')} 3 times in a row.`
      : '';

    const focusNote = resolvedFocusTarget.isBalanced
      ? ' Focus bias: balanced.'
      : ` Focus bias: ${resolvedFocusTarget.label}. Primary and secondary blocks were reordered and exercise selection was biased around that target.`;

    const reasoning =
      `${tierLabel} tier assigned. Stats composite: ${score.calibrationComposite}. ` +
      `Fatigue: ${fatigueLabel} (modifier ${score.fatigueModifier}). ` +
      `Recent completion avg: ${score.recentCompletionScore}%. ` +
      feedbackSummary +
      focusNote +
      adaptiveNote +
      varietyNote;

    return {
      primary,
      alternatives,
      prescriptionScore: score.total,
      tier: score.tier,
      reasoning,
    };
    */
  },
};
