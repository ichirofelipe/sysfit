// ──────────────────────────────────────────────
// System Fitness — Configurable Formulas
// These are placeholder values for tuning.
// Do not hardcode these into components.
// ──────────────────────────────────────────────

/** XP required to reach the next level. TODO: tune curve. */
export const xpForLevel = (level: number): number => {
  return Math.floor(100 * Math.pow(1.15, level - 1));
};

/** Base XP awarded per mission completion. TODO: tune per rank. */
export const BASE_MISSION_XP = 50;

/** XP multiplier when fatigue state is 'fresh'. */
export const XP_MULTIPLIER_FRESH = 1.25;

/** XP multiplier when fatigue state is 'active'. */
export const XP_MULTIPLIER_ACTIVE = 1.0;

/** XP multiplier when fatigue state is 'strained'. */
export const XP_MULTIPLIER_STRAINED = 0.75;

/** XP multiplier when fatigue state is 'overloaded'. */
export const XP_MULTIPLIER_OVERLOADED = 0.5;

/** Daily fatigue decay rate (percentage of value lost per day). TODO: modify by hidden Recovery stat. */
export const FATIGUE_DAILY_DECAY = 0.15;

/** Return Protocol threshold — days of inactivity before triggering. */
export const RETURN_PROTOCOL_DAYS = 4;

/**
 * Discipline derived stat formula.
 * TODO: Must be transparent enough that players can influence it intentionally.
 * Inputs: streakDays, missionCompletionRate (0–1), restDayCompliance (0–1).
 */
export const calculateDiscipline = (
  streakDays: number,
  missionCompletionRate: number,
  restDayCompliance: number,
): number => {
  const streakComponent = Math.min(streakDays / 30, 1) * 40;
  const completionComponent = missionCompletionRate * 40;
  const restComponent = restDayCompliance * 20;
  return Math.round(streakComponent + completionComponent + restComponent);
};

/**
 * Map raw calibration result to initial stat value (0–100 scale).
 * TODO: tune per test type and experience level.
 */
export const rawToStatValue = (testId: string, rawValue: number): number => {
  const caps: Record<string, number> = {
    strength: 40,  // manual max push-up count that maps to full baseline stat
    squat: 40,     // manual max squat count that maps to full baseline stat
    stamina: 720,  // 12-minute distance in meters
    core: 180,     // plank seconds
  };
  const cap = caps[testId] ?? 100;
  return Math.round(Math.min(rawValue / cap, 1) * 100);
};

// ──────────────────────────────────────────────
// V3 Session-Based Training Prescription Formulas
// ──────────────────────────────────────────────

import type {
  StatBlock,
  WorkoutType,
  ExperienceTier,
  TrainingRecency,
  WeeklyFrequency,
  SessionLength,
  TrainingHistoryInput,
} from '../domain/types';
import { countDistinctLocations } from '../services/locationService';

// ── Training History Score ──

const RECENCY_SCORES: Record<TrainingRecency, number> = {
  'this-week': 100,
  '1-2-weeks': 85,
  '3-4-weeks': 65,
  '1-3-months': 45,
  '3-6-months': 25,
  '6-plus-months': 10,
  'never': 0,
};

const FREQUENCY_SCORES: Record<WeeklyFrequency, number> = {
  '0': 0,
  '1-2': 30,
  '3-4': 60,
  '5-6': 85,
  '7+': 100,
};

const SESSION_LENGTH_SCORES: Record<SessionLength, number> = {
  'under-15': 15,
  '15-30': 35,
  '30-45': 60,
  '45-60': 80,
  '60-plus': 100,
};

/**
 * Compute a 0–100 training history score from recency, frequency, and session length.
 */
export const computeTrainingHistoryScore = (input: TrainingHistoryInput): number => {
  const recency = RECENCY_SCORES[input.lastTrainedRecency] ?? 0;
  const frequency = FREQUENCY_SCORES[input.weeklyFrequency] ?? 0;
  const sessionLen = SESSION_LENGTH_SCORES[input.averageSessionLength] ?? 0;
  return Math.round(recency * 0.40 + frequency * 0.35 + sessionLen * 0.25);
};

export function computeSkillXpMultiplier(
  stat: 'strength' | 'speed' | 'stamina' | 'discipline',
  equippedSkillIds: string[],
  streakDays: number,
): number {
  let bonus = 0;

  const statBonuses: Record<string, { stat: 'strength' | 'speed' | 'stamina' | 'discipline'; bonus: number }> = {
    'iron-body': { stat: 'strength', bonus: 0.12 },
    'steel-body': { stat: 'strength', bonus: 0.18 },
    'titan-body': { stat: 'strength', bonus: 0.25 },
    'endurance-core': { stat: 'stamina', bonus: 0.12 },
    'second-wind': { stat: 'stamina', bonus: 0.18 },
    'quick-step': { stat: 'speed', bonus: 0.12 },
    'velocity-boost': { stat: 'speed', bonus: 0.18 },
  };

  equippedSkillIds.forEach((skillId) => {
    const entry = statBonuses[skillId];
    if (entry && entry.stat === stat) {
      bonus += entry.bonus;
    }
  });

  if (equippedSkillIds.includes('unbroken-will') && streakDays >= 30) {
    bonus += 0.15;
  }
  if (equippedSkillIds.includes('system-devotion') && streakDays >= 60) {
    bonus += 0.20;
  }

  return 1 + bonus;
}

// ── Anthropometric Modifier ──

/**
 * Compute a small 0–100 anthropometric modifier from age, BMI, and leverage.
 * This is NOT a fitness score — it softly adjusts starting volume for safety.
 * - Age: younger = higher modifier (slower onset), older = more conservative start
 * - BMI: moderate = higher modifier, extremes = slightly more conservative
 * - Never reduces long-term rank potential
 */
export const computeAnthroModifier = (
  age: number,
  heightCm: number,
  weightKg: number,
  sex: 'male' | 'female' | 'other',
): number => {
  // Age component (0–40 range): peaks 18–30, gently drops
  const ageComponent =
    age < 18 ? 30 :
    age <= 30 ? 40 :
    age <= 45 ? Math.round(40 - (age - 30) * 0.8) :
    Math.round(28 - (age - 45) * 0.5);

  // BMI component (0–35 range): peaks 20–25
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  const bmiComponent =
    bmi < 18.5 ? 20 :
    bmi <= 25 ? 35 :
    bmi <= 30 ? Math.round(35 - (bmi - 25) * 2) :
    Math.round(25 - (bmi - 30) * 1.5);

  // Leverage component (0–25 range): slightly reduced for very tall users on bodyweight
  const leverageComponent =
    heightCm < 160 ? 20 :
    heightCm <= 180 ? 25 :
    Math.round(25 - (heightCm - 180) * 0.3);

  const baseModifier = ageComponent + Math.max(0, bmiComponent) + Math.max(0, leverageComponent);
  const sexMultiplier = sex === 'female' ? 0.88 : 1.0;

  return Math.max(0, Math.min(100, Math.round(baseModifier * sexMultiplier)));
};

// ── Calibration Composite ──

/** Weights for calibration composite by workout type. */
const CALIBRATION_WEIGHTS: Record<WorkoutType, { str: number; sta: number; rec: number; spd: number }> = {
  'upper-body':       { str: 0.45, sta: 0.20, rec: 0.20, spd: 0.15 },
  'lower-body':       { str: 0.35, sta: 0.25, rec: 0.20, spd: 0.20 },
  'full-body':        { str: 0.30, sta: 0.30, rec: 0.20, spd: 0.20 },
  'core-stability':   { str: 0.20, sta: 0.25, rec: 0.35, spd: 0.20 },
  'cardio-endurance':  { str: 0.15, sta: 0.45, rec: 0.20, spd: 0.20 },
  'mobility-recovery': { str: 0.20, sta: 0.25, rec: 0.35, spd: 0.20 },
};

/**
 * Compute calibration composite for a specific workout type.
 * @param stats The player's stat block
 * @param recovery Hidden recovery stat (0–100)
 * @param workoutType Target workout type
 */
export const computeCalibrationComposite = (
  stats: StatBlock,
  recovery: number,
  workoutType: WorkoutType,
): number => {
  const w = CALIBRATION_WEIGHTS[workoutType];
  return Math.round(
    stats.strength * w.str +
    stats.stamina * w.sta +
    recovery * w.rec +
    stats.speed * w.spd
  );
};

// ── Prescription Scores ──

/**
 * Initial Prescription Score (onboarding)
 * = 0.60 × CalibrationComposite + 0.25 × TrainingHistoryScore + 0.15 × AnthroModifier
 */
export const computeInitialPrescriptionScore = (
  calibrationComposite: number,
  trainingHistoryScore: number,
  anthroModifier: number,
): number => {
  return Math.round(
    0.60 * calibrationComposite +
    0.25 * trainingHistoryScore +
    0.15 * anthroModifier
  );
};

/**
 * Live Prescription Score (after onboarding)
 * = 0.45 × CurrentStatComposite + 0.20 × RecentCompletionScore +
 *   0.15 × FatigueModifier + 0.10 × TrainingHistoryScore + 0.10 × AnthroModifier
 */
export const computeLivePrescriptionScore = (
  currentStatComposite: number,
  recentCompletionScore: number,
  fatigueModifier: number,
  trainingHistoryScore: number,
  anthroModifier: number,
): number => {
  return Math.round(
    0.45 * currentStatComposite +
    0.20 * recentCompletionScore +
    0.15 * fatigueModifier +
    0.10 * trainingHistoryScore +
    0.10 * anthroModifier
  );
};

// ── Tier Mapping ──

/**
 * Map a prescription score (0–100) to an experience tier.
 */
export const scoreToTier = (score: number): ExperienceTier => {
  if (score < 40) return 'foundation';
  if (score < 55) return 'starter';
  if (score < 70) return 'builder';
  if (score < 85) return 'challenger';
  return 'performance';
};

/** Tier display labels for UI. */
export const TIER_LABELS: Record<ExperienceTier, string> = {
  foundation: 'Foundation',
  starter: 'Starter',
  builder: 'Builder',
  challenger: 'Challenger',
  performance: 'Performance',
};

/** Tier accent colors for UI. */
export const TIER_COLORS: Record<ExperienceTier, string> = {
  foundation: '#00b8ff',
  starter: '#00ff88',
  builder: '#3a9aff',
  challenger: '#ffc040',
  performance: '#ff3a5c',
};

// ── Session Output Rules by Tier ──

export interface TierSessionRules {
  durationMinRange: [number, number];
  blocks: number;
  setsRange: [number, number];
  rpeRange: [number, number];
  intensity: string;
}

export const TIER_SESSION_RULES: Record<ExperienceTier, TierSessionRules> = {
  foundation:  { durationMinRange: [20, 25], blocks: 4, setsRange: [2, 2], rpeRange: [5, 6], intensity: 'Low impact' },
  starter:     { durationMinRange: [25, 35], blocks: 5, setsRange: [2, 3], rpeRange: [6, 6], intensity: 'Moderate' },
  builder:     { durationMinRange: [30, 40], blocks: 5, setsRange: [3, 3], rpeRange: [6, 7], intensity: 'Moderate-High' },
  challenger:  { durationMinRange: [35, 50], blocks: 6, setsRange: [3, 4], rpeRange: [7, 8], intensity: 'High' },
  performance: { durationMinRange: [45, 60], blocks: 6, setsRange: [4, 4], rpeRange: [8, 8], intensity: 'Peak' },
};

/**
 * Fatigue modifier: maps fatigue value (0–100) to a score modifier.
 * Fresh = high modifier (100), overloaded = low (20).
 */
export const fatigueToModifier = (fatigueValue: number): number => {
  if (fatigueValue <= 25) return 100; // fresh
  if (fatigueValue <= 50) return 75;  // active
  if (fatigueValue <= 75) return 50;  // strained
  return 20; // overloaded
};

// ── V5 Formulas ──

import type { Rank, EquipmentItemId, SessionBlock, RankExamTemplate, SocialUnlockState, IdentitySkillProgress } from '../domain/types';
import { getEquipmentRequirementLabel, RANK_EQUIPMENT_REQUIREMENTS } from './equipmentCatalog';

const RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch'];
export const MANUAL_EXAM_RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

function rankIndex(r: Rank): number {
  return RANK_ORDER.indexOf(r);
}

export function getNextManualExamTarget(current: Rank): Rank | null {
  const currentIndex = MANUAL_EXAM_RANK_ORDER.indexOf(current);
  if (currentIndex === -1 || currentIndex >= MANUAL_EXAM_RANK_ORDER.length - 1) {
    return null;
  }
  return MANUAL_EXAM_RANK_ORDER[currentIndex + 1];
}

export function isManualExamTarget(rank: Rank): boolean {
  return MANUAL_EXAM_RANK_ORDER.includes(rank) && rank !== 'E';
}

/**
 * Compute rank-gated social unlock state from the player's current rank.
 * Maps exactly to GDD v5 section 12 — Social & Clan System.
 */
export const computeSocialUnlocks = (rank: Rank): SocialUnlockState => {
  const ri = rankIndex(rank);
  const canJoinClan = ri >= 1;          // Rank D+
  const canCreateClan = ri >= 4;        // Rank A+ (premium required, modeled separately)
  const canAccessLeaderboard = ri >= 3; // Rank B+
  const clanWeeklyGoalsActive = ri >= 2; // Rank C+
  const canShareCard = ri >= 1;         // Rank D+
  const globalFeedVisible = ri >= 5;    // Rank S+
  const mentorBadgeEligible = ri >= 4;  // Rank A+
  const leaderboardScope: SocialUnlockState['leaderboardScope'] =
    ri < 1 ? 'none' :
    ri < 3 ? 'clan-only' :
    ri < 4 ? 'rank-bracket' :
    'global';

  const nextUnlockRankMap: Partial<Record<Rank, { rank: Rank; label: string }>> = {
    'E': { rank: 'D', label: 'Unlock clan access, async chat, rank-up share card' },
    'D': { rank: 'C', label: 'Unlock clan weekly goals, contribution missions' },
    'C': { rank: 'B', label: 'Unlock leaderboard, competitive rankings, clan wars' },
    'B': { rank: 'A', label: 'Unlock clan creation and mentor badge access' },
    'A': { rank: 'S', label: 'Unlock global feed presence and hall of fame entry' },
    'S': { rank: 'SS', label: 'Transcend the system. Glitch rank unlocked.' },
    'SS': { rank: 'SSS', label: 'Enter the mythic tier. Identity unknown.' },
    'SSS': { rank: 'Monarch', label: 'Hidden Monarch conditions require SSS tenure, Gold Trust, and no streak breaks.' },
  };
  const nextEntry = nextUnlockRankMap[rank];

  return {
    canJoinClan,
    canCreateClan,
    canAccessLeaderboard,
    canShareCard,
    leaderboardScope,
    clanWeeklyGoalsActive,
    globalFeedVisible,
    mentorBadgeEligible,
    requiredRankForNext: nextEntry?.rank ?? null,
    nextUnlockLabel: nextEntry?.label ?? null,
  };
};

/**
 * Compute identity skill discoverability progress from persisted session data.
 * Returns one entry per identity skill. Visibility is gated at 70% progress.
 */
export const computeIdentitySkillProgress = (opts: {
  totalSessions: number;
  sessionsByType: Partial<Record<WorkoutType, number>>;
  highSqsSessionCount: number;
  hasInteractedWithClan: boolean;
  streakDays: number;
  rank: Rank;
  sessionLocations?: Array<{ lat: number; lng: number }>;
  /** Consecutive sessions with ≥60% 'just-right' difficulty ratings (Endurance Monk) */
  justRightStreak?: number;
  /** Sessions completed during 22:00–04:59 local time (Phantom skill) */
  nightSessionCount?: number;
}): IdentitySkillProgress[] => {
  const { sessionsByType, highSqsSessionCount, hasInteractedWithClan, rank } = opts;
  const justRightStreak = opts.justRightStreak ?? 0;
  const nightSessionCount = opts.nightSessionCount ?? 0;
  const distinctLocationCount = countDistinctLocations(opts.sessionLocations ?? []);
  const ri = rankIndex(rank);

  const strengthSessions = (sessionsByType['upper-body'] ?? 0) + (sessionsByType['lower-body'] ?? 0) + (sessionsByType['full-body'] ?? 0);
  const cardioSessions = sessionsByType['cardio-endurance'] ?? 0;

  const skills: IdentitySkillProgress[] = [
    {
      skillId: 'stealth',
      skillName: 'Stealth',
      unlockConditionLabel: 'Reach Rank C without joining a clan',
      progressPercent: ri >= 2 && !hasInteractedWithClan ? 100 : ri >= 2 ? 0 : Math.round((ri / 2) * 80),
      isUnlocked: ri >= 2 && !hasInteractedWithClan,
      isVisible: true,
      effect: 'Hide stats and profile from public view — only rank and title visible.',
    },
    {
      skillId: 'analyst',
      skillName: 'Analyst',
      unlockConditionLabel: '60 sessions with SQS above 85',
      progressPercent: Math.min(100, Math.round((highSqsSessionCount / 60) * 100)),
      isUnlocked: highSqsSessionCount >= 60,
      isVisible: Math.min(100, Math.round((highSqsSessionCount / 60) * 100)) >= 70,
      effect: 'Unlock detailed historical stat graphs and session performance breakdowns.',
    },
    {
      skillId: 'iron-specialist',
      skillName: 'Iron Specialist',
      unlockConditionLabel: '50 consecutive strength sessions',
      progressPercent: Math.min(100, Math.round((strengthSessions / 50) * 100)),
      isUnlocked: strengthSessions >= 50 && cardioSessions === 0,
      isVisible: Math.min(100, Math.round((strengthSessions / 50) * 100)) >= 70,
      effect: 'Strength stat displayed prominently — profile sigil gains strength-path accent.',
    },
    {
      skillId: 'endurance-monk',
      skillName: 'Endurance Monk',
      unlockConditionLabel: '20 consecutive sessions rated "Just right" on difficulty feedback',
      progressPercent: Math.min(100, Math.round((justRightStreak / 20) * 100)),
      isUnlocked: justRightStreak >= 20,
      isVisible: Math.min(100, Math.round((justRightStreak / 20) * 100)) >= 70,
      effect: 'Subtle animation on discipline stat display in profile.',
    },
    {
      skillId: 'wanderer',
      skillName: 'Wanderer',
      unlockConditionLabel: 'Complete sessions in 5 different GPS locations',
      progressPercent: Math.min(100, Math.round((distinctLocationCount / 5) * 100)),
      isUnlocked: distinctLocationCount >= 5,
      isVisible: Math.min(100, Math.round((distinctLocationCount / 5) * 100)) >= 70,
      effect: 'Location history indicator on profile — small dot map of training locations.',
    },
    {
      skillId: 'phantom',
      skillName: 'Phantom',
      unlockConditionLabel: 'Complete 30 sessions during 10pm–5am local time',
      progressPercent: Math.min(100, Math.round((nightSessionCount / 30) * 100)),
      isUnlocked: nightSessionCount >= 30,
      isVisible: Math.min(100, Math.round((nightSessionCount / 30) * 100)) >= 70,
      effect: 'Appear offline — sessions tracked but not visible to clan feed in real time.',
    },
  ];

  return skills;
};

/**
 * Compute SQS v5 including pause abuse rules.
 * - Total pause time is added to rest compliance calculation
 * - SQS is capped at 60 if total pause time > 15 minutes
 */
export interface SQSComponents {
  blockScore: number;
  diffScore: number;
  formScore: number;
  restScore: number;
  /** True when SQS was capped due to pause abuse (>15 min total pause) */
  pauseCapped: boolean;
  /** Rest compliance ratio 0–1 */
  restComplianceRatio: number;
}

export const computeSQSv5Detailed = (opts: {
  blocksDone: number;
  totalBlocks: number;
  justRightRatings: number;
  totalRatings: number;
  totalPauseDurationSeconds: number;
  prescribedRestPerSetSeconds: number;
  setsCompleted: number;
}): { score: number; components: SQSComponents } => {
  const { blocksDone, totalBlocks, justRightRatings, totalRatings,
          totalPauseDurationSeconds, prescribedRestPerSetSeconds, setsCompleted } = opts;

  const blockScore = (blocksDone / Math.max(1, totalBlocks)) * 40;
  const diffScore = totalRatings > 0 ? (justRightRatings / totalRatings) * 25 : 15;
  // Form compliance: 20 points — no sensor currently, default moderate
  const formScore = 14;
  // Rest compliance: 15 points — pause time is added to rest time
  const totalRestTime = totalPauseDurationSeconds + setsCompleted * prescribedRestPerSetSeconds * 0.5;
  const prescribedRestTotal = setsCompleted * prescribedRestPerSetSeconds;
  const restComplianceRatio = prescribedRestTotal > 0 ? Math.min(totalRestTime / prescribedRestTotal, 1) : 1;
  const restScore = restComplianceRatio * 15;

  const pauseCapped = totalPauseDurationSeconds > 900;
  const rawSqs = Math.min(100, Math.round(blockScore + diffScore + formScore + restScore));
  const score = pauseCapped ? Math.min(60, rawSqs) : rawSqs;

  return {
    score,
    components: {
      blockScore: Math.round(blockScore),
      diffScore: Math.round(diffScore),
      formScore,
      restScore: Math.round(restScore),
      pauseCapped,
      restComplianceRatio,
    },
  };
};

export const computeSQSv5 = (opts: {
  blocksDone: number;
  totalBlocks: number;
  justRightRatings: number;
  totalRatings: number;
  totalPauseDurationSeconds: number;
  prescribedRestPerSetSeconds: number;
  setsCompleted: number;
}): number => computeSQSv5Detailed(opts).score;

/**
 * Determine whether a player is ready for the next rank exam.
 * Returns { isReady, blockers[] } based on basic progression signals.
 */
export const computeExamReadiness = (
  rank: Rank,
  level: number,
  stats: StatBlock,
  streakDays: number,
  recentSessionSqs: number[],
): { isReady: boolean; blockers: string[]; signals: string[] } => {
  if (rank === 'Monarch') {
    return {
      isReady: false,
      blockers: ['No higher rank exam is available. Monarch is the terminal visible rank state.'],
      signals: ['Monarch state active'],
    };
  }

  if (rank === 'SSS') {
    return {
      isReady: false,
      blockers: ['Monarch conditions cannot be triggered manually. Hold SSS for 6 consecutive months, maintain Gold Trust, and avoid streak breaks.'],
      signals: ['SSS rank achieved'],
    };
  }

  const blockers: string[] = [];
  const signals: string[] = [];

  // Minimum level per rank before exam unlocks
  const MIN_LEVEL: Record<Rank, number> = { E: 3, D: 5, C: 8, B: 10, A: 12, S: 15, SS: 20, SSS: 25, Monarch: 30 };
  const minLevel = MIN_LEVEL[rank] ?? 3;
  if (level < minLevel) {
    blockers.push(`Reach Level ${minLevel} before attempting the exam (currently Lv.${level})`);
  } else {
    signals.push(`Level ${level} qualifies`);
  }

  // Recent SQS average: require 55+ avg across last 3 sessions
  const lastThree = recentSessionSqs.slice(-3);
  const avgSqs = lastThree.length > 0
    ? Math.round(lastThree.reduce((a, b) => a + b, 0) / lastThree.length)
    : 0;
  if (lastThree.length < 3) {
    blockers.push(`Complete at least 3 sessions to unlock the exam (${lastThree.length}/3 done)`);
  } else if (avgSqs < 55) {
    blockers.push(`Recent session quality too low (avg SQS ${avgSqs}, need 55+)`);
  } else {
    signals.push(`Recent SQS avg: ${avgSqs} — qualifying`);
  }

  // Streak signal (soft, not a blocker)
  if (streakDays >= 3) signals.push(`${streakDays}-day streak active`);
  else if (streakDays > 0) signals.push(`${streakDays}-day streak (3+ recommended)`);

  // Stat signal
  const primaryStat = Math.max(stats.strength, stats.stamina, stats.speed);
  if (primaryStat >= 30) signals.push(`Peak stat: ${primaryStat}`);

  return { isReady: blockers.length === 0, blockers, signals };
};

/**
 * Generate a RankExamTemplate for a given target rank.
 * Equipment and trust requirements come directly from GDD v5 section 4.
 */
export const generateRankExamTemplate = (
  targetRank: Rank,
  equipment: EquipmentItemId[],
): RankExamTemplate => {
  const hasBands = equipment.includes('resistance-bands');
  const hasDumbbells = equipment.includes('dumbbells');
  const hasPullUpBar = equipment.includes('pull-up-bar');
  const hasBench = equipment.includes('bench');
  const hasBarbell = equipment.includes('barbell');
  const hasCableMachine = equipment.includes('cable-machine');
  const hasTreadmill = equipment.includes('treadmill');
  const hasStationaryBike = equipment.includes('stationary-bike');
  const requiredEquipment = RANK_EQUIPMENT_REQUIREMENTS[targetRank].items;
  const equipmentGateMessage = targetRank === 'S' || targetRank === 'SS' || targetRank === 'SSS' || targetRank === 'Monarch'
    ? 'This exam requires ownership of the full store equipment catalog.'
    : `This exam requires owned equipment: ${getEquipmentRequirementLabel(targetRank)}.`;

  const configs: Record<Rank, Omit<RankExamTemplate, 'id' | 'blocks'>> = {
    'E': {
      targetRank: 'E',
      requiredRank: 'E',
      requiredEquipment,
      requiredTrustBadge: 'none',
      difficultyScalar: 1.0,
      passConditions: { minBlockCompletionRate: 0.6, minSQS: 50 },
      equipmentGateMessage: '',
      trustGateMessage: null,
    },
    'D': {
      targetRank: 'D',
      requiredRank: 'E',
      requiredEquipment,
      requiredTrustBadge: 'none',
      difficultyScalar: 1.0,
      passConditions: { minBlockCompletionRate: 0.7, minSQS: 55 },
      equipmentGateMessage,
      trustGateMessage: null,
    },
    'C': {
      targetRank: 'C',
      requiredRank: 'D',
      requiredEquipment,
      requiredTrustBadge: 'none',
      difficultyScalar: 1.1,
      passConditions: { minBlockCompletionRate: 0.75, minSQS: 60 },
      equipmentGateMessage,
      trustGateMessage: null,
    },
    'B': {
      targetRank: 'B',
      requiredRank: 'C',
      requiredEquipment,
      requiredTrustBadge: 'bronze',
      difficultyScalar: 1.2,
      passConditions: { minBlockCompletionRate: 0.8, minSQS: 65 },
      equipmentGateMessage,
      trustGateMessage: 'Your data verification level is insufficient to advance. Enable additional tracking to unlock this exam.',
    },
    'A': {
      targetRank: 'A',
      requiredRank: 'B',
      requiredEquipment,
      requiredTrustBadge: 'silver',
      difficultyScalar: 1.3,
      passConditions: { minBlockCompletionRate: 0.85, minSQS: 70 },
      equipmentGateMessage,
      trustGateMessage: 'Your data verification level is insufficient to advance. Enable additional tracking to unlock this exam.',
    },
    'S': {
      targetRank: 'S',
      requiredRank: 'A',
      requiredEquipment,
      requiredTrustBadge: 'silver',
      difficultyScalar: 1.4,
      passConditions: { minBlockCompletionRate: 0.9, minSQS: 75 },
      equipmentGateMessage,
      trustGateMessage: 'Sovereign rank requires sustained verified data. Your data verification level is insufficient.',
    },
    'SS': {
      targetRank: 'SS',
      requiredRank: 'S',
      requiredEquipment,
      requiredTrustBadge: 'gold',
      difficultyScalar: 1.6,
      passConditions: { minBlockCompletionRate: 0.95, minSQS: 80 },
      equipmentGateMessage,
      trustGateMessage: 'Transcendent rank requires gold trust verification.',
    },
    'SSS': {
      targetRank: 'SSS',
      requiredRank: 'SS',
      requiredEquipment,
      requiredTrustBadge: 'gold',
      difficultyScalar: 1.8,
      passConditions: { minBlockCompletionRate: 0.95, minSQS: 85 },
      equipmentGateMessage,
      trustGateMessage: 'Mythic rank requires gold trust verification.',
    },
    'Monarch': {
      targetRank: 'Monarch',
      requiredRank: 'SSS',
      requiredEquipment,
      requiredTrustBadge: 'gold',
      difficultyScalar: 2.0,
      passConditions: { minBlockCompletionRate: 1.0, minSQS: 90 },
      equipmentGateMessage,
      trustGateMessage: 'Monarch rank requires gold trust verification.',
    },
  };

  const cfg = configs[targetRank] ?? configs['D'];

  // Generate exam blocks scaled by difficultyScalar
  const scalar = cfg.difficultyScalar;
  const blocks: SessionBlock[] = targetRank === 'D' ? [
    { exerciseName: hasBands ? 'Resistance band rows' : 'Inverted rows', sets: 2, reps: Math.round(10 * scalar), restSeconds: 60 },
    { exerciseName: 'Push-ups', sets: 2, reps: Math.round(12 * scalar), restSeconds: 60 },
    { exerciseName: hasDumbbells ? 'Goblet squats' : 'Bodyweight squats', sets: 2, reps: Math.round(15 * scalar), restSeconds: 45 },
    { exerciseName: 'Plank hold', sets: 2, reps: '30s', restSeconds: 30 },
  ] : targetRank === 'C' ? [
    { exerciseName: hasBench ? 'Bench push-ups' : 'Push-ups', sets: 3, reps: Math.round(10 * scalar), restSeconds: 60 },
    { exerciseName: hasPullUpBar ? 'Pull-ups (or negatives)' : 'Inverted rows', sets: 3, reps: Math.round(8 * scalar), restSeconds: 60 },
    { exerciseName: hasBench ? 'Bench step-ups' : 'Bodyweight squats', sets: 3, reps: Math.round(12 * scalar), restSeconds: 60 },
    { exerciseName: 'Mountain climbers', sets: 2, reps: '30s', restSeconds: 30 },
    { exerciseName: 'Plank', sets: 2, reps: '45s', restSeconds: 30 },
  ] : targetRank === 'B' ? [
    { exerciseName: hasBarbell ? 'Barbell rows' : 'Push-ups', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasBarbell ? 'Barbell front squats' : 'Reverse lunges', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasBarbell ? 'Barbell overhead press' : 'Pike push-ups', sets: 3, reps: Math.round(8 * scalar), restSeconds: 90 },
    { exerciseName: 'Pull-ups (or negatives)', sets: 3, reps: Math.round(6 * scalar), restSeconds: 90 },
    { exerciseName: 'Farmer carries', sets: 2, reps: '40s', restSeconds: 60 },
    { exerciseName: 'Plank', sets: 2, reps: '60s', restSeconds: 30 },
  ] : targetRank === 'A' ? [
    { exerciseName: hasCableMachine ? 'Cable chest press' : 'Push-ups', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasCableMachine ? 'Cable rows' : 'Superman holds', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasTreadmill ? 'Treadmill intervals' : hasStationaryBike ? 'Bike intervals' : 'High knees intervals', sets: 3, reps: '45s hard / 45s easy', restSeconds: 45 },
    { exerciseName: hasStationaryBike ? 'Stationary bike push pace' : 'Jumping jacks', sets: 3, reps: '60s', restSeconds: 45 },
    { exerciseName: 'Farmer carries', sets: 2, reps: '45s', restSeconds: 60 },
    { exerciseName: 'Plank', sets: 2, reps: '60s', restSeconds: 30 },
  ] : [
    { exerciseName: hasCableMachine ? 'Cable chest press' : 'Push-ups', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasBarbell ? 'Romanian deadlifts' : 'Single-leg deadlifts', sets: 3, reps: Math.round(10 * scalar), restSeconds: 90 },
    { exerciseName: hasBarbell ? 'Barbell overhead press' : hasCableMachine ? 'Cable shoulder press' : 'Pike push-ups', sets: 3, reps: Math.round(8 * scalar), restSeconds: 90 },
    { exerciseName: 'Pull-ups (or negatives)', sets: 3, reps: Math.round(6 * scalar), restSeconds: 90 },
    { exerciseName: hasTreadmill ? 'Treadmill intervals' : hasStationaryBike ? 'Bike intervals' : 'High knees intervals', sets: 2, reps: '60s hard / 45s easy', restSeconds: 45 },
    { exerciseName: 'Plank', sets: 2, reps: '60s', restSeconds: 30 },
  ];

  return { id: `exam-${targetRank.toLowerCase()}`, blocks, ...cfg };
};

// \u2500\u2500 Sleep & Streak Modifiers (v5 Fatigue Decay Formula) \u2500\u2500

/**
 * Sleep modifier for fatigue decay.
 * Per GDD v5: 7\u20139h \u2192 1.3, 5\u20136h \u2192 1.0, <5h \u2192 0.5, no data \u2192 1.0 (never penalise).
 */
export function computeSleepModifier(hoursSlept: number | null): number {
  if (hoursSlept === null) return 1.0;
  if (hoursSlept >= 7 && hoursSlept <= 9) return 1.3;
  if (hoursSlept >= 5) return 1.0;
  return 0.5;
}

/**
 * Streak modifier for fatigue decay.
 * Per GDD v5: 0\u20136 days \u2192 0.8, 7\u201329 \u2192 1.0, 30\u201359 \u2192 1.15, 60+ \u2192 1.3.
 */
export function computeStreakModifierFatigue(streakDays: number): number {
  if (streakDays >= 60) return 1.3;
  if (streakDays >= 30) return 1.15;
  if (streakDays >= 7) return 1.0;
  return 0.8;
}

/**
 * Full v5 fatigue decay per day.
 * FatigueDecay = BaseDecay(15) \xd7 RecoveryModifier(1.0 default) \xd7 SleepModifier \xd7 StreakModifier
 */
export function computeFatigueDecayPerDay(
  hoursSlept: number | null,
  streakDays: number,
  recoveryModifier = 1.0,
): number {
  const base = 15;
  return base * recoveryModifier * computeSleepModifier(hoursSlept) * computeStreakModifierFatigue(streakDays);
}

