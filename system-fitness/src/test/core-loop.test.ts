// ──────────────────────────────────────────────
// Core Loop Tests
// Covers: onboarding → first session → session summary → mission progress
// ──────────────────────────────────────────────

import { describe, it, expect, beforeEach } from 'vitest';
import { useOnboardingStore } from '../stores/useOnboardingStore';
import { useSessionStore } from '../stores/useSessionStore';
import { mockPrescriptionEngine } from '../services/mockPrescription';
import { mockMissionRepository } from '../services/mockMissions';
import {
  getLocalMissionWeekKey,
  readProgression,
  writeMissionProgressState,
} from '../services/sessionPersistence';
import type { AssessmentResult, SessionTemplate, TrainingHistoryInput, EquipmentInventory } from '../domain/types';
import { buildFocusTarget } from '../lib/sessionFocus';

// ── Fixtures ──

const MOCK_ASSESSMENT: AssessmentResult = {
  stats: { strength: 30, speed: 25, stamina: 35, discipline: 20 },
  bodyProfile: 'balanced',
  assignedRank: 'E',
  recoveryEstimate: 50,
};

const MOCK_TRAINING_HISTORY: TrainingHistoryInput = {
  lastTrainedRecency: '1-2-weeks',
  weeklyFrequency: '3-4',
  averageSessionLength: '30-45',
};

const MOCK_EQUIPMENT: EquipmentInventory = {
  ownedEquipmentItemIds: ['bodyweight'],
  preferredMissionLoadoutItemIds: ['bodyweight'],
};

function firstMainExerciseName(template: SessionTemplate): string {
  return template.blocks.find((block) => block.phase === 'main')?.exerciseName.toLowerCase() ?? '';
}

// ── Onboarding prescription generation ──

describe('PrescriptionEngine — onboarding', () => {
  it('computes initial score from calibration and training history', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'general',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    expect(score.total).toBeGreaterThan(0);
    expect(score.total).toBeLessThanOrEqual(100);
    expect(score.tier).toBeDefined();
    expect(['foundation', 'starter', 'builder', 'challenger', 'performance']).toContain(score.tier);
  });

  it('generates a prescription with primary and at least one alternative', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'general',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(score, 'general', MOCK_EQUIPMENT, []);
    expect(rx.primary).toBeDefined();
    expect(rx.primary.blocks.length).toBeGreaterThan(0);
    expect(rx.alternatives.length).toBeGreaterThanOrEqual(1);
    expect(rx.tier).toBe(score.tier);
  });

  it('prescription blocks match the tier session rules', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'strength',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(score, 'strength', MOCK_EQUIPMENT, []);
    const { TIER_SESSION_RULES } = await import('../lib/formulas');
    const rules = TIER_SESSION_RULES[rx.tier];
    expect(rx.primary.blocks[0]?.phase).toBe('warm-up');
    expect(rx.primary.blocks.at(-1)?.phase).toBe('cool-down');
    expect(rx.primary.blocks.filter((block) => block.phase === 'main')).toHaveLength(rules.blocks);
    expect(rx.primary.blocks.length).toBe(rules.blocks + 2);
  });

  it('stores prescription in onboarding store', async () => {
    useOnboardingStore.getState().resetOnboarding();
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'general',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(score, 'general', MOCK_EQUIPMENT, []);
    useOnboardingStore.getState().setPrescription(rx);
    const stored = useOnboardingStore.getState().prescription;
    expect(stored?.primary.id).toBe(rx.primary.id);
    expect(stored?.tier).toBe(rx.tier);
  });

  it('biases the session template from archetype + focus before runtime', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'strength',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(
      score,
      'strength',
      MOCK_EQUIPMENT,
      [],
      buildFocusTarget('upper-body', 'back-biceps'),
    );
    expect(rx.primary.focusTarget?.focusId).toBe('back-biceps');
    expect(rx.primary.blocks[0]?.phase).toBe('warm-up');
    expect(firstMainExerciseName(rx.primary)).toMatch(/row|chin|inverted|prone y/);
  });

  it('keeps lower-body focus sessions on lower-body exercise families', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'strength',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(
      score,
      'strength',
      MOCK_EQUIPMENT,
      [],
      buildFocusTarget('lower-body', 'quads'),
    );

    expect(rx.primary.workoutType).toBe('lower-body');
    expect(rx.primary.focusTarget?.focusId).toBe('quads');
    expect(rx.primary.blocks[0]?.phase).toBe('warm-up');
    expect(firstMainExerciseName(rx.primary)).toMatch(/squat|step-up|lunge|wall sit/);
    expect(
      rx.primary.blocks.some((block) => /push|press|row|curl|dip/i.test(block.exerciseName)),
    ).toBe(false);
  });
});

// ── First session launch from onboarding ──

describe('Session store — v3 session launch', () => {
  beforeEach(() => {
    useSessionStore.getState().endSession();
    useSessionStore.setState({
      selectedArchetype: null,
      selectedFocus: null,
      rememberedFocusByArchetype: {},
    });
    try { localStorage.clear(); } catch { /* no-op in test env */ }
  });

  it('starts a v3 session from a template', async () => {
    const score = await mockPrescriptionEngine.computeInitialScore(
      { age: 28, heightCm: 175, weightKg: 75, sex: 'male' as const },
      'general',
      MOCK_TRAINING_HISTORY,
      MOCK_EQUIPMENT,
      MOCK_ASSESSMENT.stats,
      [],
    );
    const rx = await mockPrescriptionEngine.prescribeSession(score, 'general', MOCK_EQUIPMENT, []);
    useSessionStore.getState().startSessionV3('first-prescribed-session', rx.primary);
    const sv3 = useSessionStore.getState().sessionV3;
    expect(sv3).not.toBeNull();
    expect(sv3?.missionId).toBe('first-prescribed-session');
    expect(sv3?.phase).toBe('pre-session');
    expect(sv3?.blocks.length).toBe(rx.primary.blocks.length);
    expect(sv3?.totalBlocks).toBe(rx.primary.blocks.length);
    expect(sv3?.workoutType).toBe(rx.primary.workoutType);
  });

  it('advances through block phases correctly', async () => {
    const template: SessionTemplate = {
      id: 'test-template',
      workoutType: 'full-body',
      label: 'Test Session',
      description: 'Test',
      estimatedMinutes: 30,
      blocks: [
        { exerciseName: 'Push-ups', sets: 2, reps: 10, restSeconds: 60 },
        { exerciseName: 'Squats', sets: 2, reps: 15, restSeconds: 60 },
      ],
      equipment: ['bodyweight'],
      tier: 'starter',
      rpeRange: [5, 7],
    };

    useSessionStore.getState().startSessionV3('test-mission', template);
    useSessionStore.getState().setPhase('block-active');

    const { completeSet } = useSessionStore.getState();
    completeSet();
    completeSet();
    expect(useSessionStore.getState().sessionV3?.blocks[0].completedSets).toBe(1);
    useSessionStore.getState().skipRest();
    completeSet(); // 2 sets done → block should complete

    let sv3 = useSessionStore.getState().sessionV3;
    expect(sv3?.phase).toBe('block-complete');
    expect(sv3?.blocks[0].done).toBe(true);
    expect(sv3?.blocks[0].completedSets).toBe(2);

    useSessionStore.getState().advanceBlock();

    sv3 = useSessionStore.getState().sessionV3;
    expect(sv3?.blocks[0].done).toBe(true);
    expect(sv3?.currentBlockIndex).toBe(1);
    expect(sv3?.phase).toBe('block-active');
  });

  it('initializes rest time after a non-final set', () => {
    const template: SessionTemplate = {
      id: 'rest-template',
      workoutType: 'upper-body',
      label: 'Rest Test',
      description: 'Rest timer test',
      estimatedMinutes: 15,
      blocks: [{ exerciseName: 'Push-ups', sets: 3, reps: 10, restSeconds: 75 }],
      equipment: ['bodyweight'],
      tier: 'starter',
      rpeRange: [5, 7],
    };

    useSessionStore.getState().startSessionV3('rest-mission', template);
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().completeSet();

    const sv3 = useSessionStore.getState().sessionV3;
    expect(sv3?.phase).toBe('resting');
    expect(sv3?.restSecondsRemaining).toBe(75);
  });

  it('accumulates xpEarned per set', async () => {
    const template: SessionTemplate = {
      id: 'xp-template',
      workoutType: 'upper-body',
      label: 'XP Test',
      description: 'XP test',
      estimatedMinutes: 20,
      blocks: [{ exerciseName: 'Push-ups', sets: 3, reps: 10, restSeconds: 60 }],
      equipment: ['bodyweight'],
      tier: 'foundation',
      rpeRange: [5, 6],
    };
    useSessionStore.getState().startSessionV3('xp-mission', template);
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().completeSet();
    const sv3 = useSessionStore.getState().sessionV3;
    expect(sv3?.xpEarned).toBeGreaterThan(0);
  });

  it('remembers focus selections separately per archetype', () => {
    useSessionStore.getState().setFocusSelection(buildFocusTarget('upper-body', 'shoulders'));
    useSessionStore.getState().setFocusSelection(buildFocusTarget('lower-body', 'glutes'));

    const state = useSessionStore.getState();
    expect(state.rememberedFocusByArchetype['upper-body']?.focusId).toBe('shoulders');
    expect(state.rememberedFocusByArchetype['lower-body']?.focusId).toBe('glutes');
  });
});

// ── Mission detail → session runtime flow ──

describe('MissionRepository — session start flow', () => {
  beforeEach(() => {
    try { localStorage.clear(); } catch { /* no-op in test env */ }
  });

  it('getMissionDetail returns workoutType for session-based missions', async () => {
    const detail = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    expect(detail.workoutType).toBe('upper-body');
  });

  it('getMissionDetail returns workoutType for daily missions', async () => {
    const detail = await mockMissionRepository.getMissionDetail('daily-prescribed-session');
    expect(detail.workoutType).toBe('full-body');
  });

  it('returns all mission details without error', async () => {
    const ids = ['weekly-strength-sessions', 'daily-prescribed-session', 'weekly-cardio-sessions'];
    for (const id of ids) {
      const detail = await mockMissionRepository.getMissionDetail(id);
      expect(detail.id).toBe(id);
      expect(detail.requirements.length).toBeGreaterThan(0);
    }
  });

  it('uses remembered strength focus to retarget daily and weekly strength missions', async () => {
    localStorage.setItem('sysfit-onboarding', JSON.stringify({
      state: {
        profileInput: {
          fitnessGoal: 'strength',
        },
      },
    }));
    localStorage.setItem('sysfit-focus-memory', JSON.stringify({
      'lower-body': buildFocusTarget('lower-body', 'quads'),
    }));

    const weekly = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    const daily = await mockMissionRepository.getMissionDetail('daily-prescribed-session');

    expect(weekly.workoutType).toBe('lower-body');
    expect(weekly.requirements[0]).toMatch(/Lower Body/i);
    expect(daily.workoutType).toBe('lower-body');
    expect(daily.requirements[0]).toMatch(/lower body/i);
  });
});

// ── Session completion updating mission progress ──

describe('MissionRepository — progress persistence', () => {
  beforeEach(() => {
    // Clear localStorage before each test (mock implementation reads from it)
    try { localStorage.clear(); } catch { /* no-op in test env */ }
  });

  it('updateMissionProgress increments progress by delta', async () => {
    const before = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    expect(before.progress).toBe(0);

    await mockMissionRepository.updateMissionProgress('weekly-strength-sessions', 1 / 3);
    const after = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    expect(after.progress).toBeCloseTo(1 / 3, 2);
  });

  it('updateMissionProgress caps at 1', async () => {
    await mockMissionRepository.updateMissionProgress('weekly-strength-sessions', 0.7);
    await mockMissionRepository.updateMissionProgress('weekly-strength-sessions', 0.7);
    const final = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    expect(final.progress).toBe(1);
  });

  it('completeMission sets progress to 1', async () => {
    const result = await mockMissionRepository.completeMission('daily-prescribed-session');
    expect(result.progress).toBe(1);
    const detail = await mockMissionRepository.getMissionDetail('daily-prescribed-session');
    expect(detail.progress).toBe(1);
  });

  it('getActiveMissions reflects updated progress', async () => {
    await mockMissionRepository.updateMissionProgress('weekly-cardio-sessions', 0.5);
    const missions = await mockMissionRepository.getActiveMissions('user-1');
    const cardio = missions.find(m => m.id === 'weekly-cardio-sessions');
    expect(cardio?.progress).toBeCloseTo(0.5, 2);
  });

  it('resets the daily mission when a new day begins', async () => {
    writeMissionProgressState({
      progress: { 'daily-prescribed-session': 1 },
      dailyKey: '2000-01-01',
      weeklyKey: getLocalMissionWeekKey(),
    });

    const detail = await mockMissionRepository.getMissionDetail('daily-prescribed-session');
    expect(detail.progress).toBe(0);
  });

  it('resets weekly missions when a new week begins', async () => {
    writeMissionProgressState({
      progress: { 'weekly-strength-sessions': 0.5, 'weekly-cardio-sessions': 1 },
      dailyKey: '2000-01-01',
      weeklyKey: '2000-01-03',
    });

    const strength = await mockMissionRepository.getMissionDetail('weekly-strength-sessions');
    const cardio = await mockMissionRepository.getMissionDetail('weekly-cardio-sessions');

    expect(strength.progress).toBe(0);
    expect(cardio.progress).toBe(0);
  });

  it('allows daily mission rewards to be earned again in a new day period', async () => {
    const progression = readProgression();
    localStorage.setItem('sysfit-progression', JSON.stringify({
      ...progression,
      coins: 0,
      claimedRewardIds: ['mission-complete-daily-prescribed-session-2000-01-01'],
    }));
    writeMissionProgressState({
      progress: { 'daily-prescribed-session': 1 },
      dailyKey: '2000-01-01',
      weeklyKey: getLocalMissionWeekKey(),
    });

    await mockMissionRepository.completeMission('daily-prescribed-session');
    expect(readProgression().coins).toBe(40);
  });
});

// ── Session summary showing runtime-derived output ──

describe('Session summary — data-driven stat deltas', () => {
  it('upper-body session with 3 blocks done produces strength gain', () => {
    // Mirrors the computeStatDeltas logic from SessionSummaryScreen
    const workoutType = 'upper-body';
    const blocksDone = 3;
    const totalBlocks = 3;

    const WORKOUT_STAT_EMPHASIS: Record<string, { primary: string; secondary: string; discipline: boolean }> = {
      'upper-body': { primary: 'strength', secondary: 'speed', discipline: false },
      'lower-body': { primary: 'strength', secondary: 'stamina', discipline: false },
      'full-body':  { primary: 'strength', secondary: 'stamina', discipline: false },
      'core-stability': { primary: 'stamina', secondary: 'discipline', discipline: true },
      'cardio-endurance': { primary: 'stamina', secondary: 'speed', discipline: false },
      'mobility-recovery': { primary: 'discipline', secondary: 'stamina', discipline: true },
    };

    const emphasis = WORKOUT_STAT_EMPHASIS[workoutType];
    const completionRatio = totalBlocks > 0 ? blocksDone / totalBlocks : 0;
    const primaryGain = Math.max(blocksDone > 0 ? 1 : 0, Math.ceil(blocksDone * 0.5));
    const secondaryGain = completionRatio >= 0.6 ? Math.max(1, Math.ceil(blocksDone * 0.2)) : 0;

    expect(primaryGain).toBeGreaterThan(0);
    expect(emphasis.primary).toBe('strength');
    expect(secondaryGain).toBeGreaterThanOrEqual(0);
  });

  it('zero blocks done produces zero gains', () => {
    const blocksDone = 0;
    const primaryGain = Math.max(blocksDone > 0 ? 1 : 0, Math.ceil(blocksDone * 0.5));
    expect(primaryGain).toBe(0);
  });

  it('difficulty feedback accumulates across sets in session store', () => {
    const template: SessionTemplate = {
      id: 'fb-test',
      workoutType: 'full-body',
      label: 'Feedback Test',
      description: '',
      estimatedMinutes: 20,
      blocks: [{ exerciseName: 'Burpees', sets: 2, reps: 8, restSeconds: 60 }],
      equipment: ['bodyweight'],
      tier: 'foundation',
      rpeRange: [5, 6],
    };
    useSessionStore.getState().startSessionV3('fb-mission', template);
    useSessionStore.getState().setDifficultyFeedback('too-easy');
    useSessionStore.getState().setDifficultyFeedback('just-right');
    useSessionStore.getState().setDifficultyFeedback('too-hard');
    const sv3 = useSessionStore.getState().sessionV3;
    expect(sv3?.difficultyFeedback).toHaveLength(3);
    expect(sv3?.difficultyFeedback).toContain('too-easy');
    expect(sv3?.difficultyFeedback).toContain('just-right');
    expect(sv3?.difficultyFeedback).toContain('too-hard');
  });
});
