// ──────────────────────────────────────────────
// Session Persistence Helpers
// Local compatibility cache for UI hydration and in-progress runtime state.
// Supabase remains authoritative for authenticated gameplay state.
// ──────────────────────────────────────────────

import type {
  TrainingAdaptationProfile,
  WorkoutType,
  Rank,
  FitnessGoal,
  TrustBadgeTier,
  MovementRestriction,
  InjuryArea,
  SessionArchetype,
  SessionFocusTarget,
  ConnectedDevice,
  ExternalWorkout,
  HeartRateReading,
  SleepSession,
  EquipmentItemId,
} from '../domain/types';
import { computeSkillXpMultiplier, xpForLevel } from '../lib/formulas';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import {
  DEFAULT_EQUIPMENT_INVENTORY,
  EQUIPMENT_CATALOG,
  getLegacyOwnedEquipmentItemIds,
  normalizeMissionLoadoutItemIds,
  normalizeOwnedEquipmentItemIds,
} from '../lib/equipmentCatalog';
import { computeSessionStatDeltas, deriveSessionStatEmphasis } from '../lib/sessionStatFocus';

// ── Keys ──

const KEY_FEEDBACK = 'sysfit-session-feedback';
const KEY_FATIGUE = 'sysfit-fatigue-state';
const KEY_PROGRESSION = 'sysfit-progression';
const KEY_MISSION_PROGRESS = 'sysfit-mission-progress';
const KEY_ADAPTATION = 'sysfit-adaptation-profile';
const KEY_PAUSE_TRACKING = 'sysfit-pause-tracking';
const KEY_WEIGHT_LOG = 'sysfit-weight-log';
const KEY_SLEEP = 'sysfit-sleep-data';
const KEY_FOCUS_MEMORY = 'sysfit-focus-memory';
const KEY_FEED_POSTS = 'sysfit-feed-posts';
const KEY_FEED_COMMENTS = 'sysfit-feed-comments';
const KEY_RECENT_EXERCISES = 'sysfit-recent-exercises';

function getCurrentSupabaseUserId(): string | null {
  return useAuthStore.getState().currentUser?.id ?? null;
}

function runSupabaseCompatibilityWrite(
  action: (args: { userId: string; supabase: ReturnType<typeof getSupabaseBrowserClient> }) => Promise<void>,
): void {
  const userId = getCurrentSupabaseUserId();
  if (!isSupabaseConfigured() || !userId) return;

  const supabase = getSupabaseBrowserClient();
  void action({ userId, supabase }).catch((err) => {
    // The compatibility cache should never crash local UI flows if cloud mirroring fails.
    if (import.meta.env.DEV) {
      console.warn('[SysFit] Supabase compat write failed silently:', err);
    }
  });
}

// ── Feedback ──

export interface FeedbackState {
  tooEasyCount: number;
  justRightCount: number;
  tooHardCount: number;
  totalSessions: number;
}

interface StoredFeedPost {
  id: string;
  userId?: string;
  hunter: string;
  rankKey: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  createdAt: string;
  content: string;
  likes: number;
  comments: number;
  isClan: boolean;
}

export interface PersistedFeedPost extends StoredFeedPost {
  time: string;
}

interface StoredFeedComment {
  id: string;
  postId: string;
  userId?: string;
  hunter: string;
  rankKey: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  createdAt: string;
  text: string;
}

export interface PersistedFeedComment extends StoredFeedComment {
  time: string;
}

function formatFeedPostTime(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 'Just now';

  const diffMs = Math.max(0, Date.now() - createdMs);
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes} min ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function readFeedPosts(): PersistedFeedPost[] {
  try {
    const raw = localStorage.getItem(KEY_FEED_POSTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredFeedPost[];
    return parsed
      .filter((post) => Boolean(post?.id && post?.hunter && post?.content))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((post) => ({
        ...post,
        time: formatFeedPostTime(post.createdAt),
      }));
  } catch {
    return [];
  }
}

export function appendFeedPost(
  post: Omit<StoredFeedPost, 'id' | 'createdAt'>,
): PersistedFeedPost {
  const storedPosts = readFeedPosts().map(({ time: _time, ...stored }) => stored);
  const createdAt = new Date().toISOString();
  const nextPost: StoredFeedPost = {
    ...post,
    id: `feed-${Date.now()}`,
    createdAt,
  };

  try {
    localStorage.setItem(KEY_FEED_POSTS, JSON.stringify([nextPost, ...storedPosts]));
  } catch {
    // Ignore persistence failures in the mock flow.
  }

  return {
    ...nextPost,
    time: formatFeedPostTime(createdAt),
  };
}

export function readFeedComments(postId?: string): PersistedFeedComment[] {
  try {
    const raw = localStorage.getItem(KEY_FEED_COMMENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredFeedComment[];
    return parsed
      .filter((comment) => Boolean(comment?.id && comment?.postId && comment?.hunter && comment?.text))
      .filter((comment) => !postId || comment.postId === postId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((comment) => ({
        ...comment,
        time: formatFeedPostTime(comment.createdAt),
      }));
  } catch {
    return [];
  }
}

export function appendFeedComment(
  comment: Omit<StoredFeedComment, 'id' | 'createdAt'>,
): PersistedFeedComment {
  const storedComments = readFeedComments().map(({ time: _time, ...stored }) => stored);
  const createdAt = new Date().toISOString();
  const nextComment: StoredFeedComment = {
    ...comment,
    id: `comment-${Date.now()}`,
    createdAt,
  };

  try {
    localStorage.setItem(KEY_FEED_COMMENTS, JSON.stringify([...storedComments, nextComment]));
  } catch {
    // Ignore persistence failures in the mock flow.
  }

  return {
    ...nextComment,
    time: formatFeedPostTime(createdAt),
  };
}

/**
 * Update rankKey on all feed posts and comments belonging to a given hunter.
 * Called after rank promotion to keep displayed rank current.
 */
export function updateAllUserFeedRank(hunter: string, newRank: Rank): void {
  try {
    const rawPosts = localStorage.getItem(KEY_FEED_POSTS);
    if (rawPosts) {
      const posts = JSON.parse(rawPosts) as StoredFeedPost[];
      const updatedPosts = posts.map((post) =>
        post.hunter === hunter ? { ...post, rankKey: newRank } : post,
      );
      localStorage.setItem(KEY_FEED_POSTS, JSON.stringify(updatedPosts));
    }

    const rawComments = localStorage.getItem(KEY_FEED_COMMENTS);
    if (rawComments) {
      const comments = JSON.parse(rawComments) as StoredFeedComment[];
      const updatedComments = comments.map((comment) =>
        comment.hunter === hunter ? { ...comment, rankKey: newRank } : comment,
      );
      localStorage.setItem(KEY_FEED_COMMENTS, JSON.stringify(updatedComments));
    }
  } catch {
    // Non-critical — silently ignore localStorage failures
  }
}

export function readRecentExercises(): string[] {
  try {
    const raw = localStorage.getItem(KEY_RECENT_EXERCISES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function writeRecentExercises(exerciseNames: string[]): void {
  try {
    // Keep last 2 sessions worth (max ~16 exercises)
    const trimmed = exerciseNames.slice(0, 16);
    localStorage.setItem(KEY_RECENT_EXERCISES, JSON.stringify(trimmed));
  } catch {
    // Ignore
  }
}

export function readFeedback(): FeedbackState {
  try {
    const raw = localStorage.getItem(KEY_FEEDBACK);
    if (raw) return JSON.parse(raw) as FeedbackState;
  } catch { /* ignore */ }
  return { tooEasyCount: 0, justRightCount: 0, tooHardCount: 0, totalSessions: 0 };
}

export function persistFeedback(feedback: ('too-easy' | 'just-right' | 'too-hard')[]): void {
  const current = readFeedback();
  for (const f of feedback) {
    if (f === 'too-easy') current.tooEasyCount += 1;
    else if (f === 'just-right') current.justRightCount += 1;
    else if (f === 'too-hard') current.tooHardCount += 1;
  }
  current.totalSessions += 1;
  try { localStorage.setItem(KEY_FEEDBACK, JSON.stringify(current)); } catch { /* ignore */ }
}

export function writeFeedbackState(state: FeedbackState): void {
  try {
    localStorage.setItem(KEY_FEEDBACK, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

// ── Fatigue ──

export interface PersistedFatigue {
  value: number;       // 0–100
  lastSessionAt: string | null;
}

export function readFatigue(): PersistedFatigue {
  try {
    const raw = localStorage.getItem(KEY_FATIGUE);
    if (raw) return JSON.parse(raw) as PersistedFatigue;
  } catch { /* ignore */ }
  return { value: 10, lastSessionAt: null };
}

/**
 * Apply fatigue increase after a completed session.
 * Fatigue increases based on blocks done — roughly +8 per block, capped naturally.
 * Recovery (decay): each day applies FatigueDecay = BaseDecay × SleepModifier × StreakModifier
 * per GDD v5.
 */
export function applySessionFatigue(blocksDone: number): void {
  const current = readFatigue();
  const progression = readProgression();
  const now = new Date();

  // Apply passive recovery since last session using v5 modifiers
  let decayed = current.value;
  if (current.lastSessionAt) {
    const lastMs = new Date(current.lastSessionAt).getTime();
    const daysSince = (now.getTime() - lastMs) / (1000 * 60 * 60 * 24);

    const sleepMod = computeSleepModifier(readLastSleep());
    const streakMod = computeStreakModifier(progression.streakDays);
    // Base decay = 15 per day; multiplied by modifiers
    const effectiveDecay = 15 * sleepMod * streakMod;

    decayed = Math.max(0, current.value - Math.floor(daysSince * effectiveDecay));
  }

  // Increase from this session
  const increase = Math.min(blocksDone * 8, 40);
  const next = Math.min(100, decayed + increase);

  try {
    localStorage.setItem(KEY_FATIGUE, JSON.stringify({
      value: next,
      lastSessionAt: now.toISOString(),
    }));
  } catch { /* ignore */ }
}

export function writeFatigueState(state: PersistedFatigue): void {
  try {
    localStorage.setItem(KEY_FATIGUE, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

// ── Progression (XP + stats) ──

export interface PersistedProgression {
  xp: number;
  level: number;
  /** Current player rank — advances via exam completion */
  rank: 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' | 'Monarch';
  stats: { strength: number; speed: number; stamina: number; discipline: number };
  streakDays: number;
  lastSessionDate: string | null;
  /** Total sessions completed (used for skill discoverability) */
  totalSessionsCompleted: number;
  /** Sessions completed per workout type (used for identity skill tracking) */
  sessionsByType: Partial<Record<WorkoutType, number>>;
  /** Count of high-SQS sessions (SQS >= 85, used for Analyst skill) */
  highSqsSessionCount: number;
  /** Whether the player has ever joined or messaged in a clan */
  hasInteractedWithClan: boolean;
  /**
   * Consecutive sessions where ≥60% of difficulty ratings were 'just-right'.
   * Drives the Endurance Monk identity skill (target: 20).
   */
  justRightStreak: number;
  /** SQS values from the last 10 completed sessions (oldest first). */
  recentSessionSqs: number[];
  /**
   * ISO date of the last stat recalibration (on rank-up, return protocol, or 30-day check-in).
   * Null = never calibrated after initial onboarding.
   */
  lastCalibrationDate: string | null;
  /** Whether the player needs to complete stat calibration before regular missions unlock */
  pendingCalibration?: boolean;
  /** Whether the Rank C focus unlock bottom sheet has been shown and dismissed */
  hasSeenFocusUnlockNotification?: boolean;
  /** Count of sessions completed during night hours (22:00–04:59 local) for Phantom skill */
  nightSessionCount: number;
  /** Unlocked title modifier prefixes/suffixes */
  unlockedTitleModifiers: string[];
  /** Currently equipped title modifier (null = none) */
  equippedTitleModifier: string | null;
  equippedSkillIds: string[];
  statHistory: Array<{
    strength: number;
    speed: number;
    stamina: number;
    discipline: number;
    recordedAt: string;
  }>;
  sqsHistory: Array<{
    sqs: number;
    recordedAt: string;
  }>;
  connectedDevices: ConnectedDevice[];
  sleepSessions: SleepSession[];
  externalWorkouts: ExternalWorkout[];
  recentHeartRate: HeartRateReading | null;
  sessionLocations: Array<{
    lat: number;
    lng: number;
    sessionId: string;
    recordedAt: string;
  }>;
  coins: number;
  ownedEquipmentItemIds: EquipmentItemId[];
  preferredMissionLoadoutItemIds: EquipmentItemId[];
  claimedRewardIds: string[];
}

const DEFAULT_PROGRESSION: PersistedProgression = {
  xp: 0,
  level: 1,
  rank: 'E',
  stats: { strength: 12, speed: 8, stamina: 15, discipline: 0 },
  streakDays: 0,
  lastSessionDate: null,
  totalSessionsCompleted: 0,
  sessionsByType: {},
  highSqsSessionCount: 0,
  hasInteractedWithClan: false,
  justRightStreak: 0,
  recentSessionSqs: [],
  lastCalibrationDate: null,
  pendingCalibration: false,
  hasSeenFocusUnlockNotification: false,
  nightSessionCount: 0,
  unlockedTitleModifiers: [],
  equippedTitleModifier: null,
  equippedSkillIds: [],
  statHistory: [],
  sqsHistory: [],
  connectedDevices: [],
  sleepSessions: [],
  externalWorkouts: [],
  recentHeartRate: null,
  sessionLocations: [],
  coins: 0,
  ownedEquipmentItemIds: [...DEFAULT_EQUIPMENT_INVENTORY.ownedEquipmentItemIds],
  preferredMissionLoadoutItemIds: [...DEFAULT_EQUIPMENT_INVENTORY.preferredMissionLoadoutItemIds],
  claimedRewardIds: [],
};

function readLegacyOnboardingEquipmentItems(): string[] {
  try {
    const raw = localStorage.getItem('sysfit-onboarding');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as {
      state?: {
        equipment?: {
          items?: string[];
        };
      };
    };
    return parsed.state?.equipment?.items ?? [];
  } catch {
    return [];
  }
}

export function readUserGoal(): FitnessGoal | null {
  try {
    const raw = localStorage.getItem('sysfit-onboarding');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      state?: {
        profileInput?: {
          fitnessGoal?: FitnessGoal;
        };
      };
    };
    return parsed.state?.profileInput?.fitnessGoal ?? null;
  } catch {
    return null;
  }
}

export function readProgression(): PersistedProgression {
  try {
    const raw = localStorage.getItem(KEY_PROGRESSION);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedProgression>;
      const legacyOwned = getLegacyOwnedEquipmentItemIds(readLegacyOnboardingEquipmentItems());
      const ownedEquipmentItemIds = normalizeOwnedEquipmentItemIds(
        parsed.ownedEquipmentItemIds && parsed.ownedEquipmentItemIds.length > 0
          ? parsed.ownedEquipmentItemIds
          : legacyOwned,
      );
      const preferredMissionLoadoutItemIds = normalizeMissionLoadoutItemIds(
        ownedEquipmentItemIds,
        parsed.preferredMissionLoadoutItemIds && parsed.preferredMissionLoadoutItemIds.length > 0
          ? parsed.preferredMissionLoadoutItemIds
          : ownedEquipmentItemIds,
      );
      // Merge with defaults for backwards compat with old persisted data
      return {
        ...DEFAULT_PROGRESSION,
        ...parsed,
        stats: { ...DEFAULT_PROGRESSION.stats, ...(parsed.stats ?? {}) },
        sessionsByType: { ...(parsed.sessionsByType ?? {}) },
        recentSessionSqs: parsed.recentSessionSqs ?? [],
        justRightStreak: parsed.justRightStreak ?? 0,
        lastCalibrationDate: parsed.lastCalibrationDate ?? null,
        pendingCalibration: parsed.pendingCalibration ?? false,
        equippedSkillIds: parsed.equippedSkillIds ?? [],
        statHistory: parsed.statHistory ?? [],
        sqsHistory: parsed.sqsHistory ?? [],
        connectedDevices: parsed.connectedDevices ?? [],
        sleepSessions: parsed.sleepSessions ?? [],
        externalWorkouts: parsed.externalWorkouts ?? [],
        recentHeartRate: parsed.recentHeartRate ?? null,
        sessionLocations: parsed.sessionLocations ?? [],
        coins: parsed.coins ?? 0,
        ownedEquipmentItemIds,
        preferredMissionLoadoutItemIds,
        claimedRewardIds: parsed.claimedRewardIds ?? [],
      };
    }
  } catch { /* ignore */ }
  const ownedEquipmentItemIds = getLegacyOwnedEquipmentItemIds(readLegacyOnboardingEquipmentItems());
  return {
    ...DEFAULT_PROGRESSION,
    stats: { ...DEFAULT_PROGRESSION.stats },
    sessionsByType: {},
    recentSessionSqs: [],
    justRightStreak: 0,
    lastCalibrationDate: null,
    pendingCalibration: false,
    equippedSkillIds: [],
    statHistory: [],
    sqsHistory: [],
    connectedDevices: [],
    sleepSessions: [],
    externalWorkouts: [],
    recentHeartRate: null,
    sessionLocations: [],
    coins: 0,
    ownedEquipmentItemIds,
    preferredMissionLoadoutItemIds: normalizeMissionLoadoutItemIds(ownedEquipmentItemIds, ownedEquipmentItemIds),
    claimedRewardIds: [],
  };
}

export function appendSessionLocation(entry: {
  lat: number;
  lng: number;
  sessionId: string;
  recordedAt: string;
}): void {
  const progression = readProgression();
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...progression,
      sessionLocations: [...(progression.sessionLocations ?? []), entry].slice(-90),
    }));
  } catch { /* ignore */ }
}

// ── Health sensor persistence ──────────────────────────────────────────────

/**
 * Persist the most recent heart rate reading from the sensor repository.
 * Overwrites any existing value. Call on app mount if sensor data is available.
 */
export function persistHeartRate(hr: HeartRateReading): void {
  const prog = readProgression();
  const updated: PersistedProgression = { ...prog, recentHeartRate: hr };
  try { localStorage.setItem(KEY_PROGRESSION, JSON.stringify(updated)); } catch { /* ignore */ }
}

export function writeProgressionSnapshot(progression: PersistedProgression): void {
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify(progression));
  } catch {
    /* ignore */
  }
}

export function readPendingCalibration(): boolean {
  return readProgression().pendingCalibration === true;
}

export function setPendingCalibration(value: boolean): void {
  const prog = readProgression();
  writeProgressionSnapshot({ ...prog, pendingCalibration: value });

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('progression_state')
      .update({ pending_calibration: value })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });
}

/**
 * Merge new external workouts into stored progression.
 * Deduplicates by completedAt timestamp. Keeps at most 50 entries.
 */
export function syncExternalWorkouts(incoming: ExternalWorkout[]): void {
  if (incoming.length === 0) return;
  const prog = readProgression();
  const existing = prog.externalWorkouts ?? [];
  const existingKeys = new Set(existing.map(w => w.completedAt));
  const merged = [...existing, ...incoming.filter(w => !existingKeys.has(w.completedAt))];
  const updated: PersistedProgression = { ...prog, externalWorkouts: merged.slice(-50) };
  try { localStorage.setItem(KEY_PROGRESSION, JSON.stringify(updated)); } catch { /* ignore */ }
}

/**
 * Persist the list of connected devices inferred from Health Connect workout sources.
 * Replaces the entire list (call after getConnectedDevices() resolves).
 */
export function persistConnectedDevices(devices: ConnectedDevice[]): void {
  const prog = readProgression();
  const updated: PersistedProgression = { ...prog, connectedDevices: devices };
  try { localStorage.setItem(KEY_PROGRESSION, JSON.stringify(updated)); } catch { /* ignore */ }
}

export function awardCoins(amount: number): void {
  if (amount <= 0) return;
  const prog = readProgression();
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...prog,
      coins: Math.max(0, prog.coins + amount),
    }));
  } catch { /* ignore */ }
}

export function claimRewardOnce(rewardId: string, amount: number): boolean {
  const prog = readProgression();
  if ((prog.claimedRewardIds ?? []).includes(rewardId)) return false;
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...prog,
      coins: Math.max(0, prog.coins + amount),
      claimedRewardIds: [...(prog.claimedRewardIds ?? []), rewardId],
    }));
    return true;
  } catch {
    return false;
  }
}

export function purchaseEquipmentItem(itemId: EquipmentItemId): boolean {
  if (!(itemId in EQUIPMENT_CATALOG) || itemId === 'bodyweight') return false;
  const prog = readProgression();
  const owned = normalizeOwnedEquipmentItemIds(prog.ownedEquipmentItemIds);
  if (owned.includes(itemId)) return true;

  const item = EQUIPMENT_CATALOG[itemId];
  if (prog.coins < item.priceCoins) return false;

  const nextOwned = normalizeOwnedEquipmentItemIds([...owned, itemId]);
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...prog,
      coins: prog.coins - item.priceCoins,
      ownedEquipmentItemIds: nextOwned,
      preferredMissionLoadoutItemIds: normalizeMissionLoadoutItemIds(
        nextOwned,
        prog.preferredMissionLoadoutItemIds,
      ),
    }));
    return true;
  } catch {
    return false;
  }
}

export function persistPreferredMissionLoadout(itemIds: EquipmentItemId[]): void {
  const prog = readProgression();
  const owned = normalizeOwnedEquipmentItemIds(prog.ownedEquipmentItemIds);
  const nextLoadout = normalizeMissionLoadoutItemIds(owned, itemIds);
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...prog,
      preferredMissionLoadoutItemIds: nextLoadout,
    }));
  } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error: deleteError } = await supabase
      .from('equipment_loadouts')
      .delete()
      .eq('user_id', userId);

    if (deleteError) {
      throw new Error(deleteError.message);
    }

    const { error: insertError } = await supabase
      .from('equipment_loadouts')
      .insert(
        nextLoadout.map((equipmentItemId, index) => ({
          user_id: userId,
          equipment_item_id: equipmentItemId,
          sort_order: index,
        })),
      );

    if (insertError) {
      throw new Error(insertError.message);
    }
  });
}

export function markFocusUnlockSeen(): void {
  const current = readProgression();
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...current,
      hasSeenFocusUnlockNotification: true,
    }));
  } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('progression_state')
      .update({ has_seen_focus_unlock_notification: true })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });
}

export function unlockTitleModifier(modifier: string): void {
  const current = readProgression();
  const existing = current.unlockedTitleModifiers ?? [];
  if (existing.includes(modifier)) return;
  const nextUnlocked = [...existing, modifier];
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...current,
      unlockedTitleModifiers: nextUnlocked,
    }));
  } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('progression_state')
      .update({ unlocked_title_modifiers: nextUnlocked })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });
}

export function equipTitleModifier(modifier: string | null): void {
  const current = readProgression();
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...current,
      equippedTitleModifier: modifier,
    }));
  } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('progression_state')
      .update({ equipped_title_modifier: modifier })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });
}

/**
 * Equip a skill by id. Adds to equippedSkillIds up to a max of 3 slots.
 * If the skill is already equipped or not fully unlocked, does nothing.
 */
export function equipSkill(skillId: string, isFullyUnlocked: boolean): void {
  if (!isFullyUnlocked) return;
  const prog = readProgression();
  const current = prog.equippedSkillIds ?? [];
  if (current.includes(skillId)) return;
  if (current.length >= 3) return; // max 3 slots
  const updated: PersistedProgression = { ...prog, equippedSkillIds: [...current, skillId] };
  try { localStorage.setItem(KEY_PROGRESSION, JSON.stringify(updated)); } catch { /* ignore */ }
}

/**
 * Unequip a skill by id. Removes from equippedSkillIds.
 */
export function unequipSkill(skillId: string): void {
  const prog = readProgression();
  const updated: PersistedProgression = {
    ...prog,
    equippedSkillIds: (prog.equippedSkillIds ?? []).filter(id => id !== skillId),
  };
  try { localStorage.setItem(KEY_PROGRESSION, JSON.stringify(updated)); } catch { /* ignore */ }
}

/**
 * Apply session results to progression.
 * Stat deltas are based on workoutType, focus target, and completed blocks.
 * @param difficultyFeedback Optional per-set difficulty ratings from this session.
 */
export function applySessionProgression(
  xpEarned: number,
  blocksDone: number,
  workoutType: string,
  sessionSqs?: number,
  difficultyFeedback?: ('too-easy' | 'just-right' | 'too-hard')[],
  focusTarget?: SessionFocusTarget | null,
  totalBlocks?: number,
): { leveledUp: boolean; newLevel: number; awardedXp: number; completionRatio: number } {
  const current = readProgression();
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const emphasis = deriveSessionStatEmphasis(workoutType, focusTarget);
  const xpMultiplier = computeSkillXpMultiplier(emphasis.primary, current.equippedSkillIds ?? [], current.streakDays);
  const safeTotalBlocks = totalBlocks && totalBlocks > 0 ? totalBlocks : Math.max(blocksDone, 1);
  const completionRatio = Math.min(1, Math.max(0, safeTotalBlocks > 0 ? blocksDone / safeTotalBlocks : 0));
  const completionAdjustedXp = Math.round(xpEarned * completionRatio);
  const countedAsSession = blocksDone > 0;

  // XP and level
  const adjustedXpEarned = Math.round(completionAdjustedXp * xpMultiplier);
  const currentXpThreshold = xpForLevel(current.level);
  const normalizedCurrentXp = Math.max(0, current.xp % currentXpThreshold);
  let newLevel = current.level;
  let newXp = normalizedCurrentXp + adjustedXpEarned;

  while (newXp >= xpForLevel(newLevel)) {
    newXp -= xpForLevel(newLevel);
    newLevel += 1;
  }

  const leveledUp = adjustedXpEarned > 0 && newLevel > current.level;

  const statDeltas = computeSessionStatDeltas(
    workoutType,
    blocksDone,
    safeTotalBlocks,
    focusTarget,
  );

  const newStats = {
    strength: Math.min(100, current.stats.strength + statDeltas.strength),
    stamina: Math.min(100, current.stats.stamina + statDeltas.stamina),
    speed: Math.min(100, current.stats.speed + statDeltas.speed),
    discipline: Math.min(100, current.stats.discipline + statDeltas.discipline),
  };

  // Streak
  const wasYesterday = current.lastSessionDate
    ? (new Date(todayStr).getTime() - new Date(current.lastSessionDate).getTime()) === 86400000
    : false;
  const streakDays = !countedAsSession
    ? current.streakDays
    : current.lastSessionDate === todayStr
      ? current.streakDays
      : (wasYesterday ? current.streakDays + 1 : 1);

  // Session type tracking for identity skill discoverability
  const wt = workoutType as WorkoutType;
  const prevTypeCount = current.sessionsByType[wt] ?? 0;
  const newSessionsByType = countedAsSession
    ? { ...current.sessionsByType, [wt]: prevTypeCount + 1 }
    : current.sessionsByType;

  // High-SQS counter for Analyst skill
  const newHighSqsCount = (countedAsSession && sessionSqs !== undefined && sessionSqs >= 85)
    ? current.highSqsSessionCount + 1
    : current.highSqsSessionCount;

  // Endurance Monk: track consecutive sessions with ≥60% "just-right" ratings
  let newJustRightStreak = current.justRightStreak;
  if (countedAsSession && difficultyFeedback && difficultyFeedback.length > 0) {
    const justRightCount = difficultyFeedback.filter(f => f === 'just-right').length;
    const justRightRatio = justRightCount / difficultyFeedback.length;
    newJustRightStreak = justRightRatio >= 0.6 ? newJustRightStreak + 1 : 0;
  }

  // Rolling SQS window (last 10 sessions)
  const prevSqs = current.recentSessionSqs ?? [];
  const newRecentSqs = countedAsSession && sessionSqs !== undefined
    ? [...prevSqs, sessionSqs].slice(-10)
    : prevSqs;
  const newStatHistory = countedAsSession
    ? [
        ...(current.statHistory ?? []),
        { ...newStats, recordedAt: now.toISOString() },
      ].slice(-30)
    : (current.statHistory ?? []);
  const newSqsHistory = countedAsSession && sessionSqs !== undefined
    ? [...(current.sqsHistory ?? []), { sqs: sessionSqs, recordedAt: now.toISOString() }].slice(-30)
    : (current.sqsHistory ?? []);

  // Night session tracking for Phantom identity skill (22:00–04:59 local time)
  const currentHour = now.getHours();
  const isNightSession = currentHour >= 22 || currentHour <= 4;
  const newNightSessionCount = (current.nightSessionCount ?? 0) + (countedAsSession && isNightSession ? 1 : 0);

  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...current,
      xp: newXp,
      level: newLevel,
      stats: newStats,
      streakDays,
      lastSessionDate: countedAsSession ? todayStr : current.lastSessionDate,
      totalSessionsCompleted: current.totalSessionsCompleted + (countedAsSession ? 1 : 0),
      sessionsByType: newSessionsByType,
      highSqsSessionCount: newHighSqsCount,
      justRightStreak: newJustRightStreak,
      recentSessionSqs: newRecentSqs,
      statHistory: newStatHistory,
      sqsHistory: newSqsHistory,
      nightSessionCount: newNightSessionCount,
    }));
  } catch { /* ignore */ }

  return {
    leveledUp,
    newLevel,
    awardedXp: adjustedXpEarned,
    completionRatio,
  };
}

/**
 * Apply updated stats from a recalibration assessment.
 * Takes whichever is higher between current and new stats (never regresses).
 */
export function applyCalibrationUpdate(
  newStats: { strength: number; speed: number; stamina: number; discipline: number },
): void {
  const current = readProgression();
  const updatedStats = {
    strength:   Math.max(current.stats.strength, newStats.strength),
    speed:      Math.max(current.stats.speed, newStats.speed),
    stamina:    Math.max(current.stats.stamina, newStats.stamina),
    discipline: Math.max(current.stats.discipline, newStats.discipline),
  };
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...current,
      stats: updatedStats,
      lastCalibrationDate: new Date().toISOString(),
    }));
  } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('progression_state')
      .update({
        strength: updatedStats.strength,
        speed: updatedStats.speed,
        stamina: updatedStats.stamina,
        discipline: updatedStats.discipline,
        last_calibration_date: new Date().toISOString(),
      })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });
}

// ── Mission Progress ──

export type MissionProgressMap = Record<string, number>;

export interface MissionProgressState {
  progress: MissionProgressMap;
  dailyKey: string | null;
  weeklyKey: string | null;
}

function padMissionDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

export function getLocalMissionDayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${padMissionDatePart(now.getMonth() + 1)}-${padMissionDatePart(now.getDate())}`;
}

export function getLocalMissionWeekKey(now: Date = new Date()): string {
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  const day = weekStart.getDay();
  const diffToMonday = (day + 6) % 7;
  weekStart.setDate(weekStart.getDate() - diffToMonday);
  return getLocalMissionDayKey(weekStart);
}

const DEFAULT_MISSION_PROGRESS_STATE = (): MissionProgressState => ({
  progress: {},
  dailyKey: getLocalMissionDayKey(),
  weeklyKey: getLocalMissionWeekKey(),
});

export function readMissionProgressState(): MissionProgressState {
  try {
    const raw = localStorage.getItem(KEY_MISSION_PROGRESS);
    if (raw) {
      const parsed = JSON.parse(raw) as MissionProgressState | MissionProgressMap;
      if (
        parsed
        && typeof parsed === 'object'
        && 'progress' in parsed
      ) {
        const state = parsed as Partial<MissionProgressState>;
        return {
          progress: state.progress ?? {},
          dailyKey: state.dailyKey ?? null,
          weeklyKey: state.weeklyKey ?? null,
        };
      }

      return {
        progress: parsed as MissionProgressMap,
        dailyKey: null,
        weeklyKey: null,
      };
    }
  } catch { /* ignore */ }

  return DEFAULT_MISSION_PROGRESS_STATE();
}

export function readMissionProgress(): MissionProgressMap {
  return readMissionProgressState().progress;
}

export function writeMissionProgressState(state: MissionProgressState): void {
  try {
    localStorage.setItem(KEY_MISSION_PROGRESS, JSON.stringify(state));
  } catch { /* ignore */ }
}

export function writeMissionProgress(map: MissionProgressMap): void {
  const current = readMissionProgressState();
  writeMissionProgressState({
    ...current,
    progress: map,
  });
}

export function resetMissionProgress(): void {
  try { localStorage.removeItem(KEY_MISSION_PROGRESS); } catch { /* ignore */ }
}

// -- Focus memory --

export type FocusMemoryMap = Partial<Record<SessionArchetype, SessionFocusTarget>>;

export function readFocusMemory(): FocusMemoryMap {
  try {
    const raw = localStorage.getItem(KEY_FOCUS_MEMORY);
    if (raw) return JSON.parse(raw) as FocusMemoryMap;
  } catch { /* ignore */ }
  return {};
}

export function rememberFocusSelection(target: SessionFocusTarget): FocusMemoryMap {
  const current = readFocusMemory();
  const next: FocusMemoryMap = { ...current, [target.archetype]: target };
  try { localStorage.setItem(KEY_FOCUS_MEMORY, JSON.stringify(next)); } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('focus_memory')
      .upsert({
        user_id: userId,
        archetype: target.archetype,
        focus_id: target.focusId,
        label: target.label,
        is_balanced: target.isBalanced,
        remembered_at: new Date().toISOString(),
      });

    if (error) {
      throw new Error(error.message);
    }
  });

  return next;
}

// ── Training Adaptation Profile ──

const DEFAULT_ADAPTATION: TrainingAdaptationProfile = {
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

export function readAdaptationProfile(): TrainingAdaptationProfile {
  try {
    const raw = localStorage.getItem(KEY_ADAPTATION);
    if (raw) return JSON.parse(raw) as TrainingAdaptationProfile;
  } catch { /* ignore */ }
  return { ...DEFAULT_ADAPTATION, nextSessionTuning: { ...DEFAULT_ADAPTATION.nextSessionTuning }, recentCompletionRatios: [], lastPrescribedWorkoutTypes: [] };
}

export function writeAdaptationProfileSnapshot(profile: TrainingAdaptationProfile): void {
  try {
    localStorage.setItem(KEY_ADAPTATION, JSON.stringify(profile));
  } catch {
    /* ignore */
  }
}

/**
 * Update the adaptation profile after a session completes.
 * Recomputes the next-session tuning hints based on the rolling difficulty signal window.
 */
export function persistAdaptationProfile(
  sessionFeedback: ('too-easy' | 'just-right' | 'too-hard')[],
  completionRatio: number,
  workoutType: WorkoutType,
): void {
  const current = readAdaptationProfile();

  // Accumulate feedback counts (rolling — not reset per session)
  const tooEasy = current.recentTooEasyCount + sessionFeedback.filter(f => f === 'too-easy').length;
  const justRight = current.recentJustRightCount + sessionFeedback.filter(f => f === 'just-right').length;
  const tooHard = current.recentTooHardCount + sessionFeedback.filter(f => f === 'too-hard').length;

  // Keep last 5 completion ratios
  const ratios = [...current.recentCompletionRatios, completionRatio].slice(-5);

  // Keep last 5 workout types
  const types = [...current.lastPrescribedWorkoutTypes, workoutType].slice(-5) as WorkoutType[];

  // Compute tuning hints from the rolling window
  const totalFb = tooEasy + justRight + tooHard;
  let repMultiplier = 1.0;
  let setReduction = 0;
  let preferSafer = false;
  let intensityNote = '';

  if (totalFb > 0) {
    const hardRatio = tooHard / totalFb;
    const easyRatio = tooEasy / totalFb;

    // Conservative v5 adaptation rules:
    // Repeated too-hard lowers intensity progressively
    if (hardRatio > 0.6) {
      repMultiplier = 0.80;
      setReduction = -1;
      preferSafer = true;
      intensityNote = `Intensity reduced (${Math.round(hardRatio * 100)}% too-hard feedback — significant reduction applied).`;
    } else if (hardRatio > 0.4) {
      repMultiplier = 0.88;
      preferSafer = true;
      intensityNote = `Volume reduced — ${tooHard} too-hard ratings in recent sessions.`;
    } else if (hardRatio > 0.25) {
      repMultiplier = 0.94;
      intensityNote = 'Slight volume reduction — some difficulty feedback recorded.';
    // Repeated too-easy raises volume slightly (conservative: only if completion is solid)
    } else if (easyRatio > 0.6) {
      repMultiplier = 1.15;
      intensityNote = `Volume increased — ${tooEasy} too-easy ratings suggest progression is ready.`;
    } else if (easyRatio > 0.4) {
      repMultiplier = 1.08;
      intensityNote = 'Moderate volume increase — trending easy consistently.';
    } else if (easyRatio > 0.2) {
      repMultiplier = 1.04;
      intensityNote = 'Slight volume increase — trending easy.';
    } else {
      intensityNote = `Intensity calibrated — ${justRight} just-right ratings. Stable output.`;
    }
  }

  // Conservative fallback: if recent completion is low, cap upward tuning
  const avgCompletion = ratios.length > 0 ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 1;
  if (avgCompletion < 0.6 && repMultiplier > 1.0) {
    repMultiplier = 1.0;
    intensityNote = 'Holding intensity — recent completion rate is low.';
  }

  try {
    localStorage.setItem(KEY_ADAPTATION, JSON.stringify({
      recentTooEasyCount: tooEasy,
      recentTooHardCount: tooHard,
      recentJustRightCount: justRight,
      recentCompletionRatios: ratios,
      lastPrescribedWorkoutTypes: types,
      nextSessionTuning: { repMultiplier, setReduction, preferSaferAlternatives: preferSafer, intensityNote },
    }));
  } catch { /* ignore */ }
}

// ── Pause Tracking ──

export interface PauseTrackingState {
  /** Total accumulated pause duration in seconds for the current session */
  totalPauseDurationSeconds: number;
  /** ISO timestamp when the current pause started; null if not paused */
  pauseStartedAt: string | null;
  /** Number of pauses taken in the current session */
  pauseCount: number;
}

export function readPauseTracking(): PauseTrackingState {
  try {
    const raw = localStorage.getItem(KEY_PAUSE_TRACKING);
    if (raw) return JSON.parse(raw) as PauseTrackingState;
  } catch { /* ignore */ }
  return { totalPauseDurationSeconds: 0, pauseStartedAt: null, pauseCount: 0 };
}

export function writePauseTracking(state: PauseTrackingState): void {
  try { localStorage.setItem(KEY_PAUSE_TRACKING, JSON.stringify(state)); } catch { /* ignore */ }
}

export function resetPauseTracking(): void {
  try { localStorage.removeItem(KEY_PAUSE_TRACKING); } catch { /* ignore */ }
}

// \u2500\u2500 Weight Log \u2500\u2500

export interface WeightLogEntry {
  exerciseName: string;
  weightKg: number;
  /** how many sets were done at this weight */
  setCount: number;
  loggedAt: string; // ISO
}

/** Weight log keyed by normalized exercise name (last logged entry per exercise) */
export type WeightLog = Record<string, WeightLogEntry>;

export function readWeightLog(): WeightLog {
  try {
    const raw = localStorage.getItem(KEY_WEIGHT_LOG);
    if (raw) return JSON.parse(raw) as WeightLog;
  } catch { /* ignore */ }
  return {};
}

/**
 * Log the weight used for an exercise.
 * Overwrites the previous entry for the same exercise (we keep only latest).
 */
export function logWeightForExercise(
  exerciseName: string,
  weightKg: number,
  setCount = 1,
): void {
  const log = readWeightLog();
  const key = exerciseName.toLowerCase().replace(/\s+/g, '-');
  const loggedAt = new Date().toISOString();
  log[key] = { exerciseName, weightKg, setCount, loggedAt };
  try { localStorage.setItem(KEY_WEIGHT_LOG, JSON.stringify(log)); } catch { /* ignore */ }

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('weight_logs')
      .insert({
        user_id: userId,
        exercise_name: exerciseName,
        weight_kg: weightKg,
        set_count: setCount,
        logged_at: loggedAt,
      });

    if (error) {
      throw new Error(error.message);
    }
  });
}

/**
 * Retrieve the last logged weight entry for an exercise, or null if never logged.
 */
export function getLastWeightForExercise(exerciseName: string): WeightLogEntry | null {
  const log = readWeightLog();
  const key = exerciseName.toLowerCase().replace(/\s+/g, '-');
  return log[key] ?? null;
}

// \u2500\u2500 Sleep Data \u2500\u2500

export interface SleepEntry {
  /** Hours slept as reported by user (null = not provided) */
  hoursSlept: number | null;
  loggedAt: string; // ISO
}

export function readLastSleep(): SleepEntry | null {
  try {
    const raw = localStorage.getItem(KEY_SLEEP);
    if (raw) return JSON.parse(raw) as SleepEntry;
  } catch { /* ignore */ }
  return null;
}

export function writeLastSleepState(entry: SleepEntry | null): void {
  try {
    if (!entry) {
      localStorage.removeItem(KEY_SLEEP);
      return;
    }
    localStorage.setItem(KEY_SLEEP, JSON.stringify(entry));
  } catch {
    /* ignore */
  }
}

export function logSleep(hoursSlept: number): void {
  const entry: SleepEntry = { hoursSlept, loggedAt: new Date().toISOString() };
  writeLastSleepState(entry);
  const progression = readProgression();
  const endedAt = new Date().toISOString();
  const startedAt = new Date(Date.now() - hoursSlept * 60 * 60 * 1000).toISOString();
  const sleepSession: SleepSession = {
    startedAt,
    endedAt,
    durationMinutes: Math.round(hoursSlept * 60),
    source: 'manual',
  };
  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify({
      ...progression,
      sleepSessions: [...(progression.sleepSessions ?? []), sleepSession].slice(-30),
    }));
  } catch { /* ignore */ }
}

/**
 * Compute the sleep modifier for fatigue decay.
 * Per GDD v5: 7\u20139h \u21921.3, 5\u20136h \u21921.0, <5h \u21920.5, null/irregular \u21921.0
 */
export function computeSleepModifier(sleepEntry: SleepEntry | null): number {
  if (!sleepEntry || sleepEntry.hoursSlept === null) return 1.0;
  // Only apply if logged within the last 24 hours
  const ageHours = (Date.now() - new Date(sleepEntry.loggedAt).getTime()) / (1000 * 3600);
  if (ageHours > 24) return 1.0;
  const h = sleepEntry.hoursSlept;
  if (h >= 7 && h <= 9) return 1.3;
  if (h >= 5) return 1.0;
  return 0.5;
}

/**
 * Compute the streak modifier for fatigue decay.
 * Per GDD v5: 0\u20136 days \u21920.8, 7\u201329 \u21921.0, 30\u201359 \u21921.15, 60+ \u21921.3
 */
export function computeStreakModifier(streakDays: number): number {
  if (streakDays >= 60) return 1.3;
  if (streakDays >= 30) return 1.15;
  if (streakDays >= 7)  return 1.0;
  return 0.8;
}

// \u2500\u2500 Training Debt \u2500\u2500

export interface TrainingDebtState {
  /**
   * True when the player has missed 3+ prescribed sessions in the last 7 days
   * without logging rest days. Reduces next session starting intensity.
   */
  isInDebt: boolean;
  /** How many days in the last 7 have no session or rest-day record */
  emptyDays: number;
  /**
   * Fractional intensity reduction to apply (0 = no reduction, 0.20 = \u221220%).
   * Applied by prescription engine to starting session volume.
   */
  intensityReduction: number;
}

/**
 * Compute training debt from recent session history.
 * Uses last session date and streak to infer missed days.
 */
export function computeTrainingDebt(
  lastSessionDate: string | null,
  streakDays: number,
): TrainingDebtState {
  if (!lastSessionDate) {
    return { isInDebt: false, emptyDays: 0, intensityReduction: 0 };
  }
  const daysSinceLast = Math.floor(
    (Date.now() - new Date(lastSessionDate).getTime()) / (1000 * 3600 * 24),
  );
  // If streak is intact (0–1 days gap) or last session was recent, no debt
  if (daysSinceLast <= 1 || streakDays >= 3) {
    return { isInDebt: false, emptyDays: daysSinceLast, intensityReduction: 0 };
  }
  // Mild debt: 2–3 days gap
  if (daysSinceLast <= 3) {
    return { isInDebt: false, emptyDays: daysSinceLast, intensityReduction: 0.05 };
  }
  // Moderate debt: 4–6 days gap without streak
  if (daysSinceLast <= 6) {
    return { isInDebt: true, emptyDays: daysSinceLast, intensityReduction: 0.10 };
  }
  // Severe debt: 7+ days (triggers Return Protocol instead, but we still signal high debt)
  return { isInDebt: true, emptyDays: daysSinceLast, intensityReduction: 0.20 };
}

// ── Trust Badge State ─────────────────────────────────────

const TRUST_BADGE_KEY = 'sysfit-trust-badge';

export interface TrustBadgeState {
  tier: TrustBadgeTier;
  motionSensorsEnabled: boolean;
  gpsEnabled: boolean;
  smartwatchConnected: boolean;
  /** ISO timestamp of last permission update */
  lastUpdated: string | null;
}

const DEFAULT_TRUST_BADGE: TrustBadgeState = {
  tier: 'none',
  motionSensorsEnabled: false,
  gpsEnabled: false,
  smartwatchConnected: false,
  lastUpdated: null,
};

export function readTrustBadge(): TrustBadgeState {
  try {
    const raw = localStorage.getItem(TRUST_BADGE_KEY);
    if (!raw) return { ...DEFAULT_TRUST_BADGE };
    return { ...DEFAULT_TRUST_BADGE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_TRUST_BADGE };
  }
}

export function writeTrustBadge(state: Partial<TrustBadgeState>): TrustBadgeState {
  const current = readTrustBadge();
  const updated: TrustBadgeState = { ...current, ...state, lastUpdated: new Date().toISOString() };
  // Derive tier from permissions
  if (updated.smartwatchConnected && updated.motionSensorsEnabled && updated.gpsEnabled) {
    updated.tier = 'gold';
  } else if (updated.motionSensorsEnabled && updated.gpsEnabled) {
    updated.tier = 'silver';
  } else if (updated.motionSensorsEnabled || updated.gpsEnabled) {
    updated.tier = 'bronze';
  } else {
    updated.tier = 'none';
  }
  localStorage.setItem(TRUST_BADGE_KEY, JSON.stringify(updated));

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('trust_badge_state')
      .update({
        tier: updated.tier,
        motion_sensors_enabled: updated.motionSensorsEnabled,
        gps_enabled: updated.gpsEnabled,
        smartwatch_connected: updated.smartwatchConnected,
        last_updated: updated.lastUpdated,
      })
      .eq('user_id', userId);

    if (error) {
      throw new Error(error.message);
    }
  });

  return updated;
}

/**
 * Derive the minimum trust badge required for a rank gate.
 * Matches GDD v5 rank-gated trust requirements.
 */
export function requiredTrustForRankGate(targetRank: string): TrustBadgeTier {
  switch (targetRank) {
    case 'D': return 'none';
    case 'C': return 'none';
    case 'B': return 'bronze';
    case 'A': return 'silver';
    case 'S': return 'silver';
    case 'SS': return 'gold';
    case 'SSS': return 'gold';
    case 'Monarch': return 'gold';
    default: return 'none';
  }
}

/**
 * Check if current trust badge meets the rank-gate requirement.
 */
export function trustBadgeMeetsRequirement(current: TrustBadgeTier, required: TrustBadgeTier): boolean {
  const ORDER: TrustBadgeTier[] = ['none', 'bronze', 'silver', 'gold'];
  return ORDER.indexOf(current) >= ORDER.indexOf(required);
}

// ── Movement Restrictions (Injury Mode) ──────────────────────────────────────

const INJURY_KEY = 'sysfit-injury-restrictions';

export function readActiveRestrictions(): MovementRestriction[] {
  try {
    const raw = localStorage.getItem(INJURY_KEY);
    if (!raw) return [];
    const list: MovementRestriction[] = JSON.parse(raw);
    // Auto-expire restrictions older than 14 days
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return list.filter(r => new Date(r.reportedAt).getTime() > cutoff);
  } catch {
    return [];
  }
}

export function persistRestriction(area: InjuryArea): MovementRestriction {
  const restriction: MovementRestriction = {
    area,
    description: INJURY_DESCRIPTIONS[area] ?? `${area} restriction active`,
    reportedAt: new Date().toISOString(),
  };
  const current = readActiveRestrictions().filter(r => r.area !== area);
  localStorage.setItem(INJURY_KEY, JSON.stringify([...current, restriction]));

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error: clearError } = await supabase
      .from('movement_restrictions')
      .update({ cleared_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('area', area)
      .is('cleared_at', null);

    if (clearError) {
      throw new Error(clearError.message);
    }

    const { error: insertError } = await supabase
      .from('movement_restrictions')
      .insert({
        user_id: userId,
        area,
        description: restriction.description,
        reported_at: restriction.reportedAt,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }
  });

  return restriction;
}

export function clearRestriction(area: InjuryArea): void {
  const current = readActiveRestrictions().filter(r => r.area !== area);
  localStorage.setItem(INJURY_KEY, JSON.stringify(current));

  runSupabaseCompatibilityWrite(async ({ userId, supabase }) => {
    const { error } = await supabase
      .from('movement_restrictions')
      .update({ cleared_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('area', area)
      .is('cleared_at', null);

    if (error) {
      throw new Error(error.message);
    }
  });
}

const INJURY_DESCRIPTIONS: Record<InjuryArea, string> = {
  'upper-body': 'Upper body restricted — pressing and pulling movements replaced with lower-body and core alternatives',
  'lower-body': 'Lower body restricted — squats and lunges replaced with upper-body and seated alternatives',
  'core-back':  'Core/back restricted — spinal loading exercises replaced with standing and low-impact alternatives',
  'general-fatigue': 'General fatigue — all high-impact exercises replaced with recovery alternatives',
};

/**
 * Map an exercise to its safe substitute given active restrictions.
 * Returns { substitute, restricted: true } if the exercise conflicts with an active restriction.
 * Returns { substitute: original, restricted: false } if no conflict.
 */
export function getSafeSubstituteForRestrictions(
  exerciseName: string,
  restrictions: MovementRestriction[],
): { substituteName: string; restricted: boolean; reason?: string } {
  const areas = restrictions.map(r => r.area);

  const upper = [
    'Push-ups', 'Incline push-ups', 'Knee push-ups', 'Dumbbell bench press',
    'Floor press', 'Overhead press', 'Arnold press (lighter)', 'Pike push-ups',
    'Dumbbell rows', 'Resistance band rows', 'Inverted rows', 'Band-assisted rows',
    'Tricep dips', 'Tricep push-downs (band)', 'Diamond push-ups', 'Chin-up negatives',
    'Superman holds',
  ];
  const lower = [
    'Bodyweight squats', 'Goblet squats', 'Wall sit', 'Split squats', 'Reverse lunges',
    'Step-ups', 'Romanian deadlifts', 'Good mornings (bodyweight)', 'Single-leg deadlifts',
    'Glute bridges', 'Hip thrusts (floor)', 'Donkey kicks', 'Calf raises',
    'Seated calf raises', 'Single-leg calf raises',
  ];
  const coreLoaded = [
    'Plank', 'Dead bug', 'Dead bugs', 'Bird dog', 'Bird dogs', 'Mountain climbers',
    'Bicycle crunches', 'Leg raises', 'Hollow body hold',
  ];
  const highImpact = ['Burpees', 'Plyo jumps', 'Box jumps', 'Run intervals', 'High knees'];

  const SUBSTITUTES: Partial<Record<string, string>> = {
    // Upper restricted → replace with lower/core
    'Push-ups': 'Bodyweight squats',
    'Dumbbell rows': 'Glute bridges',
    'Overhead press': 'Goblet squats',
    'Tricep dips': 'Dead bugs',
    // Lower restricted → replace with upper/core
    'Bodyweight squats': 'Push-ups',
    'Reverse lunges': 'Dumbbell rows',
    'Romanian deadlifts': 'Dead bugs',
    'Glute bridges': 'Superman holds',
    // Core/back restricted → no spinal loading
    'Plank': 'Cat-cow stretch',
    'Dead bugs': 'Standing march',
    'Mountain climbers': 'High knees',
    // High impact restricted (general fatigue)
    'Burpees': 'Bodyweight squats',
    'Plyo jumps': 'Step-ups',
    'Run intervals': 'Walk intervals',
  };

  let reason: string | undefined;

  if (areas.includes('upper-body') && upper.includes(exerciseName)) {
    reason = 'Upper body restricted';
    return { substituteName: SUBSTITUTES[exerciseName] ?? 'Glute bridges', restricted: true, reason };
  }
  if (areas.includes('lower-body') && lower.includes(exerciseName)) {
    reason = 'Lower body restricted';
    return { substituteName: SUBSTITUTES[exerciseName] ?? 'Push-ups', restricted: true, reason };
  }
  if (areas.includes('core-back') && coreLoaded.includes(exerciseName)) {
    reason = 'Core/back restricted';
    return { substituteName: SUBSTITUTES[exerciseName] ?? 'Cat-cow stretch', restricted: true, reason };
  }
  if (areas.includes('general-fatigue') && highImpact.includes(exerciseName)) {
    reason = 'General fatigue — high impact avoided';
    return { substituteName: SUBSTITUTES[exerciseName] ?? 'Bodyweight squats', restricted: true, reason };
  }

  return { substituteName: exerciseName, restricted: false };
}

const PROFILE_DISPLAY_KEY = 'sysfit-profile-display';

export interface LocalCompatibilitySnapshotInput {
  name: string;
  rank: Rank;
  level?: number;
  xp?: number;
  stats: PersistedProgression['stats'];
  streakDays?: number;
  coins?: number;
  pendingCalibration?: boolean;
  hasSeenFocusUnlockNotification?: boolean;
  unlockedTitleModifiers?: string[];
  equippedTitleModifier?: string | null;
  ownedEquipmentItemIds?: EquipmentItemId[];
  preferredMissionLoadoutItemIds?: EquipmentItemId[];
  fatigueValue?: number;
  restrictions?: MovementRestriction[];
  trustBadge?: TrustBadgeState | null;
  lastSleep?: SleepEntry | null;
  adaptation?: TrainingAdaptationProfile | null;
  focusMemory?: FocusMemoryMap;
  weightLog?: WeightLog;
}

export function resetLocalCompatibilityState(): void {
  const keys = [
    KEY_FEEDBACK,
    KEY_FATIGUE,
    KEY_PROGRESSION,
    KEY_MISSION_PROGRESS,
    KEY_ADAPTATION,
    KEY_PAUSE_TRACKING,
    KEY_WEIGHT_LOG,
    KEY_SLEEP,
    KEY_FOCUS_MEMORY,
    KEY_FEED_POSTS,
    KEY_FEED_COMMENTS,
    TRUST_BADGE_KEY,
    INJURY_KEY,
    PROFILE_DISPLAY_KEY,
  ];

  keys.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore cache reset failures in the compatibility bridge.
    }
  });
}

export function hydrateLocalCompatibilityState(input: LocalCompatibilitySnapshotInput): void {
  resetLocalCompatibilityState();

  const nowIso = new Date().toISOString();
  const ownedEquipmentItemIds = normalizeOwnedEquipmentItemIds(
    input.ownedEquipmentItemIds ?? DEFAULT_EQUIPMENT_INVENTORY.ownedEquipmentItemIds,
  );
  const preferredMissionLoadoutItemIds = normalizeMissionLoadoutItemIds(
    ownedEquipmentItemIds,
    input.preferredMissionLoadoutItemIds ?? DEFAULT_EQUIPMENT_INVENTORY.preferredMissionLoadoutItemIds,
  );

  const progression: PersistedProgression = {
    ...DEFAULT_PROGRESSION,
    rank: input.rank,
    level: input.level ?? DEFAULT_PROGRESSION.level,
    xp: input.xp ?? DEFAULT_PROGRESSION.xp,
    stats: { ...input.stats },
    streakDays: input.streakDays ?? DEFAULT_PROGRESSION.streakDays,
    coins: input.coins ?? 0,
    pendingCalibration: input.pendingCalibration ?? false,
    hasSeenFocusUnlockNotification: input.hasSeenFocusUnlockNotification ?? false,
    unlockedTitleModifiers: input.unlockedTitleModifiers ?? [],
    equippedTitleModifier: input.equippedTitleModifier ?? null,
    ownedEquipmentItemIds,
    preferredMissionLoadoutItemIds,
  };

  const fatigue: PersistedFatigue = {
    value: input.fatigueValue ?? 10,
    lastSessionAt: null,
  };

  const trustBadgeState: TrustBadgeState = input.trustBadge
    ? {
        ...DEFAULT_TRUST_BADGE,
        ...input.trustBadge,
        lastUpdated: input.trustBadge.lastUpdated ?? nowIso,
      }
    : {
        ...DEFAULT_TRUST_BADGE,
        lastUpdated: nowIso,
      };

  const restrictions = input.restrictions ?? [];

  try {
    localStorage.setItem(KEY_PROGRESSION, JSON.stringify(progression));
    localStorage.setItem(KEY_FATIGUE, JSON.stringify(fatigue));
    localStorage.setItem(KEY_MISSION_PROGRESS, JSON.stringify(DEFAULT_MISSION_PROGRESS_STATE()));
    localStorage.setItem(KEY_ADAPTATION, JSON.stringify(input.adaptation ?? DEFAULT_ADAPTATION));
    localStorage.setItem(KEY_PAUSE_TRACKING, JSON.stringify({ totalPauseDurationSeconds: 0, pauseStartedAt: null, pauseCount: 0 }));
    localStorage.setItem(KEY_WEIGHT_LOG, JSON.stringify(input.weightLog ?? {}));
    localStorage.setItem(KEY_FOCUS_MEMORY, JSON.stringify(input.focusMemory ?? {}));
    localStorage.setItem(KEY_FEED_POSTS, JSON.stringify([]));
    localStorage.setItem(KEY_FEED_COMMENTS, JSON.stringify([]));
    localStorage.setItem(TRUST_BADGE_KEY, JSON.stringify(trustBadgeState));
    localStorage.setItem(INJURY_KEY, JSON.stringify(restrictions));
    localStorage.setItem(PROFILE_DISPLAY_KEY, JSON.stringify({ name: input.name }));
    if (input.lastSleep) {
      localStorage.setItem(KEY_SLEEP, JSON.stringify(input.lastSleep));
    }
  } catch {
    // Ignore cache hydration failures in the compatibility bridge.
  }
}
