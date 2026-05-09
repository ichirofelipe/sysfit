import type { FatigueRepository } from '../domain/contracts';
import type { FatigueDetail, RestType, ReturnProtocol, InjuryArea, MovementRestriction, SessionTemplate } from '../domain/types';
import { readFatigue, readProgression, persistRestriction } from './sessionPersistence';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function fatigueValueToState(value: number): 'fresh' | 'active' | 'strained' | 'overloaded' {
  if (value <= 25) return 'fresh';
  if (value <= 50) return 'active';
  if (value <= 75) return 'strained';
  return 'overloaded';
}

function fatigueValueToRecovery(value: number): 'fast' | 'normal' | 'slow' {
  if (value <= 25) return 'fast';
  if (value <= 50) return 'normal';
  return 'slow';
}

/** Build a reduced-intensity comeback session for the Return Protocol. */
function buildComebackSession(): SessionTemplate {
  return {
    id: 'return-protocol-session',
    workoutType: 'mobility-recovery',
    label: 'Return Protocol — Recalibration',
    description: 'A reduced-intensity session designed to ease you back into training after time away. Light movement, breathing, and mobility work.',
    estimatedMinutes: 20,
    blocks: [
      { exerciseName: 'Cat-cow stretch', sets: 1, reps: '60s', restSeconds: 0 },
      { exerciseName: 'World\'s greatest stretch', sets: 1, reps: 6, restSeconds: 0, notes: 'Each side — slow and controlled' },
      { exerciseName: 'Bodyweight squats', sets: 2, reps: 10, restSeconds: 45, notes: 'Light tempo — focus on form' },
      { exerciseName: 'Wall push-ups', sets: 2, reps: 12, restSeconds: 45, notes: 'Reduced load — rebuilding baseline' },
      { exerciseName: 'Hip 90/90 stretch', sets: 1, reps: '45s', restSeconds: 0, notes: 'Each side' },
      { exerciseName: 'Deep breathing', sets: 1, reps: '2 min', restSeconds: 0, notes: 'Full reset' },
    ],
    equipment: ['bodyweight'],
    tier: 'foundation',
    rpeRange: [3, 5],
  };
}

export const mockFatigueRepository: FatigueRepository = {
  async getFatigueDetail(_userId: string): Promise<FatigueDetail> {
    await delay(MOCK_DELAY);
    const fat = readFatigue();
    const prog = readProgression();
    const state = fatigueValueToState(fat.value);
    const color = state === 'fresh' ? 'green' : state === 'active' ? 'yellow' : state === 'strained' ? 'orange' : 'red';

    // Compute rest compliance from recent completion ratios
    const avgCompletion = prog.recentSessionSqs.length > 0
      ? prog.recentSessionSqs.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, prog.recentSessionSqs.length)
      : 0;
    const restComplianceStatus = avgCompletion >= 70 ? 'On track' : avgCompletion >= 50 ? 'Needs attention' : 'Low';
    const restComplianceColor: 'green' | 'yellow' | 'orange' = avgCompletion >= 70 ? 'green' : avgCompletion >= 50 ? 'yellow' : 'orange';

    return {
      state,
      value: fat.value,
      recoverySpeed: fatigueValueToRecovery(fat.value),
      lastUpdated: fat.lastSessionAt ?? new Date().toISOString(),
      drivers: [
        { label: 'Recent sessions', status: state === 'fresh' ? 'Low impact' : state === 'active' ? 'Moderate' : 'High impact', statusColor: color },
        { label: 'Rest compliance', status: restComplianceStatus, statusColor: restComplianceColor },
        { label: 'Weekly volume', status: fat.value <= 50 ? 'Moderate' : 'High', statusColor: fat.value <= 50 ? 'yellow' : 'orange' },
      ],
      effects: state === 'fresh'
        ? ['Full XP gain active', 'Performance bonus available', 'Recovery speed: fast']
        : state === 'active'
        ? ['Normal XP gain', 'Standard performance', 'Recovery speed: normal']
        : state === 'strained'
        ? ['Reduced XP (-25%)', 'Performance warning', 'Recovery speed: slow']
        : ['Significant XP reduction (-50%)', 'Rest strongly recommended', 'Recovery speed: very slow'],
      weeklyHistory: [
        { day: 'Mon', level: Math.max(5, fat.value - 20), color: '#00ff88' },
        { day: 'Tue', level: Math.max(5, fat.value - 15), color: '#00ff88' },
        { day: 'Wed', level: Math.max(5, fat.value - 8), color: '#ffc040' },
        { day: 'Thu', level: Math.max(5, fat.value - 4), color: '#ffc040' },
        { day: 'Fri', level: fat.value, color: fat.value > 50 ? '#ff7a20' : '#00ff88' },
        { day: 'Sat', level: Math.max(5, fat.value - 5), color: '#00ff88' },
        { day: 'Sun', level: Math.max(5, fat.value - 10), color: '#00ff88' },
      ],
    };
  },

  async logRestDay(_userId: string, _restType: RestType): Promise<void> {
    await delay(MOCK_DELAY);
  },

  async getReturnProtocol(_userId: string): Promise<ReturnProtocol | null> {
    await delay(MOCK_DELAY);
    const fat = readFatigue();
    if (!fat.lastSessionAt) return null;
    const daysSince = (Date.now() - new Date(fat.lastSessionAt).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSince < 4) return null;

    const comebackSession = buildComebackSession();

    return {
      daysOffline: Math.floor(daysSince),
      streakStatus: 'Paused — grace',
      fatigueReset: 'fresh',
      missionTitle: 'Recalibration protocol',
      missionDescription: 'Complete any 20-minute session today to restore your streak and full XP gain.',
      xpBonusPercent: 50,
      comebackSession,
    };
  },

  async reportInjury(_userId: string, area: InjuryArea): Promise<MovementRestriction> {
    await delay(MOCK_DELAY);
    // Persist restriction so the prescription engine and active session can read it
    return persistRestriction(area);
  },
};
