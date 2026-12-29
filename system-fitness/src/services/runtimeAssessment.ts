import type { AssessmentEngine } from '../domain/contracts';
import type { AssessmentResult, BodyProfile, CalibrationInput } from '../domain/types';
import { rawToStatValue } from '../lib/formulas';

function deriveBodyProfile(strength: number, speed: number, stamina: number): BodyProfile {
  const average = (strength + speed + stamina) / 3;

  if (strength >= 62 && strength - speed >= 16) return 'heavy';
  if (average >= 54 || stamina >= 58) return 'strong';
  if (average >= 36) return 'balanced';
  if (average >= 22) return 'lean';
  return 'light';
}

export const runtimeAssessmentEngine: AssessmentEngine = {
  async runCalibration(inputs: CalibrationInput[]): Promise<AssessmentResult> {
    const getVal = (testId: string) => {
      const input = inputs.find((entry) => entry.testId === testId);
      return input ? rawToStatValue(testId, input.rawValue, input.staminaTest) : 10;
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
      assignedRank: 'E',
      recoveryEstimate: 50,
    };
  },
};
