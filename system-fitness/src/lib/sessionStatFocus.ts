import type { SessionFocusTarget, StatBlock, WorkoutType } from '../domain/types';

export type SessionStatKey = keyof StatBlock;

export interface SessionStatEmphasis {
  primary: SessionStatKey;
  secondary: SessionStatKey;
  discipline: boolean;
}

const DEFAULT_EMPHASIS: Record<WorkoutType, SessionStatEmphasis> = {
  'upper-body': { primary: 'strength', secondary: 'speed', discipline: false },
  'lower-body': { primary: 'strength', secondary: 'stamina', discipline: false },
  'full-body': { primary: 'strength', secondary: 'stamina', discipline: false },
  'core-stability': { primary: 'discipline', secondary: 'stamina', discipline: true },
  'cardio-endurance': { primary: 'stamina', secondary: 'speed', discipline: false },
  'mobility-recovery': { primary: 'discipline', secondary: 'stamina', discipline: true },
};

const FOCUS_EMPHASIS_OVERRIDES: Record<string, SessionStatEmphasis> = {
  'chest-triceps': { primary: 'strength', secondary: 'speed', discipline: false },
  'back-biceps': { primary: 'strength', secondary: 'discipline', discipline: false },
  'shoulders': { primary: 'speed', secondary: 'strength', discipline: false },
  'arms': { primary: 'speed', secondary: 'strength', discipline: false },
  'full-upper': { primary: 'strength', secondary: 'speed', discipline: false },
  quads: { primary: 'strength', secondary: 'stamina', discipline: false },
  'hamstrings-glutes': { primary: 'strength', secondary: 'discipline', discipline: false },
  glutes: { primary: 'strength', secondary: 'stamina', discipline: false },
  calves: { primary: 'speed', secondary: 'stamina', discipline: false },
  'full-lower': { primary: 'strength', secondary: 'stamina', discipline: false },
  'strength-bias': { primary: 'strength', secondary: 'stamina', discipline: false },
  'endurance-bias': { primary: 'stamina', secondary: 'speed', discipline: false },
  'power-bias': { primary: 'speed', secondary: 'strength', discipline: false },
  'full-balanced': { primary: 'strength', secondary: 'stamina', discipline: false },
  'anti-rotation': { primary: 'discipline', secondary: 'strength', discipline: true },
  bracing: { primary: 'discipline', secondary: 'stamina', discipline: true },
  balance: { primary: 'speed', secondary: 'discipline', discipline: true },
  'core-balanced': { primary: 'discipline', secondary: 'stamina', discipline: true },
  'steady-state': { primary: 'stamina', secondary: 'discipline', discipline: false },
  hiit: { primary: 'speed', secondary: 'stamina', discipline: false },
  emom: { primary: 'speed', secondary: 'discipline', discipline: true },
  fartlek: { primary: 'stamina', secondary: 'speed', discipline: false },
  'full-body-stretch': { primary: 'discipline', secondary: 'stamina', discipline: true },
  'lower-mobility': { primary: 'stamina', secondary: 'discipline', discipline: true },
  'upper-mobility': { primary: 'discipline', secondary: 'strength', discipline: true },
  'breathe-reset': { primary: 'discipline', secondary: 'stamina', discipline: true },
};

export const STAT_LABELS: Record<SessionStatKey, string> = {
  strength: 'Strength',
  speed: 'Speed',
  stamina: 'Stamina',
  discipline: 'Discipline',
};

export function deriveSessionStatEmphasis(
  workoutType: WorkoutType | string,
  focusTarget?: SessionFocusTarget | null,
): SessionStatEmphasis {
  const normalizedWorkout = workoutType as WorkoutType;
  const base = DEFAULT_EMPHASIS[normalizedWorkout] ?? DEFAULT_EMPHASIS['full-body'];

  if (!focusTarget || focusTarget.archetype !== normalizedWorkout) {
    return base;
  }

  return FOCUS_EMPHASIS_OVERRIDES[focusTarget.focusId] ?? base;
}

export function computeSessionStatDeltas(
  workoutType: WorkoutType | string,
  blocksDone: number,
  totalBlocks: number,
  focusTarget?: SessionFocusTarget | null,
): Record<SessionStatKey, number> {
  const emphasis = deriveSessionStatEmphasis(workoutType, focusTarget);
  const completionRatio = totalBlocks > 0 ? blocksDone / totalBlocks : 0;
  const primaryGain = Math.max(blocksDone > 0 ? 1 : 0, Math.ceil(blocksDone * 0.5));
  const secondaryGain = completionRatio >= 0.6 ? Math.max(1, Math.ceil(blocksDone * 0.2)) : 0;
  const disciplineGain = (emphasis.discipline || blocksDone >= totalBlocks)
    ? Math.ceil(blocksDone * 0.15)
    : 0;

  const result: Record<SessionStatKey, number> = {
    strength: 0,
    speed: 0,
    stamina: 0,
    discipline: 0,
  };

  result[emphasis.primary] = primaryGain;

  if (emphasis.secondary !== emphasis.primary) {
    result[emphasis.secondary] = secondaryGain;
  }

  result.discipline = Math.max(result.discipline, disciplineGain);
  return result;
}
