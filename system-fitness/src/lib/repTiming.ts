// ──────────────────────────────────────────────
// Rep Timing Guide
// Derives pacing hints for session blocks based on workout type, tier, and exercise.
//
// Rules:
//   - Rep-based strength / full-body / core   → rep-cadence (2-3 sec per phase)
//   - Timed holds (plank, wall sit, dead bug)  → breath-cadence (inhale / exhale counts)
//   - Cardio blocks                            → effort-rhythm (perceived exertion copy)
//
// showByDefault is true only for Foundation and Starter tiers.
// Veterans (Builder+) can enable it; it NEVER affects scoring or completion.
// ──────────────────────────────────────────────

import type { WorkoutType, ExperienceTier } from '../domain/types';

export type RepTimingMode = 'rep-cadence' | 'breath-cadence' | 'effort-rhythm';

export interface RepTimingGuide {
  /** Controls which copy pattern is shown */
  mode: RepTimingMode;
  /** Short label shown in the block header */
  label: string;
  /** Human-readable pacing pattern */
  pattern: string;
  /** Approximate seconds per full rep cycle (rep-cadence only) */
  secondsPerRep?: number;
  /** If true, shown by default for this tier without the player enabling it */
  showByDefault: boolean;
}

// ── Internal exercise classifier ─────────────

type BlockCategory = 'rep-based' | 'timed-hold' | 'cardio-interval';

function classifyBlock(exerciseName: string, workoutType: WorkoutType): BlockCategory {
  const name = exerciseName.toLowerCase();

  // Cardio workout type overrides everything
  if (workoutType === 'cardio-endurance') return 'cardio-interval';

  // Explicitly cardio-style exercises regardless of workout type
  if (
    name.includes('run') ||
    name.includes('sprint') ||
    name.includes('interval') ||
    name.includes('walk') ||
    name.includes('jog') ||
    name.includes('bike') ||
    name.includes('treadmill') ||
    name.includes('brisk') ||
    name.includes('march') ||
    name.includes('jump rope') ||
    name.includes('high knees') ||
    name.includes('jumping jack') ||
    name.includes('mountain climber') ||
    name.includes('emom push pace') ||
    name.includes('step jack') ||
    name.includes('box jump') ||
    name.includes('plyo') ||
    name.includes('burpee')
  ) return 'cardio-interval';

  // Timed holds — plank, wall sit, static holds, isometrics
  if (
    name.includes('plank') ||
    name.includes('wall sit') ||
    name.includes('hold') ||
    name.includes('isometric') ||
    name.includes('dead bug') ||
    name.includes('bird dog') ||
    name.includes('hollow body') ||
    name.includes('l-sit') ||
    name.includes('superman hold') ||
    name.includes('hang')
  ) return 'timed-hold';

  return 'rep-based';
}

// ── Cadence tables ────────────────────────────

const REP_CADENCE: Record<ExperienceTier, RepTimingGuide> = {
  foundation: {
    mode: 'rep-cadence',
    label: 'Guided pace',
    pattern: '2 sec down · pause · 2 sec up',
    secondsPerRep: 5,
    showByDefault: true,
  },
  starter: {
    mode: 'rep-cadence',
    label: 'Guided pace',
    pattern: '3 sec down · 1 sec up',
    secondsPerRep: 4,
    showByDefault: true,
  },
  builder: {
    mode: 'rep-cadence',
    label: 'Tempo',
    pattern: 'Controlled descent · explosive concentric',
    secondsPerRep: 3,
    showByDefault: false,
  },
  challenger: {
    mode: 'rep-cadence',
    label: 'Tempo',
    pattern: 'Stretch–contract–control',
    secondsPerRep: 3,
    showByDefault: false,
  },
  performance: {
    mode: 'rep-cadence',
    label: 'Tempo',
    pattern: 'Max intent on concentric',
    secondsPerRep: 2,
    showByDefault: false,
  },
};

const BREATH_CADENCE: RepTimingGuide = {
  mode: 'breath-cadence',
  label: 'Breath guide',
  pattern: 'Inhale 4 counts · hold · exhale 4 counts',
  showByDefault: true, // always shown for timed holds regardless of tier
};

const EFFORT_RHYTHM: Record<ExperienceTier, RepTimingGuide> = {
  foundation: {
    mode: 'effort-rhythm',
    label: 'Effort guide',
    pattern: 'Conversational pace — you can speak short phrases',
    showByDefault: true,
  },
  starter: {
    mode: 'effort-rhythm',
    label: 'Effort guide',
    pattern: 'Moderate effort — 6/10 intensity',
    showByDefault: true,
  },
  builder: {
    mode: 'effort-rhythm',
    label: 'Effort guide',
    pattern: 'Push effort — 7/10 intensity',
    showByDefault: false,
  },
  challenger: {
    mode: 'effort-rhythm',
    label: 'Effort guide',
    pattern: 'Hard effort — 8/10 intensity',
    showByDefault: false,
  },
  performance: {
    mode: 'effort-rhythm',
    label: 'Effort guide',
    pattern: 'Maximum sustainable — 9/10 intensity',
    showByDefault: false,
  },
};

// ── Public API ────────────────────────────────

/**
 * Derive the pacing guide for a session block.
 *
 * @param workoutType - Session-level workout type (e.g. 'cardio-endurance')
 * @param tier        - Player's current experience tier
 * @param exerciseName - The exercise name in this block
 * @returns RepTimingGuide — includes showByDefault flag so UI can decide visibility
 */
export function deriveRepTiming(
  workoutType: WorkoutType,
  tier: ExperienceTier,
  exerciseName: string,
): RepTimingGuide {
  const category = classifyBlock(exerciseName, workoutType);
  if (category === 'timed-hold') return BREATH_CADENCE;
  if (category === 'cardio-interval') return EFFORT_RHYTHM[tier];
  return REP_CADENCE[tier];
}

/**
 * Whether rep timing should be shown for a block without the player having to enable it.
 * Foundation and Starter tiers see it by default.
 * Timed holds always show breath cadence regardless of tier.
 */
export function shouldShowRepTimingByDefault(
  tier: ExperienceTier,
  exerciseName: string,
  workoutType: WorkoutType,
): boolean {
  const guide = deriveRepTiming(workoutType, tier, exerciseName);
  return guide.showByDefault;
}
