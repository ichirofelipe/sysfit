import type { FatigueRepository } from '../domain/contracts';
import type {
  FatigueDetail,
  FatigueSnapshot,
  InjuryArea,
  MovementRestriction,
  RestType,
  ReturnProtocol,
  SessionTemplate,
  SleepSession,
} from '../domain/types';
import { applyPassiveFatigueRecovery, buildRecoveredFatigueRow, type RecoverableFatigueRow } from '../lib/fatigueRecovery';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { logSleep } from './sessionPersistence';
import { mockFatigueRepository } from './mockFatigue';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type FatigueStateRow = {
  fatigue_value: number;
  fatigue_state: FatigueSnapshot['state'];
  recovery_speed: FatigueSnapshot['recoverySpeed'];
  last_session_at: string | null;
  last_sleep_hours: number | null;
  last_sleep_quality: string | null;
  updated_at: string;
};

type SessionRunRow = {
  created_at: string;
  completion_ratio: number;
  sqs: number;
};

function buildComebackSession(): SessionTemplate {
  return {
    id: 'return-protocol-session',
    workoutType: 'mobility-recovery',
    label: 'Return Protocol - Recalibration',
    description: 'A reduced-intensity session designed to ease you back into training after time away. Light movement, breathing, and mobility work.',
    estimatedMinutes: 20,
    blocks: [
      { exerciseName: 'Cat-cow stretch', sets: 1, reps: '60s', restSeconds: 0, phase: 'warm-up' },
      { exerciseName: "World's greatest stretch", sets: 1, reps: 6, restSeconds: 0, notes: 'Each side - slow and controlled', phase: 'main' },
      { exerciseName: 'Bodyweight squats', sets: 2, reps: 10, restSeconds: 45, notes: 'Light tempo - focus on form', phase: 'main' },
      { exerciseName: 'Wall push-ups', sets: 2, reps: 12, restSeconds: 45, notes: 'Reduced load - rebuilding baseline', phase: 'main' },
      { exerciseName: 'Hip 90/90 stretch', sets: 1, reps: '45s', restSeconds: 0, notes: 'Each side', phase: 'main' },
      { exerciseName: 'Deep breathing', sets: 1, reps: '2 min', restSeconds: 0, notes: 'Full reset', phase: 'cool-down' },
    ],
    equipment: ['bodyweight'],
    tier: 'foundation',
    rpeRange: [3, 5],
  };
}

function describeSleep(hours: number | null): { status: string; statusColor: 'green' | 'yellow' | 'orange' | 'red' } {
  if (hours === null) return { status: 'No log', statusColor: 'yellow' };
  if (hours >= 7 && hours <= 9) return { status: 'Optimal', statusColor: 'green' };
  if (hours >= 5) return { status: 'Normal', statusColor: 'yellow' };
  return { status: 'Low', statusColor: 'orange' };
}

function classifyRecentSessions(count: number): { status: string; statusColor: 'green' | 'yellow' | 'orange' | 'red' } {
  if (count <= 1) return { status: 'Low impact', statusColor: 'green' };
  if (count <= 3) return { status: 'Moderate', statusColor: 'yellow' };
  if (count <= 5) return { status: 'High impact', statusColor: 'orange' };
  return { status: 'Heavy load', statusColor: 'red' };
}

function classifyWeeklyVolume(count: number): { status: string; statusColor: 'green' | 'yellow' | 'orange' | 'red' } {
  if (count <= 1) return { status: 'Low', statusColor: 'green' };
  if (count <= 3) return { status: 'Moderate', statusColor: 'yellow' };
  if (count <= 5) return { status: 'High', statusColor: 'orange' };
  return { status: 'Very high', statusColor: 'red' };
}

function fatigueEffects(state: FatigueSnapshot['state']): string[] {
  switch (state) {
    case 'fresh':
      return ['Full XP gain active', 'Performance bonus available', 'Recovery speed: fast'];
    case 'active':
      return ['Normal XP gain', 'Standard performance', 'Recovery speed: normal'];
    case 'strained':
      return ['Reduced XP (-25%)', 'Performance warning', 'Recovery speed: slow'];
    default:
      return ['Significant XP reduction (-50%)', 'Rest strongly recommended', 'Recovery speed: very slow'];
  }
}

function buildWeeklyHistory(sessionRuns: SessionRunRow[], fallbackValue: number) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: 7 }, (_entry, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - index));
    const nextDay = new Date(day);
    nextDay.setDate(day.getDate() + 1);

    const runs = sessionRuns.filter((run) => {
      const createdAt = new Date(run.created_at).getTime();
      return createdAt >= day.getTime() && createdAt < nextDay.getTime();
    });

    const avgCompletion = runs.length > 0
      ? runs.reduce((sum, run) => sum + run.completion_ratio, 0) / runs.length
      : 0;
    const avgSqs = runs.length > 0
      ? runs.reduce((sum, run) => sum + run.sqs, 0) / runs.length
      : 0;
    const level = runs.length > 0
      ? Math.max(12, Math.min(100, Math.round(runs.length * 16 + avgCompletion * 45 + avgSqs * 0.18)))
      : Math.max(6, Math.round(fallbackValue * 0.14));
    const color = level <= 25 ? '#00ff88' : level <= 50 ? '#ffc040' : level <= 75 ? '#ff7a20' : '#ff3a5c';

    return {
      day: day.toLocaleDateString('en-US', { weekday: 'short' }),
      level,
      color,
    };
  });
}

async function fetchFatigueCore(userId: string) {
  const supabase = getSupabaseBrowserClient();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [fatigueResult, sessionRunsResult] = await Promise.all([
    supabase
      .from('fatigue_state')
      .select('fatigue_value, fatigue_state, recovery_speed, last_session_at, last_sleep_hours, last_sleep_quality, updated_at')
      .eq('user_id', userId)
      .maybeSingle<FatigueStateRow>(),
    supabase
      .from('session_runs')
      .select('created_at, completion_ratio, sqs')
      .eq('user_id', userId)
      .gte('created_at', sevenDaysAgo)
      .order('created_at', { ascending: false })
      .returns<SessionRunRow[]>(),
  ]);

  const firstError = [fatigueResult.error, sessionRunsResult.error].find(Boolean);
  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    fatigue: fatigueResult.data,
    sessionRuns: sessionRunsResult.data ?? [],
  };
}

async function persistRecoveredFatigue(userId: string, original: FatigueStateRow, recovered: RecoverableFatigueRow): Promise<void> {
  if (original.fatigue_value === recovered.fatigue_value) return;

  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from('fatigue_state')
    .update({
      fatigue_value: recovered.fatigue_value,
      fatigue_state: recovered.fatigue_state,
      recovery_speed: recovered.recovery_speed,
    })
    .eq('user_id', userId);

  if (error && import.meta.env.DEV) {
    console.warn('[SysFit] Failed to persist passive fatigue recovery:', error.message);
  }
}

function sleepRecoveryReduction(hoursSlept: number): number {
  if (hoursSlept >= 7 && hoursSlept <= 9) return 16;
  if (hoursSlept >= 5) return 10;
  return 4;
}

export async function logSupabaseSleepSession(userId: string, hoursSlept: number): Promise<void> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    logSleep(hoursSlept);
    return;
  }

  const supabase = getSupabaseBrowserClient();
  const endedAt = new Date().toISOString();
  const startedAt = new Date(Date.now() - hoursSlept * 60 * 60 * 1000).toISOString();
  const session: SleepSession = {
    startedAt,
    endedAt,
    durationMinutes: Math.round(hoursSlept * 60),
    source: 'manual',
  };

  const { error: insertError } = await supabase
    .from('sleep_sessions')
    .insert({
      user_id: userId,
      started_at: session.startedAt,
      ended_at: session.endedAt,
      duration_minutes: session.durationMinutes,
      source: session.source,
    });

  if (insertError) {
    throw new Error(insertError.message);
  }

  const sleepQuality = hoursSlept >= 7 && hoursSlept <= 9
    ? 'optimal'
    : hoursSlept >= 5
      ? 'normal'
      : 'low';

  const { data: fatigueRow, error: fatigueReadError } = await supabase
    .from('fatigue_state')
    .select('fatigue_value, fatigue_state, recovery_speed, last_session_at, last_sleep_hours, last_sleep_quality, updated_at')
    .eq('user_id', userId)
    .maybeSingle<FatigueStateRow>();

  if (fatigueReadError) {
    throw new Error(fatigueReadError.message);
  }

  const recovered = fatigueRow
    ? applyPassiveFatigueRecovery(fatigueRow)
    : null;
  const nextFatigue = recovered
    ? buildRecoveredFatigueRow(recovered.fatigue_value - sleepRecoveryReduction(hoursSlept), recovered)
    : null;

  const { error: updateError } = await supabase
    .from('fatigue_state')
    .update({
      ...(nextFatigue
        ? {
            fatigue_value: nextFatigue.fatigue_value,
            fatigue_state: nextFatigue.fatigue_state,
            recovery_speed: nextFatigue.recovery_speed,
          }
        : {}),
      last_sleep_hours: hoursSlept,
      last_sleep_quality: sleepQuality,
    })
    .eq('user_id', userId)
    .select('user_id')
    .single();

  if (updateError) {
    throw new Error(updateError.message);
  }

  logSleep(hoursSlept);
}

export const supabaseFatigueRepository: FatigueRepository = {
  async getFatigueDetail(userId: string): Promise<FatigueDetail> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.getFatigueDetail(userId);
    }

    try {
      const { fatigue, sessionRuns } = await fetchFatigueCore(userId);
      if (!fatigue) {
        await delay(MOCK_DELAY);
        return mockFatigueRepository.getFatigueDetail(userId);
      }

      const recoveredFatigue = applyPassiveFatigueRecovery(fatigue);
      void persistRecoveredFatigue(userId, fatigue, recoveredFatigue);
      void syncSupabasePlayerCompatibilityState(userId);

      const restComplianceRuns = sessionRuns.slice(0, 3);
      const avgCompletion = restComplianceRuns.length > 0
        ? (restComplianceRuns.reduce((sum, run) => sum + run.completion_ratio, 0) / restComplianceRuns.length) * 100
        : 100;
      const restComplianceStatus =
        avgCompletion >= 70 ? { status: 'On track', statusColor: 'green' as const }
        : avgCompletion >= 50 ? { status: 'Needs attention', statusColor: 'yellow' as const }
        : { status: 'Low', statusColor: 'orange' as const };
      const recentSessionStatus = classifyRecentSessions(sessionRuns.length);
      const weeklyVolumeStatus = classifyWeeklyVolume(sessionRuns.length);
      const sleepStatus = describeSleep(fatigue.last_sleep_hours);

      return {
        state: recoveredFatigue.fatigue_state,
        value: recoveredFatigue.fatigue_value,
        recoverySpeed: recoveredFatigue.recovery_speed,
        lastUpdated: recoveredFatigue.updated_at,
        drivers: [
          { label: 'Recent sessions', status: recentSessionStatus.status, statusColor: recentSessionStatus.statusColor },
          { label: 'Rest compliance', status: restComplianceStatus.status, statusColor: restComplianceStatus.statusColor },
          { label: 'Sleep recovery', status: sleepStatus.status, statusColor: sleepStatus.statusColor },
          { label: 'Weekly volume', status: weeklyVolumeStatus.status, statusColor: weeklyVolumeStatus.statusColor },
        ],
        effects: fatigueEffects(recoveredFatigue.fatigue_state),
        weeklyHistory: buildWeeklyHistory(sessionRuns, recoveredFatigue.fatigue_value),
      };
    } catch {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.getFatigueDetail(userId);
    }
  },

  async logRestDay(userId: string, restType: RestType): Promise<void> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.logRestDay(userId, restType);
    }

    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from('fatigue_state')
      .select('fatigue_value, fatigue_state, recovery_speed, last_session_at, last_sleep_hours, last_sleep_quality, updated_at')
      .eq('user_id', userId)
      .maybeSingle<FatigueStateRow>();

    if (error) {
      throw new Error(error.message);
    }

    const recovered = data ? applyPassiveFatigueRecovery(data) : null;
    const currentValue = recovered?.fatigue_value ?? 10;
    const reduction = restType === 'full-rest' ? 18 : restType === 'active-recovery' ? 14 : 10;
    const nextValue = Math.max(0, currentValue - reduction);
    const nextState: FatigueSnapshot['state'] =
      nextValue <= 25 ? 'fresh' : nextValue <= 50 ? 'active' : nextValue <= 75 ? 'strained' : 'overloaded';
    const nextRecovery: FatigueSnapshot['recoverySpeed'] =
      nextValue <= 25 ? 'fast' : nextValue <= 50 ? 'normal' : 'slow';

    const { error: updateError } = await supabase
      .from('fatigue_state')
      .update({
        fatigue_value: nextValue,
        fatigue_state: nextState,
        recovery_speed: nextRecovery,
      })
      .eq('user_id', userId)
      .select('user_id')
      .single();

    if (updateError) {
      throw new Error(updateError.message);
    }

    await syncSupabasePlayerCompatibilityState(userId);
  },

  async getReturnProtocol(userId: string): Promise<ReturnProtocol | null> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.getReturnProtocol(userId);
    }

    try {
      const { fatigue } = await fetchFatigueCore(userId);
      if (!fatigue?.last_session_at) {
        return null;
      }

      const recoveredFatigue = applyPassiveFatigueRecovery(fatigue);
      void persistRecoveredFatigue(userId, fatigue, recoveredFatigue);

      const daysSince = (Date.now() - new Date(fatigue.last_session_at).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince < 4) return null;

      return {
        daysOffline: Math.floor(daysSince),
        streakStatus: 'Paused - grace',
        fatigueReset: 'fresh',
        missionTitle: 'Recalibration protocol',
        missionDescription: 'Complete any 20-minute session today to restore your streak and full XP gain.',
        xpBonusPercent: 50,
        comebackSession: buildComebackSession(),
      };
    } catch {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.getReturnProtocol(userId);
    }
  },

  async reportInjury(userId: string, area: InjuryArea): Promise<MovementRestriction> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.reportInjury(userId, area);
    }

    const supabase = getSupabaseBrowserClient();
    const descriptions: Record<InjuryArea, string> = {
      'upper-body': 'Upper body restricted - pressing and pulling movements replaced with lower-body and core alternatives',
      'lower-body': 'Lower body restricted - squats and lunges replaced with upper-body and seated alternatives',
      'core-back': 'Core/back restricted - spinal loading exercises replaced with standing and low-impact alternatives',
      'general-fatigue': 'General fatigue - all high-impact exercises replaced with recovery alternatives',
    };
    const reportedAt = new Date().toISOString();

    const { error: clearError } = await supabase
      .from('movement_restrictions')
      .update({ cleared_at: reportedAt })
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
        description: descriptions[area],
        reported_at: reportedAt,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }

    await syncSupabasePlayerCompatibilityState(userId);

    return {
      area,
      description: descriptions[area],
      reportedAt,
    };
  },
};
