// ──────────────────────────────────────────────
// System Fitness — Domain Contracts
// ──────────────────────────────────────────────
// These are the seams between UI and infrastructure.
// Screens depend on these interfaces only.
// Implementations (mock or real) are injected via the service locator.

import type {
  UserProfile,
  CalibrationInput,
  AssessmentResult,
  HunterProfileCard,
  StatBlock,
  RankState,
  SkillSlot,
  MissionSummary,
  MissionDetail,
  FatigueSnapshot,
  FatigueDetail,
  RestType,
  ReturnProtocol,
  InjuryArea,
  MovementRestriction,
  ClanSummary,
  ClanProfile,
  LeaderboardEntry,
  LeaderboardPeriod,
  FriendProfile,
  ShareCard,
  PremiumFeature,
  PremiumPlan,
  PremiumState,
  CosmeticItem,
  StoreCategory,
  SystemNotification,
  AchievementUnlock,
  TrainingHistoryInput,
  EquipmentInventory,
  FitnessGoal,
  WorkoutPrescription,
  PrescriptionScore,
  SessionFocusTarget,
} from './types';

/**
 * Handles authentication flows.
 * Current MVP: Supabase Auth with email verification and Google OAuth.
 */
export interface AuthGateway {
  /**
   * Create a new account and dispatch an email verification link.
   * Supabase may intentionally avoid revealing duplicate emails, so callers
   * should also expose the resend verification path for existing unverified users.
   */
  signUp(email: string, password: string, name: string): Promise<UserProfile | void>;

  /** Resend a signup verification email for an existing unverified account. */
  resendVerificationEmail(email: string): Promise<void>;

  /**
   * Authenticate with email/password.
   * Returns the user profile on success, throws on failure.
   */
  logIn(email: string, password: string): Promise<UserProfile>;

  /** Verify the email code and return the authenticated account ID. */
  verifyEmailCode(email: string, token: string, purpose: 'signup' | 'recovery'): Promise<string>;

  /** Start Google OAuth sign-in. */
  signInWithGoogle(): Promise<void>;

  /** Clear the current session. */
  logOut(scope?: 'local' | 'global'): Promise<void>;

  /**
   * Return the currently authenticated user, or null if no session exists.
   * Used on app boot to determine if the user is logged in.
   */
  getCurrentUser(): Promise<UserProfile | null>;

  /** Subscribe to auth state changes and receive the mapped user snapshot. */
  onAuthStateChange(callback: (user: UserProfile | null) => void): () => void;

  /** Send a password recovery email. */
  requestPasswordReset(email: string): Promise<void>;

  /** Update the current authenticated user's password. */
  updatePassword(password: string, recoveryId: string): Promise<void>;

  /** Mark the current user's onboarding as complete. */
  markOnboardingComplete(): Promise<UserProfile>;
}

/**
 * Converts raw calibration test results into computed stats and a rank assignment.
 * This is the core assessment logic run once after the three onboarding calibration tests.
 */
export interface AssessmentEngine {
  /**
   * Process all calibration inputs and produce a full assessment.
   * @param inputs Array of 3 CalibrationInput entries (one per onboarding test).
   * @returns Computed stats, body profile, assigned rank, and hidden recovery estimate.
   */
  runCalibration(inputs: CalibrationInput[]): Promise<AssessmentResult>;
}

/**
 * Reads and writes player progression data.
 * Current MVP: Supabase is authoritative; local storage is only a compatibility cache.
 */
export interface ProgressionRepository {
  /** Get the full hunter profile card for the current user. */
  getHunterProfile(userId: string): Promise<HunterProfileCard>;

  /** Get the current rank, level, XP, and title. */
  getRankState(userId: string): Promise<RankState>;

  /** Get equipped + locked skill slots for the current rank/level. */
  getSkillSlots(userId: string): Promise<SkillSlot[]>;

  /** Get the current fatigue state. */
  getFatigueSnapshot(userId: string): Promise<FatigueSnapshot>;
}

/**
 * Manages mission data — daily and weekly quests.
 * Current MVP: Supabase-backed mission progress with a shared mission catalog.
 */
export interface MissionRepository {
  /** Get all currently active missions (daily + weekly combined). */
  getActiveMissions(userId: string): Promise<MissionSummary[]>;

  /** Get full detail for a specific mission by ID. */
  getMissionDetail(missionId: string): Promise<MissionDetail>;

  /** Mark a mission as completed and return the updated mission. */
  completeMission(missionId: string): Promise<MissionSummary>;

  /**
   * Increment a mission's progress by a given delta (0–1 range).
   * Delta of 1/N marks one of N required sessions complete.
   * Progress is capped at 1 (fully complete).
   */
  updateMissionProgress(missionId: string, delta: number): Promise<MissionSummary>;
}

/**
 * Fatigue & recovery system.
 * Handles fatigue detail, rest day logging, return protocol, and injury mode.
 */
export interface FatigueRepository {
  getFatigueDetail(userId: string): Promise<FatigueDetail>;
  logRestDay(userId: string, restType: RestType, day?: string): Promise<void>;
  getReturnProtocol(userId: string): Promise<ReturnProtocol | null>;
  reportInjury(userId: string, area: InjuryArea): Promise<MovementRestriction>;
}

/**
 * Social system — clans, leaderboards, friend profiles.
 */
export interface SocialRepository {
  getClans(): Promise<ClanSummary[]>;
  getMyClanSummary(): Promise<ClanSummary | null>;
  getMyClanProfile(): Promise<ClanProfile | null>;
  getClanProfile(clanId: string): Promise<ClanProfile>;
  joinClan(clanId: string): Promise<void>;
  leaveClan(): Promise<void>;
  createClan(name: string, tag: string, description: string, membership: 'open' | 'invite-only'): Promise<ClanProfile>;
  getLeaderboard(period: LeaderboardPeriod): Promise<LeaderboardEntry[]>;
  getFriendProfile(userId: string): Promise<FriendProfile>;
  getShareCard(userId: string): Promise<ShareCard>;
}

/**
 * Premium & store.
 * Payment checkout is intentionally out of scope for the current MVP.
 */
export interface PremiumRepository {
  getPremiumFeatures(): Promise<PremiumFeature[]>;
  getPremiumPlans(): Promise<PremiumPlan[]>;
  getPremiumState(userId: string): Promise<PremiumState>;
  getCosmetics(category: StoreCategory): Promise<CosmeticItem[]>;
  purchasePlan(planId: string): Promise<void>;
  purchaseCosmetic(cosmeticId: string): Promise<void>;
}

/**
 * System overlays — notifications, achievements, permissions.
 */
export interface SystemOverlayRepository {
  getNotifications(userId: string): Promise<SystemNotification[]>;
  getLatestAchievement(userId: string): Promise<AchievementUnlock | null>;
  markNotificationRead(userId: string, notificationId: string): Promise<void>;
  dismissNotification(userId: string, notificationId: string): Promise<void>;
  clearNotifications(userId: string): Promise<void>;
}

/**
 * Session-based training prescription engine (v3).
 * Takes profile, training history, calibration stats, equipment, and fatigue
 * to generate personalized session recommendations.
 */
export interface PrescriptionEngine {
  /**
   * Compute the initial prescription score at onboarding completion.
   * Uses calibration stats + training history + anthropometric data.
   */
  computeInitialScore(
    profile: Pick<UserProfile, 'age' | 'heightCm' | 'weightKg' | 'sex'>,
    goal: FitnessGoal,
    trainingHistory: TrainingHistoryInput,
    equipment: EquipmentInventory,
    calibrationStats: StatBlock,
    restrictions: MovementRestriction[],
  ): Promise<PrescriptionScore>;

  /**
   * Compute the live prescription score during ongoing gameplay.
   * Includes fatigue and recent completion data.
   */
  computeLiveScore(
    userId: string,
    goal: FitnessGoal,
    equipment: EquipmentInventory,
    restrictions: MovementRestriction[],
  ): Promise<PrescriptionScore>;

  /**
   * Generate a full session prescription (primary + alternatives)
   * based on the current prescription score.
   */
  prescribeSession(
    score: PrescriptionScore,
    goal: FitnessGoal,
    equipment: EquipmentInventory,
    restrictions: MovementRestriction[],
    focusTarget?: SessionFocusTarget | null,
  ): Promise<WorkoutPrescription>;
}
