import type { AssessmentEngine } from '../domain/contracts';
import type { AssessmentResult, BodyProfile, CalibrationInput, Rank } from '../domain/types';
import { rawToStatValue } from '../lib/formulas';

function deriveBodyProfile(strength: number, speed: number, stamina: number): BodyProfile {
  const average = (strength + speed + stamina) / 3;

  if (strength >= 62 && strength - speed >= 16) return 'heavy';
  if (average >= 54 || stamina >= 58) return 'strong';
  if (average >= 36) return 'balanced';
  if (average >= 22) return 'lean';
  return 'light';
}

function deriveAssignedRank(strength: number, speed: number, stamina: number): Rank {
  const average = (strength + speed + stamina) / 3;
  if (average >= 82) return 'A';
  if (average >= 68) return 'B';
  if (average >= 54) return 'C';
  if (average >= 38) return 'D';
  return 'E';
}

function deriveRecoveryEstimate(strength: number, speed: number, stamina: number): number {
  const raw = Math.round((stamina * 0.5) + (speed * 0.3) + (strength * 0.2));
  return Math.max(20, Math.min(95, raw));
}

export const runtimeAssessmentEngine: AssessmentEngine = {
  async runCalibration(inputs: CalibrationInput[]): Promise<AssessmentResult> {
    const getVal = (testId: string) => {
      const input = inputs.find((entry) => entry.testId === testId);
      return input ? rawToStatValue(testId, input.rawValue) : 10;
    };

    const strength = getVal('strength');
    const speed = getVal('squat');
    const stamina = getVal('stamina');

    return {
      stats: {
        strength,
        speed,
        stamina,
        discipline: 0,
      },
      bodyProfile: deriveBodyProfile(strength, speed, stamina),
      assignedRank: deriveAssignedRank(strength, speed, stamina),
      recoveryEstimate: deriveRecoveryEstimate(strength, speed, stamina),
    };
  },
};
