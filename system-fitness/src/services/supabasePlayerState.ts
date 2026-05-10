import type { User } from '@supabase/supabase-js';
import type { AssessmentResult, BodyProfile, EquipmentItemId, FitnessGoal, MovementRestriction, Rank, TrainingAdaptationProfile, UserProfile, WorkoutType } from '../domain/types';
import { DEFAULT_EQUIPMENT_INVENTORY, normalizeMissionLoadoutItemIds, normalizeOwnedEquipmentItemIds } from '../lib/equipmentCatalog';
import { applyPassiveFatigueRecovery } from '../lib/fatigueRecovery';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import {
  hydrateLocalCompatibilityState,
  resetLocalCompatibilityState,
  type FocusMemoryMap,
  type TrustBadgeState,
  type WeightLog,
} from './sessionPersistence';

type ProfileRow = {
  id: string;
  name: string;
  age: number;
  sex: string;
  height_cm: number;
  weight_kg: number;
  fitness_goal: string;
  body_profile: string;
  onboarding_completed_at: string | null;
  has_seen_s_rank_preview: boolean | null;
  bio: string | null;
  pronoun: string | null;
  preferred_focus: string | null;
  avatar_url: string | null;
  display_mode: string | null;
  created_at: string;
};

type ProgressionStateRow = {
  rank: string;
  level: number;
  xp: number;
  strength: number;
  speed: number;
  stamina: number;
  discipline: number;
  streak_days: number;
  coins: number;
  pending_calibration: boolean;
  has_seen_focus_unlock_notification: boolean;
  unlocked_title_modifiers: unknown;
  equipped_title_modifier: string | null;
};

type FatigueStateRow = {
  fatigue_value: number;
  fatigue_state: 'fresh' | 'active' | 'strained' | 'overloaded';
  recovery_speed: 'slow' | 'normal' | 'fast';
  last_session_at: string | null;
  updated_at: string;
};

type EquipmentOwnershipRow = {
  equipment_item_id: string;
};

type EquipmentLoadoutRow = {
  equipment_item_id: string;
  sort_order: number;
};

type MovementRestrictionRow = {
  area: MovementRestriction['area'];
  description: string;
  reported_at: string;
  cleared_at: string | null;
};

type TrustBadgeRow = {
  tier: TrustBadgeState['tier'];
  motion_sensors_enabled: boolean;
  gps_enabled: boolean;
  smartwatch_connected: boolean;
  last_updated: string | null;
};

type SleepSessionRow = {
  duration_minutes: number;
  ended_at: string;
};

type AdaptationProfileRow = {
  recent_too_easy_count: number;
  recent_too_hard_count: number;
  recent_just_right_count: number;
  recent_completion_ratios: unknown;
  last_prescribed_workout_types: unknown;
  next_session_tuning: unknown;
};

type FocusMemoryRow = {
  archetype: WorkoutType;
  focus_id: string;
  label: string;
  is_balanced: boolean;
};

type WeightLogRow = {
  exercise_name: string;
  weight_kg: number;
  set_count: number;
  logged_at: string;
};

export interface CompleteSupabaseOnboardingInput {
  userId: string;
  name: string;
  age: number;
  sex: UserProfile['sex'];
  heightCm: number;
  weightKg: number;
  fitnessGoal: FitnessGoal;
  assessmentResult: AssessmentResult;
  restrictions: MovementRestriction[];
  trustBadge?: TrustBadgeState | null;
}

function normalizeSex(value: unknown): UserProfile['sex'] {
  return value === 'male' || value === 'female' || value === 'other' ? value : 'other';
}

function normalizeFitnessGoal(value: unknown): FitnessGoal {
  return value === 'strength' || value === 'endurance' || value === 'weight-loss' || value === 'general'
    ? value
    : 'general';
}

function normalizePronoun(value: unknown): UserProfile['pronoun'] {
  return value === 'he/him' || value === 'she/her' || value === 'they/them'
    ? value
    : undefined;
}

function normalizeBodyProfile(value: unknown): BodyProfile {
  return value === 'light' || value === 'lean' || value === 'balanced' || value === 'heavy' || value === 'strong'
    ? value
    : 'balanced';
}

function normalizeRank(value: unknown): Rank {
  return value === 'E' || value === 'D' || value === 'C' || value === 'B' || value === 'A'
    || value === 'S' || value === 'SS' || value === 'SSS' || value === 'Monarch'
    ? value
    : 'E';
}

function normalizeWorkoutTypes(value: unknown): WorkoutType[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is WorkoutType =>
    entry === 'upper-body'
    || entry === 'lower-body'
    || entry === 'full-body'
    || entry === 'core-stability'
    || entry === 'cardio-endurance'
    || entry === 'mobility-recovery',
  );
}

function normalizeCompletionRatios(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => (typeof entry === 'number' ? entry : Number(entry)))
    .filter((entry) => Number.isFinite(entry))
    .map((entry) => Math.max(0, Math.min(1, entry)));
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function normalizeNextSessionTuning(
  value: unknown,
): TrainingAdaptationProfile['nextSessionTuning'] {
  if (!value || typeof value !== 'object') {
    return {
      repMultiplier: 1.0,
      setReduction: 0,
      preferSaferAlternatives: false,
      intensityNote: '',
    };
  }

  const candidate = value as Record<string, unknown>;
  return {
    repMultiplier: typeof candidate.repMultiplier === 'number' ? candidate.repMultiplier : 1.0,
    setReduction: typeof candidate.setReduction === 'number' ? candidate.setReduction : 0,
    preferSaferAlternatives: candidate.preferSaferAlternatives === true,
    intensityNote: typeof candidate.intensityNote === 'string' ? candidate.intensityNote : '',
  };
}

function normalizeAdaptationProfile(value: AdaptationProfileRow | null | undefined): TrainingAdaptationProfile | null {
  if (!value) return null;
  return {
    recentTooEasyCount: value.recent_too_easy_count,
    recentTooHardCount: value.recent_too_hard_count,
    recentJustRightCount: value.recent_just_right_count,
    recentCompletionRatios: normalizeCompletionRatios(value.recent_completion_ratios),
    lastPrescribedWorkoutTypes: normalizeWorkoutTypes(value.last_prescribed_workout_types),
    nextSessionTuning: normalizeNextSessionTuning(value.next_session_tuning),
  };
}

function getDisplayName(user: User): string {
  const metadataName = [
    user.user_metadata?.full_name,
    user.user_metadata?.name,
    user.user_metadata?.user_name,
    user.user_metadata?.preferred_username,
  ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);

  if (metadataName) {
    return metadataName.trim();
  }

  if (typeof user.email === 'string' && user.email.includes('@')) {
    return user.email.split('@')[0];
  }

  return 'Hunter';
}

function mapMetadataUser(user: User): UserProfile {
  return {
    id: user.id,
    name: getDisplayName(user),
    age: typeof user.user_metadata?.age === 'number' ? user.user_metadata.age : 0,
    sex: normalizeSex(user.user_metadata?.sex),
    heightCm: typeof user.user_metadata?.height_cm === 'number' ? user.user_metadata.height_cm : 0,
    weightKg: typeof user.user_metadata?.weight_kg === 'number' ? user.user_metadata.weight_kg : 0,
    fitnessGoal: normalizeFitnessGoal(user.user_metadata?.fitness_goal),
    bodyProfile: normalizeBodyProfile(user.user_metadata?.body_profile),
    createdAt: user.created_at,
    onboardingComplete: user.user_metadata?.onboarding_complete === true,
  };
}

function mapProfileRowToUser(user: User, profile: ProfileRow): UserProfile {
  return {
    id: user.id,
    name: profile.name?.trim() || getDisplayName(user),
    age: profile.age,
    sex: normalizeSex(profile.sex),
    heightCm: profile.height_cm,
    weightKg: Number(profile.weight_kg),
    bio: profile.bio ?? undefined,
    pronoun: normalizePronoun(profile.pronoun),
    preferredFocus: normalizeFitnessGoal(profile.preferred_focus),
    fitnessGoal: normalizeFitnessGoal(profile.fitness_goal),
    bodyProfile: normalizeBodyProfile(profile.body_profile),
    avatarUrl: profile.avatar_url ?? undefined,
    displayMode: profile.display_mode === 'avatar' ? 'avatar' : 'rank',
    createdAt: profile.created_at ?? user.created_at,
    onboardingComplete: Boolean(profile.onboarding_completed_at),
    hasSeenSRankPreview: Boolean(profile.has_seen_s_rank_preview),
  };
}

function deriveRecoverySpeed(recoveryEstimate: number): 'slow' | 'normal' | 'fast' {
  if (recoveryEstimate >= 67) return 'fast';
  if (recoveryEstimate <= 33) return 'slow';
  return 'normal';
}

export async function readSupabaseUserProfile(user: User): Promise<UserProfile> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, age, sex, height_cm, weight_kg, fitness_goal, body_profile, onboarding_completed_at, has_seen_s_rank_preview, bio, pronoun, preferred_focus, avatar_url, display_mode, created_at')
    .eq('id', user.id)
    .maybeSingle<ProfileRow>();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return mapMetadataUser(user);
  }

  return mapProfileRowToUser(user, data);
}

export async function syncSupabasePlayerCompatibilityState(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();

  const [
    profileResult,
    progressionResult,
    fatigueResult,
    adaptationResult,
    trustResult,
    ownershipResult,
    loadoutResult,
    restrictionsResult,
    sleepResult,
    focusMemoryResult,
    weightLogResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name, age, sex, height_cm, weight_kg, fitness_goal, body_profile, onboarding_completed_at, has_seen_s_rank_preview, bio, pronoun, preferred_focus, avatar_url, display_mode, created_at')
      .eq('id', userId)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('progression_state')
      .select('rank, level, xp, strength, speed, stamina, discipline, streak_days, coins, pending_calibration, has_seen_focus_unlock_notification, unlocked_title_modifiers, equipped_title_modifier')
      .eq('user_id', userId)
      .maybeSingle<ProgressionStateRow>(),
    supabase
      .from('fatigue_state')
      .select('fatigue_value, fatigue_state, recovery_speed, last_session_at, updated_at')
      .eq('user_id', userId)
      .maybeSingle<FatigueStateRow>(),
    supabase
      .from('adaptation_profile')
      .select('recent_too_easy_count, recent_too_hard_count, recent_just_right_count, recent_completion_ratios, last_prescribed_workout_types, next_session_tuning')
      .eq('user_id', userId)
      .maybeSingle<AdaptationProfileRow>(),
    supabase
      .from('trust_badge_state')
      .select('tier, motion_sensors_enabled, gps_enabled, smartwatch_connected, last_updated')
      .eq('user_id', userId)
      .maybeSingle<TrustBadgeRow>(),
    supabase
      .from('equipment_ownership')
      .select('equipment_item_id')
      .eq('user_id', userId)
      .returns<EquipmentOwnershipRow[]>(),
    supabase
      .from('equipment_loadouts')
      .select('equipment_item_id, sort_order')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .returns<EquipmentLoadoutRow[]>(),
    supabase
      .from('movement_restrictions')
      .select('area, description, reported_at, cleared_at')
      .eq('user_id', userId)
      .is('cleared_at', null)
      .returns<MovementRestrictionRow[]>(),
    supabase
      .from('sleep_sessions')
      .select('duration_minutes, ended_at')
      .eq('user_id', userId)
      .order('ended_at', { ascending: false })
      .limit(1)
      .returns<SleepSessionRow[]>(),
    supabase
      .from('focus_memory')
      .select('archetype, focus_id, label, is_balanced')
      .eq('user_id', userId)
      .returns<FocusMemoryRow[]>(),
    supabase
      .from('weight_logs')
      .select('exercise_name, weight_kg, set_count, logged_at')
      .eq('user_id', userId)
      .order('logged_at', { ascending: false })
      .limit(200)
      .returns<WeightLogRow[]>(),
  ]);

  const firstError = [
    profileResult.error,
    progressionResult.error,
    fatigueResult.error,
    adaptationResult.error,
    trustResult.error,
    ownershipResult.error,
    loadoutResult.error,
    restrictionsResult.error,
    sleepResult.error,
    focusMemoryResult.error,
    weightLogResult.error,
  ].find(Boolean);

  if (firstError) {
    throw new Error(firstError.message);
  }

  const profile = profileResult.data;
  const progression = progressionResult.data;

  if (!profile || !progression) {
    resetLocalCompatibilityState();
    return;
  }

  const ownedEquipmentItemIds = normalizeOwnedEquipmentItemIds(
    (ownershipResult.data ?? []).map((row) => row.equipment_item_id as EquipmentItemId),
  );
  const preferredMissionLoadoutItemIds = normalizeMissionLoadoutItemIds(
    ownedEquipmentItemIds,
    (loadoutResult.data ?? []).map((row) => row.equipment_item_id as EquipmentItemId),
  );

  const restrictions = (restrictionsResult.data ?? []).map((row) => ({
    area: row.area,
    description: row.description,
    reportedAt: row.reported_at,
  }));

  const trustBadge = trustResult.data
    ? {
        tier: trustResult.data.tier,
        motionSensorsEnabled: trustResult.data.motion_sensors_enabled,
        gpsEnabled: trustResult.data.gps_enabled,
        smartwatchConnected: trustResult.data.smartwatch_connected,
        lastUpdated: trustResult.data.last_updated,
      }
    : null;

  const latestSleep = (sleepResult.data ?? [])[0];
  const recoveredFatigue = fatigueResult.data ? applyPassiveFatigueRecovery(fatigueResult.data) : null;
  const adaptation = normalizeAdaptationProfile(adaptationResult.data);
  const focusMemory = (focusMemoryResult.data ?? []).reduce<FocusMemoryMap>((acc, row) => {
    acc[row.archetype] = {
      archetype: row.archetype,
      focusId: row.focus_id,
      label: row.label,
      isBalanced: row.is_balanced,
    };
    return acc;
  }, {});
  const weightLog = (weightLogResult.data ?? []).reduce<WeightLog>((acc, row) => {
    const key = row.exercise_name.toLowerCase().replace(/\s+/g, '-');
    if (acc[key]) return acc;
    acc[key] = {
      exerciseName: row.exercise_name,
      weightKg: row.weight_kg,
      setCount: row.set_count,
      loggedAt: row.logged_at,
    };
    return acc;
  }, {});

  hydrateLocalCompatibilityState({
    name: profile.name,
    rank: normalizeRank(progression.rank),
    level: progression.level,
    xp: progression.xp,
    stats: {
      strength: progression.strength,
      speed: progression.speed,
      stamina: progression.stamina,
      discipline: progression.discipline,
    },
    streakDays: progression.streak_days,
    coins: progression.coins,
    pendingCalibration: progression.pending_calibration,
    hasSeenFocusUnlockNotification: progression.has_seen_focus_unlock_notification,
    unlockedTitleModifiers: normalizeStringArray(progression.unlocked_title_modifiers),
    equippedTitleModifier: progression.equipped_title_modifier,
    ownedEquipmentItemIds,
    preferredMissionLoadoutItemIds,
    fatigueValue: recoveredFatigue?.fatigue_value ?? 10,
    restrictions,
    trustBadge,
    adaptation,
    focusMemory,
    weightLog,
    lastSleep: latestSleep
      ? {
          hoursSlept: Math.round((latestSleep.duration_minutes / 60) * 10) / 10,
          loggedAt: latestSleep.ended_at,
        }
      : null,
  });
}

export async function completeSupabaseOnboarding(input: CompleteSupabaseOnboardingInput): Promise<UserProfile> {
  const supabase = getSupabaseBrowserClient();
  const nowIso = new Date().toISOString();
  const bodyProfile = normalizeBodyProfile(input.assessmentResult.bodyProfile);
  const recoverySpeed = deriveRecoverySpeed(input.assessmentResult.recoveryEstimate);
  const starterOwnedEquipment = normalizeOwnedEquipmentItemIds(DEFAULT_EQUIPMENT_INVENTORY.ownedEquipmentItemIds);
  const starterLoadout = normalizeMissionLoadoutItemIds(
    starterOwnedEquipment,
    DEFAULT_EQUIPMENT_INVENTORY.preferredMissionLoadoutItemIds,
  );

  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      name: input.name.trim() || 'Hunter',
      age: input.age,
      sex: input.sex,
      height_cm: input.heightCm,
      weight_kg: input.weightKg,
      fitness_goal: input.fitnessGoal,
      body_profile: bodyProfile,
      onboarding_completed_at: nowIso,
    })
    .eq('id', input.userId)
    .select('id')
    .single();

  if (profileError) {
    throw new Error(profileError.message);
  }

  const { error: progressionError } = await supabase
    .from('progression_state')
    .update({
      rank: input.assessmentResult.assignedRank,
      level: 1,
      xp: 0,
      strength: input.assessmentResult.stats.strength,
      speed: input.assessmentResult.stats.speed,
      stamina: input.assessmentResult.stats.stamina,
      discipline: input.assessmentResult.stats.discipline,
      streak_days: 0,
      last_session_date: null,
      total_sessions_completed: 0,
      high_sqs_session_count: 0,
      just_right_streak: 0,
      night_session_count: 0,
      recent_session_sqs: [],
      sessions_by_type: {},
      stat_history: [],
      sqs_history: [],
      coins: 0,
      pending_calibration: false,
      has_interacted_with_clan: false,
      has_seen_focus_unlock_notification: false,
      last_calibration_date: nowIso,
      unlocked_title_modifiers: [],
      equipped_title_modifier: null,
      recent_heart_rate: null,
      session_locations: [],
      claimed_reward_ids: [],
    })
    .eq('user_id', input.userId)
    .select('user_id')
    .single();

  if (progressionError) {
    throw new Error(progressionError.message);
  }

  const { error: fatigueError } = await supabase
    .from('fatigue_state')
    .update({
      fatigue_value: 10,
      fatigue_state: 'fresh',
      recovery_speed: recoverySpeed,
      last_session_at: null,
      last_sleep_hours: null,
      last_sleep_quality: null,
    })
    .eq('user_id', input.userId)
    .select('user_id')
    .single();

  if (fatigueError) {
    throw new Error(fatigueError.message);
  }

  const trustBadge = input.trustBadge ?? null;
  const { error: trustError } = await supabase
    .from('trust_badge_state')
    .update({
      tier: trustBadge?.tier ?? 'none',
      motion_sensors_enabled: trustBadge?.motionSensorsEnabled ?? false,
      gps_enabled: trustBadge?.gpsEnabled ?? false,
      smartwatch_connected: trustBadge?.smartwatchConnected ?? false,
      last_updated: trustBadge?.lastUpdated ?? nowIso,
    })
    .eq('user_id', input.userId)
    .select('user_id')
    .single();

  if (trustError) {
    throw new Error(trustError.message);
  }

  const { error: deleteOwnershipError } = await supabase
    .from('equipment_ownership')
    .delete()
    .eq('user_id', input.userId);

  if (deleteOwnershipError) {
    throw new Error(deleteOwnershipError.message);
  }

  const { error: insertOwnershipError } = await supabase
    .from('equipment_ownership')
    .insert(
      starterOwnedEquipment.map((equipmentItemId) => ({
        user_id: input.userId,
        equipment_item_id: equipmentItemId,
      })),
    );

  if (insertOwnershipError) {
    throw new Error(insertOwnershipError.message);
  }

  const { error: deleteLoadoutError } = await supabase
    .from('equipment_loadouts')
    .delete()
    .eq('user_id', input.userId);

  if (deleteLoadoutError) {
    throw new Error(deleteLoadoutError.message);
  }

  const { error: insertLoadoutError } = await supabase
    .from('equipment_loadouts')
    .insert(
      starterLoadout.map((equipmentItemId, index) => ({
        user_id: input.userId,
        equipment_item_id: equipmentItemId,
        sort_order: index,
      })),
    );

  if (insertLoadoutError) {
    throw new Error(insertLoadoutError.message);
  }

  const { error: deleteRestrictionsError } = await supabase
    .from('movement_restrictions')
    .delete()
    .eq('user_id', input.userId);

  if (deleteRestrictionsError) {
    throw new Error(deleteRestrictionsError.message);
  }

  if (input.restrictions.length > 0) {
    const { error: insertRestrictionsError } = await supabase
      .from('movement_restrictions')
      .insert(
        input.restrictions.map((restriction) => ({
          user_id: input.userId,
          area: restriction.area,
          description: restriction.description,
          reported_at: restriction.reportedAt,
        })),
      );

    if (insertRestrictionsError) {
      throw new Error(insertRestrictionsError.message);
    }
  }

  const { error: authUpdateError } = await supabase.auth.updateUser({
    data: {
      full_name: input.name.trim() || 'Hunter',
      age: input.age,
      sex: input.sex,
      height_cm: input.heightCm,
      weight_kg: input.weightKg,
      fitness_goal: input.fitnessGoal,
      body_profile: bodyProfile,
      onboarding_complete: true,
    },
  });

  if (authUpdateError) {
    throw new Error(authUpdateError.message);
  }

  await syncSupabasePlayerCompatibilityState(input.userId);

  const { data: authUserResult, error: authUserError } = await supabase.auth.getUser();
  if (authUserError) {
    throw new Error(authUserError.message);
  }

  if (!authUserResult.user) {
    throw new Error('Onboarding completed but no authenticated user was returned.');
  }

  return readSupabaseUserProfile(authUserResult.user);
}

export async function applySupabaseCalibrationUpdate(
  userId: string,
  newStats: { strength: number; speed: number; stamina: number; discipline: number },
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc('complete_stat_calibration', {
    stat_payload: newStats,
  });

  if (error) {
    throw new Error(error.message);
  }

  await syncSupabasePlayerCompatibilityState(userId);
}

export async function promoteSupabaseRank(userId: string, targetRank: Rank): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc('promote_rank', {
    target_rank: targetRank,
  });

  if (error) {
    throw new Error(error.message);
  }

  await syncSupabasePlayerCompatibilityState(userId);
}

export async function markSRankPreviewSeen(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from('profiles')
    .update({ has_seen_s_rank_preview: true })
    .eq('id', userId);

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Update editable profile fields in Supabase.
 * Fields: name, height_cm, weight_kg, fitness_goal, bio, pronoun, preferred_focus.
 * Non-destructive: only provided fields are updated.
 */
export async function updateProfileFields(
  userId: string,
  fields: {
    name?: string;
    heightCm?: number;
    weightKg?: number;
    fitnessGoal?: string;
    bio?: string;
    pronoun?: string;
    preferredFocus?: string;
    avatarUrl?: string;
    displayMode?: 'rank' | 'avatar';
  },
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const supabase = getSupabaseBrowserClient();
  const updatePayload: Record<string, unknown> = {};

  if (fields.name !== undefined) updatePayload.name = fields.name.trim() || 'Hunter';
  if (fields.heightCm !== undefined) updatePayload.height_cm = fields.heightCm;
  if (fields.weightKg !== undefined) updatePayload.weight_kg = fields.weightKg;
  if (fields.fitnessGoal !== undefined) updatePayload.fitness_goal = fields.fitnessGoal;
  if (fields.bio !== undefined) updatePayload.bio = fields.bio;
  if (fields.pronoun !== undefined) updatePayload.pronoun = fields.pronoun;
  if (fields.preferredFocus !== undefined) updatePayload.preferred_focus = fields.preferredFocus;
  if (fields.avatarUrl !== undefined) updatePayload.avatar_url = fields.avatarUrl;
  if (fields.displayMode !== undefined) updatePayload.display_mode = fields.displayMode;

  if (Object.keys(updatePayload).length === 0) return;

  const { error } = await supabase
    .from('profiles')
    .update(updatePayload)
    .eq('id', userId);

  if (error) {
    console.error('[profile] updateProfileFields error:', error.message);
    throw new Error(error.message);
  }
}

/**
 * Upload avatar image to Supabase Storage and return the public URL.
 */
export async function uploadAvatar(
  userId: string,
  file: File,
): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${userId}/avatar.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: true, contentType: file.type });

  if (uploadError) {
    throw new Error(`Avatar upload failed: ${uploadError.message}`);
  }

  const { data: urlData } = supabase.storage
    .from('avatars')
    .getPublicUrl(filePath);

  // Append cache-buster so the browser shows the updated image
  return `${urlData.publicUrl}?t=${Date.now()}`;
}

export { mapMetadataUser as mapSupabaseMetadataUser };
