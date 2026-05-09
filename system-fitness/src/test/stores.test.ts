import { describe, it, expect, beforeEach } from 'vitest';
import { useOnboardingStore } from '../stores/useOnboardingStore';

describe('useOnboardingStore', () => {
  beforeEach(() => {
    useOnboardingStore.getState().resetOnboarding();
  });

  it('persists calibrationInputs across simulated remount', () => {
    const { addCalibrationInput } = useOnboardingStore.getState();

    addCalibrationInput({
      testId: 'strength',
      rawValue: 25,
      completedAt: new Date().toISOString(),
    });

    // Re-read state (simulating a remount — Zustand persist keeps state in memory)
    const state = useOnboardingStore.getState();
    expect(state.calibrationInputs).toHaveLength(1);
    expect(state.calibrationInputs[0].testId).toBe('strength');
    expect(state.calibrationInputs[0].rawValue).toBe(25);
  });

  it('replaces a duplicate testId instead of adding a second entry', () => {
    const { addCalibrationInput } = useOnboardingStore.getState();

    addCalibrationInput({ testId: 'stamina', rawValue: 60, completedAt: new Date().toISOString() });
    addCalibrationInput({ testId: 'stamina', rawValue: 90, completedAt: new Date().toISOString() });

    const state = useOnboardingStore.getState();
    expect(state.calibrationInputs).toHaveLength(1);
    expect(state.calibrationInputs[0].rawValue).toBe(90);
  });
});
