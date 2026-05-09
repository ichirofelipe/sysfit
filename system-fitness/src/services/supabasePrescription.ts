import type { PrescriptionEngine } from '../domain/contracts';
import type {
  TrainingAdaptationProfile,
  UserProfile,
  WorkoutType,
} from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import {
  buildWorkoutPrescriptionFromState,
  computeLiveScoreFromSignals,
  mockPrescriptionEngine,
} from './mockPrescription';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

const MOCK_DELAY = 200;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ProfileRow = {
  age: number;
  sex: string;
  height_cm: number;
  weight_kg: number;
};

type ProgressionStateRow = {
  strength: number;
  speed: number;
  stamina: number;
  streak_days: number;
  total_sessions_completed: number;
};

type FatigueStateRow = {
  fatigue_value: number;
};

type AdaptationProfileRow = {
  recent_too_easy_count: number;
  recent_too_hard_count: number;
  recent_just_right_count: number;
  recent_completion_ratios: unknown;
  last_prescribed_workout_types: unknown;
  next_session_tuning: unknown;
};

function normalizeSex(value: unknown): UserProfile['sex'] {
  return value === 'male' || value === 'female' || value === 'other' ? value : 'other';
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

function normalizeAdaptationProfile(value: AdaptationProfileRow | null | undefined): TrainingAdaptationProfile {
  if (!value) {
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

  return {
    recentTooEasyCount: value.recent_too_easy_count,
    recentTooHardCount: value.recent_too_hard_count,
    recentJustRightCount: value.recent_just_right_count,
    recentCompletionRatios: normalizeCompletionRatios(value.recent_completion_ratios),
    lastPrescribedWorkoutTypes: normalizeWorkoutTypes(value.last_prescribed_workout_types),
    nextSessionTuning: normalizeNextSessionTuning(value.next_session_tuning),
  };
}

async function fetchPrescriptionContext(userId: string) {
  const supabase = getSupabaseBrowserClient();
  const [profileResult, progressionResult, fatigueResult, adaptationResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('age, sex, height_cm, weight_kg')
      .eq('id', userId)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('progression_state')
      .select('strength, speed, stamina, streak_days, total_sessions_completed')
      .eq('user_id', userId)
      .maybeSingle<ProgressionStateRow>(),
    supabase
      .from('fatigue_state')
      .select('fatigue_value')
      .eq('user_id', userId)
      .maybeSingle<FatigueStateRow>(),
    supabase
      .from('adaptation_profile')
      .select('recent_too_easy_count, recent_too_hard_count, recent_just_right_count, recent_completion_ratios, last_prescribed_workout_types, next_session_tuning')
      .eq('user_id', userId)
      .maybeSingle<AdaptationProfileRow>(),
  ]);

  const firstError = [
    profileResult.error,
    progressionResult.error,
    fatigueResult.error,
    adaptationResult.error,
  ].find(Boolean);

  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    profile: profileResult.data,
    progression: progressionResult.data,
    fatigue: fatigueResult.data,
    adaptation: normalizeAdaptationProfile(adaptationResult.data),
  };
}

export const supabasePrescriptionEngine: PrescriptionEngine = {
  async computeInitialScore(profile, goal, trainingHistory, equipment, calibrationStats, restrictions) {
    return mockPrescriptionEngine.computeInitialScore(
      profile,
      goal,
      trainingHistory,
      equipment,
      calibrationStats,
      restrictions,
    );
  },

  async computeLiveScore(userId, goal, equipment, restrictions) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockPrescriptionEngine.computeLiveScore(userId, goal, equipment, restrictions);
    }

    try {
      const { profile, progression, fatigue, adaptation } = await fetchPrescriptionContext(userId);
      if (!progression || !fatigue) {
        await delay(MOCK_DELAY);
        return mockPrescriptionEngine.computeLiveScore(userId, goal, equipment, restrictions);
      }

      void syncSupabasePlayerCompatibilityState(userId);

      return computeLiveScoreFromSignals({
        profile: profile
          ? {
              age: profile.age,
              sex: normalizeSex(profile.sex),
              heightCm: profile.height_cm,
              weightKg: profile.weight_kg,
            }
          : null,
        stats: {
          strength: progression.strength,
          speed: progression.speed,
          stamina: progression.stamina,
        },
        totalSessionsCompleted: progression.total_sessions_completed,
        streakDays: progression.streak_days,
        fatigueValue: fatigue.fatigue_value,
        adaptation,
        feedbackState: null,
        restrictions,
      });
    } catch {
      await delay(MOCK_DELAY);
      return mockPrescriptionEngine.computeLiveScore(userId, goal, equipment, restrictions);
    }
  },

  async prescribeSession(score, goal, equipment, restrictions, focusTarget = null) {
    const userId = useAuthStore.getState().currentUser?.id ?? 'guest';
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockPrescriptionEngine.prescribeSession(score, goal, equipment, restrictions, focusTarget);
    }

    try {
      const { fatigue, adaptation } = await fetchPrescriptionContext(userId);
      void syncSupabasePlayerCompatibilityState(userId);

      return buildWorkoutPrescriptionFromState({
        score,
        goal,
        equipment,
        restrictions,
        adaptation,
        focusTarget,
        fatigueValue: fatigue?.fatigue_value ?? 10,
      });
    } catch {
      await delay(MOCK_DELAY);
      return mockPrescriptionEngine.prescribeSession(score, goal, equipment, restrictions, focusTarget);
    }
  },
};
