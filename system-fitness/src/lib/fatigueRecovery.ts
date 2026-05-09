import type { FatigueSnapshot } from '../domain/types';

export interface RecoverableFatigueRow {
  fatigue_value: number;
  fatigue_state: FatigueSnapshot['state'];
  recovery_speed: FatigueSnapshot['recoverySpeed'];
  updated_at: string;
  last_session_at?: string | null;
}

const RECOVERY_PER_HOUR: Record<FatigueSnapshot['recoverySpeed'], number> = {
  fast: 2.4,
  normal: 1.6,
  slow: 1.0,
};

export function fatigueValueToState(value: number): FatigueSnapshot['state'] {
  if (value <= 25) return 'fresh';
  if (value <= 50) return 'active';
  if (value <= 75) return 'strained';
  return 'overloaded';
}

export function fatigueValueToRecovery(value: number): FatigueSnapshot['recoverySpeed'] {
  if (value <= 25) return 'fast';
  if (value <= 50) return 'normal';
  return 'slow';
}

export function buildRecoveredFatigueRow(value: number, base: RecoverableFatigueRow): RecoverableFatigueRow {
  const boundedValue = Math.max(0, Math.min(100, Math.round(value)));
  return {
    ...base,
    fatigue_value: boundedValue,
    fatigue_state: fatigueValueToState(boundedValue),
    recovery_speed: fatigueValueToRecovery(boundedValue),
  };
}

export function applyPassiveFatigueRecovery(
  row: RecoverableFatigueRow,
  nowMs = Date.now(),
): RecoverableFatigueRow {
  const referenceTime = new Date(row.updated_at || row.last_session_at || nowMs).getTime();
  if (!Number.isFinite(referenceTime) || referenceTime >= nowMs) {
    return row;
  }

  const elapsedHours = (nowMs - referenceTime) / 3600000;
  if (elapsedHours < 0.5 || row.fatigue_value <= 0) {
    return row;
  }

  const recoveryPerHour = RECOVERY_PER_HOUR[row.recovery_speed] ?? RECOVERY_PER_HOUR.normal;
  return buildRecoveredFatigueRow(row.fatigue_value - elapsedHours * recoveryPerHour, row);
}
