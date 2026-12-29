// ──────────────────────────────────────────────
// Mock Assessment Engine
// ──────────────────────────────────────────────

import type { AssessmentEngine } from '../domain/contracts';
import type { CalibrationInput, AssessmentResult } from '../domain/types';
import { rawToStatValue } from '../lib/formulas';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const mockAssessmentEngine: AssessmentEngine = {
  async runCalibration(inputs: CalibrationInput[]): Promise<AssessmentResult> {
    await delay(MOCK_DELAY);

    const getVal = (testId: string) => {
      const input = inputs.find(i => i.testId === testId);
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
        discipline: 0, // starts at 0 — derived from behavior over time
      },
      bodyProfile: 'balanced',
      assignedRank: 'E',
      recoveryEstimate: 50,
    };
  },
};
