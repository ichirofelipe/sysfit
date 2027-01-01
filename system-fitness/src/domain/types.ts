// ──────────────────────────────────────────────
// System Fitness — Domain Types
// ──────────────────────────────────────────────

export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' | 'Monarch';

export type FatigueState = 'fresh' | 'active' | 'strained' | 'overloaded';

export type BodyProfile = 'light' | 'lean' | 'balanced' | 'heavy' | 'strong';

export type FitnessGoal = 'strength' | 'endurance' | 'weight-loss' | 'general';

export type CalibrationTestId = 'strength' | 'squat' | 'stamina';

export type MissionType = 'daily' | 'weekly';

export interface UserProfile {
  id: string;
  email?: string;
  shareGameStats?: boolean;
  name: string;
  age: number;
  sex: 'male' | 'female' | 'other';
  heightCm: number;
  weightKg: number;
  bio?: string;
  pronoun?: 'he/him' | 'she/her' | 'they/them';
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  hunterIcon?: import('../lib/hunterArt').IconChoice;
  preferredFocus?: FitnessGoal;
  trainingTier?: ExperienceTier;
  fitnessGoal: FitnessGoal;
  bodyProfile: BodyProfile;
  createdAt: string;
  onboardingComplete?: boolean;
  starter?: { rank: Rank; rating: number; gold: number };
  hasSeenSRankPreview?: boolean;
}

export interface CalibrationInput {
  testId: CalibrationTestId;
  rawValue: number;
  /** Older drafts lack the test variant and retain their original scoring. */
  staminaTest?: 'high-knees-3min' | 'high-knees-30s' | 'step-rpe' | 'distance-3min' | 'distance-6min';
  completedAt: string;
}

export interface StatBlock {
  strength: number;
  speed: number;
  stamina: number;
  discipline: number;
}

export interface AssessmentResult {
  stats: StatBlock;
  bodyProfile: BodyProfile;
  assignedRank: Rank;
  recoveryEstimate: number; // hidden stat, 0–100
}

export interface RankState {
  currentRank: Rank;
  level: number;
  xp: number;
  xpToNext: number;
  title: string;
}

export interface FatigueSnapshot {
  state: FatigueState;
  value: number; // 0–100
  recoverySpeed: 'slow' | 'normal' | 'fast';
  lastUpdated: string;
}

export interface MissionSummary {
  creditedToday?: boolean;
  id: string;
  title: string;
  type: MissionType;
  progress: number; // 0 to 1
  xpReward: number;
  coinReward: number;
}

export interface MissionDetail extends MissionSummary {
  practiceStage?: {move:'squat'|'push'|'plank';achieved:number};
  description: string;
  requirements: string[];
  rewardPreview: string;
  statTargets: Partial<StatBlock>;
  /** V3: workout type this mission maps to for session generation */
  workoutType?: WorkoutType;
}

export interface SessionState {
  missionId: string;
  missionTitle: string;
  startTime: string;
  reps: number;
  elapsedSeconds: number;
  isActive: boolean;
}

export interface SkillSlot {
  slotIndex: number;
  skillId: string | null;
  skillName: string | null;
  locked: boolean;
  levelRequired: number;
}

export interface HunterProfileCard {
  userId: string;
  name: string;
  rank: Rank;
  level: number;
  title: string;
  bodyProfile: BodyProfile;
  equippedSkills: SkillSlot[];
  stats: StatBlock;
  streakDays: number;
  trustBadge?: TrustBadgeTier;
}

// ── V3 Session-based types ──

export type WorkoutType = 'upper-body' | 'lower-body' | 'full-body' | 'core-stability' | 'cardio-endurance' | 'mobility-recovery';

export type EquipmentItemId =
  | 'bodyweight'
  | 'resistance-bands'
  | 'dumbbells'
  | 'pull-up-bar'
  | 'bench'
  | 'barbell'
  | 'cable-machine'
  | 'treadmill'
  | 'stationary-bike'
  | 'kettlebell'
  | 'squat-rack'
  | 'leg-press';

export type EquipmentItem = EquipmentItemId;

export type ExperienceTier = 'foundation' | 'starter' | 'builder' | 'challenger' | 'performance';

export type RestType = 'active-recovery' | 'passive-rest' | 'full-rest';

export type InjuryArea = 'upper-body' | 'lower-body' | 'core-back' | 'general-fatigue';

export type NotificationType =
  | 'system'
  | 'mission'
  | 'fatigue'
  | 'streak'
  | 'clan'
  | 'achievement'
  | 'skill'
  | 'rank'
  | 'badge';

export type LeaderboardPeriod = 'weekly' | 'all-time' | 'by-rank';

export type StoreCategory = 'equipment' | 'themes' | 'titles' | 'effects';

export type EquipmentRarity = 'starter' | 'common' | 'uncommon' | 'rare';

export type ClanMembership = 'open' | 'invite-only';

export interface MovementRestriction {
  area: InjuryArea;
  description: string;
  reportedAt: string;
}

export interface FatigueDetail extends FatigueSnapshot {
  drivers: { label: string; status: string; statusColor: 'green' | 'yellow' | 'orange' | 'red' }[];
  effects: string[];
  weeklyHistory: { day: string; level: number; color: string }[];
}

export interface ReturnProtocol {
  daysOffline: number;
  missionTitle: string;
  missionDescription: string;
  /** Reduced-intensity comeback session generated for this return. */
  comebackSession?: SessionTemplate;
}

export interface ClanSummary {
  emblem?:number;
  leaderId?:string;
  id: string;
  name: string;
  tag: string;
  memberCount: number;
  avgRank: Rank;
  focus: string;
  membership: ClanMembership;
  accentColor: string;
}

export interface ClanProfile extends ClanSummary {
  foundedDate: string;
  leader: { name: string; rank: Rank };
  weeklyGoal: { label: string; current: number; target: number };
  topMembers: {
    name: string;
    rank: Rank;
    sessions: number;
    userId?: string;
    avatarUrl?: string;
    displayMode?: 'rank' | 'avatar';
    isLeader?: boolean;
    isVicePresident?: boolean;
  }[];
  weekRank: number;
  clanRank?: ClanRank;
}

export type ClanRankTier = 'Patrol' | 'Squad' | 'Company' | 'Battalion' | 'Legion';

export interface ClanRank {
  tier: ClanRankTier;
  xp: number;
  xpToNext: number;
  perks: string[];
}

export interface LeaderboardEntry {
  userId?: string;
  rank: number;
  name: string;
  hunterRank: Rank;
  score: number;
  isCurrentUser?: boolean;
}

export interface FriendProfile {
  userId: string;
  name: string;
  rank: Rank;
  level: number;
  title: string;
  stats: StatBlock;
  streakDays: number;
  recentActivity: { label: string; time: string; color?: string }[];
}

export interface ShareCard {
  name: string;
  rank: Rank;
  title: string;
  stats: Partial<StatBlock>;
  streakDays: number;
}

export interface PremiumFeature {
  title: string;
  description: string;
}

export interface PremiumPlan {
  id: string;
  label: string;
  price: string;
  period: string;
  savingsLabel?: string;
  recommended?: boolean;
}

export interface PremiumState {
  activePlanId: string | null;
  ownedItemIds: string[];
}

export interface CosmeticItem {
  id: string;
  name: string;
  category: StoreCategory;
  previewColor: string;
  previewLabel: string;
  requirement: string;
  price: string;
  borderColor: string;
}

export interface EquipmentStoreItem {
  id: EquipmentItemId;
  name: string;
  code: string;
  category: string;
  rarity: EquipmentRarity;
  priceCoins: number;
  description: string;
  accentColor: string;
}

export interface SystemNotification {
  id: string;
  type: NotificationType;
  message: string;
  title?: string;
  sub?: string;
  icon?: string;
  timestamp: string;
  read: boolean;
  accentColor: string;
  detailBody?: string;
  detailStats?: Array<[string, string]>;
}

export interface AchievementUnlock {
  skillName: string;
  description: string;
  effect: string;
  effectValue: string;
}

// ── V3 Session-based Training Prescription ──

export type TrainingRecency =
  | 'this-week'
  | '1-2-weeks'
  | '3-4-weeks'
  | '1-3-months'
  | '3-6-months'
  | '6-plus-months'
  | 'never';

export type WeeklyFrequency = '0' | '1-2' | '3-4' | '5-6' | '7+';

export type SessionLength = 'under-15' | '15-30' | '30-45' | '45-60' | '60-plus';

export type WorkoutGoal = 'strength' | 'endurance' | 'weight-loss' | 'general';

export interface TrainingHistoryInput {
  lastTrainedRecency: TrainingRecency;
  weeklyFrequency: WeeklyFrequency;
  averageSessionLength: SessionLength;
}

export interface EquipmentInventory {
  ownedEquipmentItemIds: EquipmentItemId[];
  preferredMissionLoadoutItemIds: EquipmentItemId[];
}

export interface SessionBlock {
  exerciseName: string;
  sets: number;
  reps: number | string; // number for reps, string for durations like "30s"
  restSeconds: number;
  notes?: string;
  trackingMethod?: 'motion' | 'manual';
  phase?: 'warm-up' | 'main' | 'cool-down';
}

export interface SessionTemplate {
  id: string;
  workoutType: WorkoutType;
  label: string;
  description: string;
  estimatedMinutes: number;
  blocks: SessionBlock[];
  equipment: EquipmentItemId[];
  tier: ExperienceTier;
  rpeRange: [number, number];
  focusTarget?: SessionFocusTarget;
}

export interface WorkoutPrescription {
  primary: SessionTemplate;
  alternatives: SessionTemplate[];
  prescriptionScore: number;
  tier: ExperienceTier;
  reasoning: string;
}

export interface PrescriptionScore {
  calibrationComposite: number;
  trainingHistoryScore: number;
  anthroModifier: number;
  fatigueModifier: number;
  recentCompletionScore: number;
  total: number;
  tier: ExperienceTier;
}

/** Extended session state supporting multi-block workouts. */
export interface SessionBlockState {
  blockIndex: number;
  exerciseName: string;
  targetSets: number;
  targetReps: number | string;
  completedSets: number;
  completedReps: number;
  completedSeconds?: number;
  /** One measured value per attempted set, in the target's unit. */
  setAmounts?: number[];
  /** Foreground rest seconds after each set, capped at its prescription. */
  restTaken?: number[];
  /** Same index as setAmounts. A skipped log is null, bodyweight is zero. */
  setWeights?: (number | null)[];
  restSeconds: number;
  done: boolean;
}

export interface SessionStateV3 extends SessionState {
  workoutType: WorkoutType;
  tier: ExperienceTier;
  blocks: SessionBlockState[];
  currentBlockIndex: number;
  totalBlocks: number;
  focusTarget?: SessionFocusTarget;
}

/** Extended MissionSummary for session-based missions */
export interface SessionMissionSummary extends MissionSummary {
  workoutType: WorkoutType;
  sessionCount: number;
  sessionsCompleted: number;
}

/** Extended MissionDetail for session-based missions */
export interface SessionMissionDetail extends MissionDetail {
  workoutType: WorkoutType;
  sessionTemplate: SessionTemplate;
  prescriptionScore: number;
  tier: ExperienceTier;
}

// ── V5 Types ──

/**
 * High-level session archetype selected by the player before a session.
 * Maps 1-to-1 with WorkoutType. Unlocks at Rank C.
 */
export type SessionArchetype =
  | 'upper-body'
  | 'lower-body'
  | 'full-body'
  | 'core-stability'
  | 'cardio-endurance'
  | 'mobility-recovery';

export interface SessionFocusTarget {
  archetype: SessionArchetype;
  focusId: string;
  label: string;
  isBalanced: boolean;
}

/** Training sensor preference tier */
export type TrustBadgeTier = 'none' | 'bronze' | 'silver' | 'gold';

/**
 * Persisted training adaptation profile.
 * Tracks recent difficulty signals and completion reliability to tune the next prescription.
 */
export interface TrainingAdaptationProfile {
  /** Difficulty signals accumulated across recent sessions (rolling) */
  recentTooEasyCount: number;
  recentTooHardCount: number;
  recentJustRightCount: number;
  /** Completion ratio (0–1) for each of the last 5 sessions, oldest first */
  recentCompletionRatios: number[];
  /** Workout types prescribed in recent sessions, oldest first */
  lastPrescribedWorkoutTypes: WorkoutType[];
  /** Computed tuning hints for the next session prescription */
  nextSessionTuning: {
    /** Multiplier applied to rep targets: 0.8 → reduce reps, 1.2 → increase */
    repMultiplier: number;
    /** −1 to reduce sets, 0 = no change */
    setReduction: number;
    /** When true, prescription prefers safer/lower-impact alternatives */
    preferSaferAlternatives: boolean;
    /** Human-readable adaptation note shown in prescription reasoning */
    intensityNote: string;
  };
}

/**
 * Systemic rank exam template — drives both the intro gate and active exam runtime.
 * Exams follow the same block-based architecture as regular sessions.
 */
export interface RankExamTemplate {
  id: string;
  /** Rank the player is trying to achieve */
  targetRank: Rank;
  /** Rank the player must currently hold to attempt this exam */
  requiredRank: Rank;
  /** Equipment that must be confirmed before starting */
  requiredEquipment: EquipmentItemId[];
  /** Minimum trust badge tier needed to attempt */
  requiredTrustBadge: TrustBadgeTier;
  /** Multiplier on standard block difficulty (1.0 = normal) */
  difficultyScalar: number;
  /** Exam blocks — same shape as SessionBlock */
  blocks: SessionBlock[];
  /** Pass/fail thresholds */
  passConditions: {
    minBlockCompletionRate: number;  // 0–1
    minSQS: number;                  // 0–100
  };
  /** System prompt shown in equipment gate */
  equipmentGateMessage: string;
  /** System prompt shown if trust badge is insufficient; null if no trust req */
  trustGateMessage: string | null;
}

/**
 * Rank-gated social feature visibility state.
 * Computed from the player's current rank.
 */
export interface SocialUnlockState {
  canJoinClan: boolean;
  canCreateClan: boolean;
  canAccessLeaderboard: boolean;
  canShareCard: boolean;
  leaderboardScope: 'none' | 'clan-only' | 'rank-bracket' | 'global';
  clanWeeklyGoalsActive: boolean;
  canAccessHallOfFame: boolean;
  mentorBadgeEligible: boolean;
  /** The next rank that will unlock additional social features; null at max */
  requiredRankForNext: Rank | null;
  /** Human-readable description of what unlocks at that rank */
  nextUnlockLabel: string | null;
}

/**
 * Progress toward an identity skill unlock.
 * Identity skills are unlocked by behavioral patterns — they carry no XP/stat benefit.
 */
export interface IdentitySkillProgress {
  skillId: string;
  skillName: string;
  /** Short label describing the unlock condition */
  unlockConditionLabel: string;
  /** 0–100 progress toward unlock */
  progressPercent: number;
  isUnlocked: boolean;
  /** Hidden from display until 70% progress is reached */
  isVisible: boolean;
  /** Effect description shown after unlock */
  effect: string;
}

export interface HeartRateReading {
  bpm: number;
  recordedAt: string;
  source: 'manual' | 'ble' | 'healthkit' | 'health-connect';
}

export interface SleepSession {
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  source: 'manual' | 'healthkit' | 'health-connect';
}

export interface ExternalWorkout {
  type: 'run' | 'walk' | 'cycle' | 'swim' | 'other';
  durationMinutes: number;
  distanceMeters?: number;
  caloriesBurned?: number;
  source: 'strava' | 'garmin' | 'fitbit' | 'apple-health' | 'google-fit' | 'manual';
  completedAt: string;
}

export interface ConnectedDevice {
  id: string;
  name: string;
  type: 'apple-watch' | 'wear-os' | 'garmin' | 'fitbit' | 'polar' | 'whoop' | 'other';
  connectedAt: string;
  lastSyncAt: string | null;
}

export type RepTrackingExercise =
  | 'push-ups'
  | 'bodyweight-squats'
  | 'dumbbell-curls'
  | 'overhead-press'
  | 'band-rows'
  | 'band-curls';

export type RepTrackingSource = 'wear-os' | 'mock';

export interface RepTrackingSample {
  exercise: RepTrackingExercise;
  count: number;
  confidence: number;
  source: RepTrackingSource;
  recordedAt: string;
}
