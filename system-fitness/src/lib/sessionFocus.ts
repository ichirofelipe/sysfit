import type { FitnessGoal, Rank, SessionArchetype, SessionFocusTarget } from '../domain/types';

export interface SubFocusOption {
  id: string;
  label: string;
  detail: string;
  systemPick?: boolean;
}

export interface ArchetypeConfig {
  id: SessionArchetype;
  label: string;
  subtitle: string;
  accentColor: string;
  subFocusOptions: SubFocusOption[];
}

export const SESSION_ARCHETYPES: ArchetypeConfig[] = [
  {
    id: 'upper-body',
    label: 'Upper body',
    subtitle: 'Chest - Back - Shoulders - Arms',
    accentColor: '#00b8ff',
    subFocusOptions: [
      { id: 'chest-triceps', label: 'Chest & triceps', detail: 'Push emphasis - DB press, dips, extensions' },
      { id: 'back-biceps', label: 'Back & biceps', detail: 'Pull emphasis - Rows, pulldowns, curls' },
      { id: 'shoulders', label: 'Shoulders', detail: 'Overhead press, lateral raises, rear delts' },
      { id: 'arms', label: 'Arms only', detail: 'Biceps + triceps isolation focus' },
      { id: 'full-upper', label: 'Full upper - balanced', detail: 'Even distribution across all upper groups', systemPick: true },
    ],
  },
  {
    id: 'lower-body',
    label: 'Lower body',
    subtitle: 'Quads - Hamstrings - Glutes - Calves',
    accentColor: '#00b8ff',
    subFocusOptions: [
      { id: 'quads', label: 'Quads & glutes', detail: 'Squat pattern - Squats, step-ups, lunges' },
      { id: 'hamstrings-glutes', label: 'Hamstrings & glutes', detail: 'Hip hinge - RDLs, bridges, deadlifts' },
      { id: 'glutes', label: 'Glute focus', detail: 'Hip thrusts, bridges, kickbacks' },
      { id: 'calves', label: 'Calves & ankles', detail: 'Calf raises, ankle stability, pogo prep' },
      { id: 'full-lower', label: 'Full lower - balanced', detail: 'Even distribution across all lower groups', systemPick: true },
    ],
  },
  {
    id: 'full-body',
    label: 'Full body',
    subtitle: 'Compound movements - All groups',
    accentColor: '#00b8ff',
    subFocusOptions: [
      { id: 'strength-bias', label: 'Strength bias', detail: 'Heavier compounds and lower rep ranges' },
      { id: 'endurance-bias', label: 'Cardio bias', detail: 'Higher reps, density, short recoveries' },
      { id: 'power-bias', label: 'Athletic bias', detail: 'Explosive movements, power + speed' },
      { id: 'full-balanced', label: 'Balanced - system pick', detail: 'Optimal split across all components', systemPick: true },
    ],
  },
  {
    id: 'core-stability',
    label: 'Core stability',
    subtitle: 'Anti-rotation - Bracing - Balance',
    accentColor: '#ffc040',
    subFocusOptions: [
      { id: 'anti-rotation', label: 'Anti-rotation', detail: 'Pallof press, carries, rotational control' },
      { id: 'bracing', label: 'Bracing & compression', detail: 'Planks, hollow holds, deep trunk tension' },
      { id: 'balance', label: 'Lower core / balance', detail: 'Dead bugs, single-leg patterns, stability' },
      { id: 'core-balanced', label: 'Full core - balanced', detail: 'Even coverage across the core chain', systemPick: true },
    ],
  },
  {
    id: 'cardio-endurance',
    label: 'Cardio / endurance',
    subtitle: 'HIIT - Steady state - Intervals',
    accentColor: '#00ff88',
    subFocusOptions: [
      { id: 'steady-state', label: 'Steady state', detail: 'Sustained pace and aerobic base building' },
      { id: 'hiit', label: 'High intensity intervals', detail: 'Short bursts, max effort, full recovery' },
      { id: 'emom', label: 'EMOM format', detail: 'Every minute on the minute pacing' },
      { id: 'fartlek', label: 'Balanced - system pick', detail: 'Variable intensity, system-guided pacing', systemPick: true },
    ],
  },
  {
    id: 'mobility-recovery',
    label: 'Mobility / recovery',
    subtitle: 'Stretch - Breathe - Reset',
    accentColor: '#7ec8e8',
    subFocusOptions: [
      { id: 'full-body-stretch', label: 'Full body stretch', detail: 'Head-to-toe mobility flow' },
      { id: 'lower-mobility', label: 'Lower body focus', detail: 'Hips, hamstrings, ankles' },
      { id: 'upper-mobility', label: 'Upper body & thoracic', detail: 'Shoulders, spine, chest opener' },
      { id: 'breathe-reset', label: 'Breathe & reset', detail: 'Breathing drills and nervous-system reset', systemPick: true },
    ],
  },
];

export const SESSION_ARCHETYPE_MAP: Record<SessionArchetype, ArchetypeConfig> = SESSION_ARCHETYPES.reduce(
  (acc, archetype) => {
    acc[archetype.id] = archetype;
    return acc;
  },
  {} as Record<SessionArchetype, ArchetypeConfig>,
);

const RANK_ORDER: Record<Rank, number> = {
  E: 0,
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  S: 5,
  SS: 6,
  SSS: 7,
  Monarch: 8,
};

export function isFocusUnlocked(rank: Rank): boolean {
  return RANK_ORDER[rank] >= RANK_ORDER.C;
}

export function remembersPreviousFocus(rank: Rank): boolean {
  return RANK_ORDER[rank] >= RANK_ORDER.B;
}

export function getArchetypeConfig(archetype: SessionArchetype): ArchetypeConfig {
  return SESSION_ARCHETYPE_MAP[archetype];
}

export function getBalancedFocusOption(archetype: SessionArchetype): SubFocusOption {
  return getArchetypeConfig(archetype).subFocusOptions.find(option => option.systemPick)
    ?? getArchetypeConfig(archetype).subFocusOptions[getArchetypeConfig(archetype).subFocusOptions.length - 1];
}

export function getFocusOption(archetype: SessionArchetype, focusId: string): SubFocusOption | undefined {
  return getArchetypeConfig(archetype).subFocusOptions.find(option => option.id === focusId);
}

export function buildFocusTarget(
  archetype: SessionArchetype,
  focusId?: string | null,
): SessionFocusTarget {
  const option = (focusId ? getFocusOption(archetype, focusId) : undefined) ?? getBalancedFocusOption(archetype);
  return {
    archetype,
    focusId: option.id,
    label: option.label,
    isBalanced: Boolean(option.systemPick),
  };
}

export function deriveGoalFromArchetype(archetype: SessionArchetype): FitnessGoal {
  if (archetype === 'cardio-endurance') return 'endurance';
  if (archetype === 'mobility-recovery') return 'general';
  if (archetype === 'full-body') return 'general';
  return 'strength';
}

export function resolveInitialFocusTarget(
  archetype: SessionArchetype,
  rank: Rank,
  rememberedFocus?: SessionFocusTarget | null,
): SessionFocusTarget {
  if (!isFocusUnlocked(rank)) {
    return buildFocusTarget(archetype);
  }
  if (remembersPreviousFocus(rank) && rememberedFocus?.archetype === archetype) {
    return rememberedFocus;
  }
  return buildFocusTarget(archetype);
}
