import { returnTraining } from './returnTraining';
import type { FatigueRepository } from '../domain/contracts';
import type { FatigueDetail, ReturnProtocol, InjuryArea, MovementRestriction } from '../domain/types';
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

export const mockFatigueRepository: FatigueRepository = {
  async getFatigueDetail(): Promise<FatigueDetail> {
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

  async logRestDay(): Promise<void> {
    await delay(MOCK_DELAY);
  },

  async getReturnProtocol(): Promise<ReturnProtocol | null> {
    await delay(MOCK_DELAY);
    const fat = readFatigue();
    return returnTraining(fat.lastSessionAt);
  },

  async reportInjury(_userId: string, area: InjuryArea): Promise<MovementRestriction> {
    await delay(MOCK_DELAY);
    // Persist restriction so the prescription engine and active session can read it
    return persistRestriction(area);
  },
};
