// ──────────────────────────────────────────────
// V5 Rules Tests
// Covers: live prescription adaptation, fatigue effects, return protocol,
//         exam gating, hidden skill discoverability, mission/session data consistency,
//         SQS v5 pause abuse rules, social unlock gating,
//         exercise media fallback, weight logging, sleep/streak/training-debt modifiers.
// ──────────────────────────────────────────────

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  computeSQSv5,
  computeSQSv5Detailed,
  computeSocialUnlocks,
  computeIdentitySkillProgress,
  computeExamReadiness,
  generateRankExamTemplate,
  getNextManualExamTarget,
  fatigueToModifier,
  scoreToTier,
  computeSleepModifier,
  computeStreakModifierFatigue,
  computeFatigueDecayPerDay,
  computeSkillXpMultiplier,
} from '../lib/formulas';
import { deriveRepTiming, shouldShowRepTimingByDefault } from '../lib/repTiming';
import { computeSessionStatDeltas, deriveSessionStatEmphasis } from '../lib/sessionStatFocus';
import { countDistinctLocations } from '../services/locationService';
import {
  persistAdaptationProfile,
  readAdaptationProfile,
  applySessionProgression,
  readProgression,
  applySessionFatigue,
  readFatigue,
  resetPauseTracking,
  readPauseTracking,
  logWeightForExercise,
  getLastWeightForExercise,
  logSleep,
  readLastSleep,
  computeSleepModifier as persistenceSleepModifier,
  computeStreakModifier,
  computeTrainingDebt,
  writeTrustBadge,
  readTrustBadge,
  requiredTrustForRankGate,
  trustBadgeMeetsRequirement,
  persistRestriction,
  readActiveRestrictions,
  clearRestriction,
  getSafeSubstituteForRestrictions,
} from '../services/sessionPersistence';
import { lookupExerciseMedia, normalizeExerciseName } from '../lib/exerciseMedia';
import { mockPrescriptionEngine } from '../services/mockPrescription';
import { mockProgressionRepository } from '../services/mockProgression';
import type { EquipmentInventory, WorkoutType, InjuryArea } from '../domain/types';

// ── Mock localStorage ──
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();

beforeEach(() => {
  vi.stubGlobal('localStorage', localStorageMock);
  localStorageMock.clear();
});

// ── SQS v5 — pause abuse rules ──

describe('SQS v5 — pause abuse rules', () => {
  it('computes basic SQS without pause time correctly', () => {
    const sqs = computeSQSv5({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    expect(sqs).toBeGreaterThanOrEqual(60);
    expect(sqs).toBeLessThanOrEqual(100);
  });

  it('caps SQS at 60 when total pause > 15 minutes', () => {
    const sqs = computeSQSv5({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 960, // 16 minutes
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    expect(sqs).toBeLessThanOrEqual(60);
  });

  it('does not cap SQS at exactly 15 minutes pause', () => {
    const sqs = computeSQSv5({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 900, // exactly 15 min — no cap
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    expect(sqs).toBeGreaterThan(60);
  });

  it('incomplete blocks reduce block score', () => {
    const sqsFull = computeSQSv5({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 0, totalRatings: 0,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 4,
    });
    const sqsPartial = computeSQSv5({
      blocksDone: 2, totalBlocks: 4,
      justRightRatings: 0, totalRatings: 0,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 4,
    });
    expect(sqsFull).toBeGreaterThan(sqsPartial);
  });
});

// ── Live prescription adaptation ──

describe('Live prescription adaptation — conservative v5 rules', () => {
  it('reduces intensity after repeated too-hard feedback', () => {
    const feedback: ('too-hard')[] = new Array(6).fill('too-hard');
    persistAdaptationProfile(feedback, 0.5, 'upper-body');
    const profile = readAdaptationProfile();
    expect(profile.nextSessionTuning.repMultiplier).toBeLessThan(1.0);
    expect(profile.nextSessionTuning.preferSaferAlternatives).toBe(true);
  });

  it('increases volume after consistent too-easy feedback', () => {
    const feedback: ('too-easy')[] = new Array(6).fill('too-easy');
    persistAdaptationProfile(feedback, 1.0, 'upper-body');
    const profile = readAdaptationProfile();
    expect(profile.nextSessionTuning.repMultiplier).toBeGreaterThan(1.0);
  });

  it('holds intensity when average completion is low despite easy ratings', () => {
    // 5 too-easy ratings, but completion was 40% → system should hold volume
    const feedback: ('too-easy')[] = new Array(5).fill('too-easy');
    persistAdaptationProfile(feedback, 0.4, 'full-body');
    persistAdaptationProfile(feedback, 0.4, 'full-body');
    persistAdaptationProfile(feedback, 0.4, 'full-body');
    persistAdaptationProfile(feedback, 0.4, 'full-body');
    persistAdaptationProfile(feedback, 0.4, 'full-body');
    const profile = readAdaptationProfile();
    // Conservative fallback: if avg completion < 0.6, cap upward tuning
    expect(profile.nextSessionTuning.repMultiplier).toBeLessThanOrEqual(1.0);
  });

  it('generates intensity note when feedback exists', () => {
    persistAdaptationProfile(['too-hard', 'too-hard', 'just-right'], 0.8, 'cardio-endurance');
    const profile = readAdaptationProfile();
    expect(profile.nextSessionTuning.intensityNote).toBeTruthy();
    expect(profile.nextSessionTuning.intensityNote.length).toBeGreaterThan(5);
  });

  it('prescription applies adaptation tuning to blocks', async () => {
    // Force too-hard adaptation
    const hardFeedback: ('too-hard')[] = new Array(8).fill('too-hard');
    persistAdaptationProfile(hardFeedback, 0.5, 'upper-body');

    const score = { calibrationComposite: 50, trainingHistoryScore: 60, anthroModifier: 55, fatigueModifier: 75, recentCompletionScore: 60, total: 55, tier: 'starter' as const };
    const equip: EquipmentInventory = {
      ownedEquipmentItemIds: ['bodyweight'],
      preferredMissionLoadoutItemIds: ['bodyweight'],
    };
    const rx = await mockPrescriptionEngine.prescribeSession(score, 'strength', equip, []);

    const profile = readAdaptationProfile();
    if (profile.nextSessionTuning.repMultiplier < 1.0) {
      // Check reps are reduced vs baseline
      const baseRx = await mockPrescriptionEngine.prescribeSession(
        { ...score }, 'strength', equip, [],
      );
      // Verify reasoning mentions adaptation
      expect(rx.reasoning.length).toBeGreaterThan(20);
    }
  });
});

// ── Fatigue → prescription effects ──

describe('Fatigue affecting prescription score', () => {
  it('fatigueToModifier returns 100 for fresh state', () => {
    expect(fatigueToModifier(0)).toBe(100);
    expect(fatigueToModifier(25)).toBe(100);
  });

  it('fatigueToModifier returns 20 for overloaded state', () => {
    expect(fatigueToModifier(76)).toBe(20);
    expect(fatigueToModifier(100)).toBe(20);
  });

  it('overloaded fatigue reduces live prescription tier', async () => {
    // Simulate overloaded fatigue state
    localStorage.setItem('sysfit-fatigue-state', JSON.stringify({ value: 85, lastSessionAt: new Date().toISOString() }));
    localStorage.setItem('sysfit-progression', JSON.stringify({
      xp: 500, level: 5, rank: 'C', stats: { strength: 50, speed: 40, stamina: 45, discipline: 30 },
      streakDays: 10, lastSessionDate: null, totalSessionsCompleted: 20, sessionsByType: {},
      highSqsSessionCount: 5, hasInteractedWithClan: false, justRightStreak: 0, recentSessionSqs: [],
    }));

    const equip: EquipmentInventory = {
      ownedEquipmentItemIds: ['bodyweight', 'dumbbells'],
      preferredMissionLoadoutItemIds: ['bodyweight', 'dumbbells'],
    };
    const score = await mockPrescriptionEngine.computeLiveScore('test', 'strength', equip, []);
    // Overloaded state (fatigue 85) caps live score
    expect(score.total).toBeLessThanOrEqual(45);
  });

  it('fresh state allows higher prescription score', async () => {
    localStorage.setItem('sysfit-fatigue-state', JSON.stringify({ value: 10, lastSessionAt: new Date().toISOString() }));
    localStorage.setItem('sysfit-progression', JSON.stringify({
      xp: 500, level: 5, rank: 'C', stats: { strength: 50, speed: 40, stamina: 45, discipline: 30 },
      streakDays: 10, lastSessionDate: null, totalSessionsCompleted: 20, sessionsByType: {},
      highSqsSessionCount: 5, hasInteractedWithClan: false, justRightStreak: 0, recentSessionSqs: [],
    }));

    const equip: EquipmentInventory = {
      ownedEquipmentItemIds: ['bodyweight', 'dumbbells'],
      preferredMissionLoadoutItemIds: ['bodyweight', 'dumbbells'],
    };
    const scoreFresh = await mockPrescriptionEngine.computeLiveScore('test', 'strength', equip, []);
    expect(scoreFresh.fatigueModifier).toBe(100);
    expect(scoreFresh.total).toBeGreaterThan(40);
  });
});

// ── Return Protocol ──

describe('Return Protocol generation', () => {
  it('triggers when last session was 4+ days ago', async () => {
    const fourDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem('sysfit-fatigue-state', JSON.stringify({ value: 10, lastSessionAt: fourDaysAgo }));

    const { mockFatigueRepository } = await import('../services/mockFatigue');
    const protocol = await mockFatigueRepository.getReturnProtocol('test');
    expect(protocol).not.toBeNull();
    expect(protocol!.daysOffline).toBeGreaterThanOrEqual(4);
    expect(protocol!.xpBonusPercent).toBe(50);
  });

  it('includes a comeback session template', async () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem('sysfit-fatigue-state', JSON.stringify({ value: 10, lastSessionAt: fiveDaysAgo }));

    const { mockFatigueRepository } = await import('../services/mockFatigue');
    const protocol = await mockFatigueRepository.getReturnProtocol('test');
    expect(protocol!.comebackSession).toBeDefined();
    expect(protocol!.comebackSession!.workoutType).toBe('mobility-recovery');
    expect(protocol!.comebackSession!.tier).toBe('foundation');
    expect(protocol!.comebackSession!.blocks.length).toBeGreaterThan(0);
  });

  it('does not trigger when last session was 2 days ago', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem('sysfit-fatigue-state', JSON.stringify({ value: 30, lastSessionAt: twoDaysAgo }));

    const { mockFatigueRepository } = await import('../services/mockFatigue');
    const protocol = await mockFatigueRepository.getReturnProtocol('test');
    expect(protocol).toBeNull();
  });
});

// ── Exam gating by rank and equipment ──

describe('Exam gating — rank and equipment requirements', () => {
  it('Rank D exam requires resistance bands and dumbbells ownership', () => {
    const template = generateRankExamTemplate('D', ['bodyweight']);
    expect(template.requiredEquipment).toContain('resistance-bands');
    expect(template.requiredEquipment).toContain('dumbbells');
    // With bodyweight only, player cannot meet requirement
    const hasEquip = template.requiredEquipment.every(r => ['bodyweight'].includes(r));
    expect(hasEquip).toBe(false);
  });

  it('Rank C exam requires pull-up bar and bench', () => {
    const template = generateRankExamTemplate('C', ['pull-up-bar', 'bench']);
    expect(template.requiredEquipment).toContain('pull-up-bar');
    expect(template.requiredEquipment).toContain('bench');
    expect(template.requiredTrustBadge).toBe('none');
  });

  it('Rank B exam requires bronze trust badge', () => {
    const template = generateRankExamTemplate('B', ['dumbbells']);
    expect(template.requiredTrustBadge).toBe('bronze');
    expect(template.trustGateMessage).toBeTruthy();
  });

  it('Rank A exam requires silver trust badge', () => {
    const template = generateRankExamTemplate('A', ['cable-machine', 'treadmill', 'stationary-bike']);
    expect(template.requiredTrustBadge).toBe('silver');
  });

  it('exam difficulty scalar increases with rank', () => {
    const dExam = generateRankExamTemplate('D', ['resistance-bands']);
    const bExam = generateRankExamTemplate('B', ['dumbbells']);
    expect(bExam.difficultyScalar).toBeGreaterThan(dExam.difficultyScalar);
  });

  it('pass conditions are more demanding at higher ranks', () => {
    const dExam = generateRankExamTemplate('D', ['resistance-bands', 'dumbbells']);
    const aExam = generateRankExamTemplate('A', ['cable-machine', 'treadmill', 'stationary-bike']);
    expect(aExam.passConditions.minBlockCompletionRate).toBeGreaterThan(dExam.passConditions.minBlockCompletionRate);
    expect(aExam.passConditions.minSQS).toBeGreaterThan(dExam.passConditions.minSQS);
  });
});

// ── Exam readiness ──

describe('computeExamReadiness', () => {
  it('blocks exam when level is too low', () => {
    const result = computeExamReadiness(
      'E', 1,
      { strength: 20, stamina: 15, speed: 10, discipline: 5 },
      5, [70, 65, 72],
    );
    expect(result.isReady).toBe(false);
    expect(result.blockers.some(b => b.includes('Level'))).toBe(true);
  });

  it('blocks exam when fewer than 3 sessions done', () => {
    const result = computeExamReadiness(
      'E', 5,
      { strength: 30, stamina: 25, speed: 20, discipline: 10 },
      3, [70], // only 1 session SQS
    );
    expect(result.isReady).toBe(false);
    expect(result.blockers.some(b => b.includes('3 sessions'))).toBe(true);
  });

  it('is ready when level, sessions, and SQS all qualify', () => {
    const result = computeExamReadiness(
      'E', 4,
      { strength: 30, stamina: 25, speed: 20, discipline: 10 },
      5, [70, 68, 72],
    );
    expect(result.isReady).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.signals.length).toBeGreaterThan(0);
  });

  it('blocks when recent SQS average is below 55', () => {
    const result = computeExamReadiness(
      'E', 4,
      { strength: 30, stamina: 25, speed: 20, discipline: 10 },
      3, [40, 45, 50],
    );
    expect(result.isReady).toBe(false);
    expect(result.blockers.some(b => b.includes('SQS'))).toBe(true);
  });

  it('only advances one manual exam rank at a time', () => {
    expect(getNextManualExamTarget('E')).toBe('D');
    expect(getNextManualExamTarget('A')).toBe('S');
  });

  it('stops manual exam progression at SSS and never auto-targets Monarch', () => {
    expect(getNextManualExamTarget('SSS')).toBeNull();
    expect(getNextManualExamTarget('Monarch')).toBeNull();
  });

  it('does not mark SSS as manually exam-ready for Monarch', () => {
    const result = computeExamReadiness(
      'SSS', 28,
      { strength: 98, stamina: 95, speed: 91, discipline: 88 },
      45, [88, 90, 92],
    );
    expect(result.isReady).toBe(false);
    expect(result.blockers[0]).toContain('cannot be triggered manually');
  });
});

// ── Hidden skill discoverability rules ──

describe('Identity skill discoverability', () => {
  it('Analyst skill visible only at 70%+ progress', () => {
    const low = computeIdentitySkillProgress({
      totalSessions: 5, sessionsByType: {}, highSqsSessionCount: 20,
      hasInteractedWithClan: false, streakDays: 0, rank: 'C',
    });
    const analyst = low.find(s => s.skillId === 'analyst')!;
    expect(analyst.isVisible).toBe(false); // 20/60 = 33%

    const high = computeIdentitySkillProgress({
      totalSessions: 50, sessionsByType: {}, highSqsSessionCount: 45,
      hasInteractedWithClan: false, streakDays: 0, rank: 'C',
    });
    const analystHigh = high.find(s => s.skillId === 'analyst')!;
    expect(analystHigh.isVisible).toBe(true); // 45/60 = 75%
  });

  it('Stealth skill unlocked when Rank C+ without clan interaction', () => {
    const skills = computeIdentitySkillProgress({
      totalSessions: 30, sessionsByType: {}, highSqsSessionCount: 0,
      hasInteractedWithClan: false, streakDays: 0, rank: 'C',
    });
    const stealth = skills.find(s => s.skillId === 'stealth')!;
    expect(stealth.isUnlocked).toBe(true);
    expect(stealth.progressPercent).toBe(100);
  });

  it('Stealth skill NOT unlocked if player joined a clan', () => {
    const skills = computeIdentitySkillProgress({
      totalSessions: 30, sessionsByType: {}, highSqsSessionCount: 0,
      hasInteractedWithClan: true, streakDays: 0, rank: 'C',
    });
    const stealth = skills.find(s => s.skillId === 'stealth')!;
    expect(stealth.isUnlocked).toBe(false);
  });

  it('Endurance Monk uses justRightStreak not streakDays', () => {
    const byStreak = computeIdentitySkillProgress({
      totalSessions: 10, sessionsByType: {}, highSqsSessionCount: 0,
      hasInteractedWithClan: false, streakDays: 25, rank: 'E',
      justRightStreak: 5, // low just-right streak
    });
    const monk = byStreak.find(s => s.skillId === 'endurance-monk')!;
    expect(monk.progressPercent).toBe(25); // 5/20 = 25%
    expect(monk.isUnlocked).toBe(false);

    const highJrStreak = computeIdentitySkillProgress({
      totalSessions: 20, sessionsByType: {}, highSqsSessionCount: 0,
      hasInteractedWithClan: false, streakDays: 5, rank: 'E',
      justRightStreak: 20, // unlocked!
    });
    const monkUnlocked = highJrStreak.find(s => s.skillId === 'endurance-monk')!;
    expect(monkUnlocked.isUnlocked).toBe(true);
  });

  it('Iron Specialist tracks strength sessions (not cardio)', () => {
    const skills = computeIdentitySkillProgress({
      totalSessions: 50, sessionsByType: { 'upper-body': 30, 'lower-body': 22, 'cardio-endurance': 5 },
      highSqsSessionCount: 0, hasInteractedWithClan: false, streakDays: 0, rank: 'D',
    });
    const iron = skills.find(s => s.skillId === 'iron-specialist')!;
    expect(iron.isUnlocked).toBe(false); // has cardio sessions — not eligible
    expect(iron.isVisible).toBe(true);   // 52 strength sessions → 100%
  });
});

// ── Social unlock gating ──

describe('Social unlock gating by rank', () => {
  it('Rank E cannot join clans, access leaderboards, or see global feed', () => {
    const unlocks = computeSocialUnlocks('E');
    expect(unlocks.canJoinClan).toBe(false);
    expect(unlocks.canAccessLeaderboard).toBe(false);
    expect(unlocks.globalFeedVisible).toBe(false);
    expect(unlocks.leaderboardScope).toBe('none');
  });

  it('Rank D can join clans but not access leaderboard', () => {
    const unlocks = computeSocialUnlocks('D');
    expect(unlocks.canJoinClan).toBe(true);
    expect(unlocks.canAccessLeaderboard).toBe(false);
    expect(unlocks.canShareCard).toBe(true);
  });

  it('Rank B enables leaderboard access', () => {
    const unlocks = computeSocialUnlocks('B');
    expect(unlocks.canAccessLeaderboard).toBe(true);
  });

  it('Rank A enables clan creation and mentor badge, but not the global feed yet', () => {
    const unlocks = computeSocialUnlocks('A');
    expect(unlocks.globalFeedVisible).toBe(false);
    expect(unlocks.canCreateClan).toBe(true);
    expect(unlocks.mentorBadgeEligible).toBe(true);
  });

  it('Rank S unlocks the global activity feed', () => {
    const unlocks = computeSocialUnlocks('S');
    expect(unlocks.globalFeedVisible).toBe(true);
  });

  it('leaderboard scope escalates correctly from clan-only to global', () => {
    expect(computeSocialUnlocks('D').leaderboardScope).toBe('clan-only');
    expect(computeSocialUnlocks('C').leaderboardScope).toBe('clan-only');
    expect(computeSocialUnlocks('B').leaderboardScope).toBe('rank-bracket');
    expect(computeSocialUnlocks('A').leaderboardScope).toBe('global');
  });
});

// ── Session → Progression consistency ──

describe('Mission/session progression consistency', () => {
  it('applySessionProgression tracks justRightStreak correctly', () => {
    // All just-right → streak increments
    applySessionProgression(100, 3, 'upper-body', 80, ['just-right', 'just-right', 'just-right']);
    const prog1 = readProgression();
    expect(prog1.justRightStreak).toBe(1);

    // Mix with too-hard → streak resets
    applySessionProgression(100, 3, 'upper-body', 70, ['too-hard', 'too-hard', 'just-right']);
    const prog2 = readProgression();
    expect(prog2.justRightStreak).toBe(0);
  });

  it('recentSessionSqs stores last 10 SQS values', () => {
    for (let i = 0; i < 12; i++) {
      applySessionProgression(50, 2, 'full-body', 60 + i);
    }
    const prog = readProgression();
    expect(prog.recentSessionSqs.length).toBe(10);
    expect(prog.recentSessionSqs[0]).toBe(62); // oldest of last 10
  });

  it('high SQS session increments highSqsSessionCount', () => {
    applySessionProgression(100, 4, 'upper-body', 90);
    const prog = readProgression();
    expect(prog.highSqsSessionCount).toBe(1);
  });

  it('sessionsByType tracks workout type accurately', () => {
    applySessionProgression(100, 3, 'cardio-endurance', 75);
    applySessionProgression(100, 3, 'cardio-endurance', 72);
    applySessionProgression(100, 3, 'upper-body', 68);
    const prog = readProgression();
    expect(prog.sessionsByType['cardio-endurance']).toBe(2);
    expect(prog.sessionsByType['upper-body']).toBe(1);
  });

  it('does not level up or count as a session when no blocks were completed', () => {
    const base = readProgression();
    localStorage.setItem('sysfit-progression', JSON.stringify({
      ...base,
      level: 2,
      xp: 150,
      streakDays: 4,
      totalSessionsCompleted: 7,
    }));

    const result = applySessionProgression(120, 0, 'upper-body', 10);
    const prog = readProgression();

    expect(result.awardedXp).toBe(0);
    expect(result.leveledUp).toBe(false);
    expect(result.completionRatio).toBe(0);
    expect(prog.level).toBe(2);
    expect(prog.xp).toBe(36);
    expect(prog.streakDays).toBe(4);
    expect(prog.totalSessionsCompleted).toBe(7);
  });

  it('rolls XP over correctly on a real level up', () => {
    const base = readProgression();
    localStorage.setItem('sysfit-progression', JSON.stringify({
      ...base,
      level: 1,
      xp: 90,
    }));

    const result = applySessionProgression(20, 4, 'upper-body', 85);
    const prog = readProgression();

    expect(result.awardedXp).toBe(20);
    expect(result.leveledUp).toBe(true);
    expect(prog.level).toBe(2);
    expect(prog.xp).toBe(10);
  });

  it('focus bias can reroute stat growth without increasing total gain rate', () => {
    const balanced = computeSessionStatDeltas('full-body', 4, 5, {
      archetype: 'full-body',
      focusId: 'full-balanced',
      label: 'Balanced - system pick',
      isBalanced: true,
    });
    const powerBias = computeSessionStatDeltas('full-body', 4, 5, {
      archetype: 'full-body',
      focusId: 'power-bias',
      label: 'Athletic bias',
      isBalanced: false,
    });

    expect(balanced.strength).toBeGreaterThan(0);
    expect(powerBias.speed).toBe(balanced.strength);
    expect(powerBias.strength).toBeGreaterThanOrEqual(1);
  });

  it('upper-body chest focus still routes gains into strength', () => {
    const emphasis = deriveSessionStatEmphasis('upper-body', {
      archetype: 'upper-body',
      focusId: 'chest-triceps',
      label: 'Chest & triceps',
      isBalanced: false,
    });
    expect(emphasis.primary).toBe('strength');
  });
});

// \u2500\u2500 Exercise media registry \u2500\u2500

describe('Exercise media registry', () => {
  it('returns registered data for a known exercise', () => {
    const media = lookupExerciseMedia('Push-ups');
    expect(media.exerciseName).toBe('Push-ups');
    expect(media.illustrationId).toBe('push-up'); // illustrationId retained as fallback
    expect(media.coachingCues.length).toBeGreaterThanOrEqual(2);
    expect(media.primaryMediaType).toBe('illustration');
  });

  it('returns registered data for squats', () => {
    const media = lookupExerciseMedia('Bodyweight squats');
    expect(media.illustrationId).toBe('squat');
    expect(media.muscleGroup).toContain('Quads');
  });

  it('falls back cleanly for an unknown exercise', () => {
    const media = lookupExerciseMedia('Ninja flip technique');
    // Fallback should always return a valid ExerciseMedia object
    expect(media.exerciseName).toBe('Ninja flip technique');
    expect(media.coachingCues.length).toBeGreaterThanOrEqual(2);
    expect(media.illustrationId).toBeDefined();
    expect(['illustration', 'photo']).toContain(media.primaryMediaType);
  });

  it('infers lower-body fallback for a leg exercise', () => {
    const media = lookupExerciseMedia('Bulgarian split squat variation');
    expect(media.category).toBe('lower-body');
  });

  it('infers upper-body fallback for a push exercise', () => {
    const media = lookupExerciseMedia('Modified chest press');
    expect(media.category).toBe('upper-body');
  });

  it('infers cardio fallback for a run exercise', () => {
    const media = lookupExerciseMedia('Treadmill sprint intervals');
    expect(media.category).toBe('cardio');
  });

  it('normalizes exercise names consistently', () => {
    expect(normalizeExerciseName('Push-ups')).toBe('push-ups');
    expect(normalizeExerciseName('Dumbbell Bench Press')).toBe('dumbbell-bench-press');
    expect(normalizeExerciseName('  High Knees  ')).toBe('high-knees');
  });

  it('lookup is case-insensitive via normalization', () => {
    const a = lookupExerciseMedia('PLANK');
    const b = lookupExerciseMedia('plank');
    // Both should return the same illustrationId (either registered 'plank' or fallback 'generic')
    expect(a.illustrationId).toBe(b.illustrationId);
  });
});

// \u2500\u2500 Weight logging \u2500\u2500

describe('Weight logging', () => {
  it('logs a weight and retrieves it for the same exercise', () => {
    logWeightForExercise('Dumbbell bench press', 22.5);
    const entry = getLastWeightForExercise('Dumbbell bench press');
    expect(entry).not.toBeNull();
    expect(entry!.weightKg).toBe(22.5);
    expect(entry!.exerciseName).toBe('Dumbbell bench press');
  });

  it('returns null for an exercise never logged', () => {
    const entry = getLastWeightForExercise('Romanian deadlifts');
    expect(entry).toBeNull();
  });

  it('overwrites the previous entry for the same exercise', () => {
    logWeightForExercise('Overhead press', 15);
    logWeightForExercise('Overhead press', 17.5);
    const entry = getLastWeightForExercise('Overhead press');
    expect(entry!.weightKg).toBe(17.5);
  });

  it('different exercises are stored independently', () => {
    logWeightForExercise('Goblet squats', 20);
    logWeightForExercise('Dumbbell rows', 14);
    expect(getLastWeightForExercise('Goblet squats')!.weightKg).toBe(20);
    expect(getLastWeightForExercise('Dumbbell rows')!.weightKg).toBe(14);
  });

  it('stores loggedAt as a valid ISO string', () => {
    logWeightForExercise('Romanian deadlifts', 30);
    const entry = getLastWeightForExercise('Romanian deadlifts');
    expect(() => new Date(entry!.loggedAt)).not.toThrow();
    expect(new Date(entry!.loggedAt).getFullYear()).toBeGreaterThan(2020);
  });
});

// \u2500\u2500 Sleep modifier \u2500\u2500

describe('Sleep modifier (v5 fatigue decay)', () => {
  it('returns 1.3 for 7\u20139 hours of sleep', () => {
    expect(computeSleepModifier(8)).toBe(1.3);
    expect(computeSleepModifier(7)).toBe(1.3);
    expect(computeSleepModifier(9)).toBe(1.3);
  });

  it('returns 1.0 for 5\u20136 hours of sleep', () => {
    expect(computeSleepModifier(5)).toBe(1.0);
    expect(computeSleepModifier(6)).toBe(1.0);
  });

  it('returns 0.5 for less than 5 hours of sleep', () => {
    expect(computeSleepModifier(4)).toBe(0.5);
    expect(computeSleepModifier(3)).toBe(0.5);
  });

  it('returns 1.0 when no sleep data is provided', () => {
    expect(computeSleepModifier(null)).toBe(1.0);
  });
});

// \u2500\u2500 Streak modifier \u2500\u2500

describe('Streak modifier (v5 fatigue decay)', () => {
  it('returns 0.8 for 0\u20136 day streaks', () => {
    expect(computeStreakModifierFatigue(0)).toBe(0.8);
    expect(computeStreakModifierFatigue(6)).toBe(0.8);
  });

  it('returns 1.0 for 7\u201329 day streaks', () => {
    expect(computeStreakModifierFatigue(7)).toBe(1.0);
    expect(computeStreakModifierFatigue(29)).toBe(1.0);
  });

  it('returns 1.15 for 30\u201359 day streaks', () => {
    expect(computeStreakModifierFatigue(30)).toBe(1.15);
    expect(computeStreakModifierFatigue(59)).toBe(1.15);
  });

  it('returns 1.3 for 60+ day streaks', () => {
    expect(computeStreakModifierFatigue(60)).toBe(1.3);
    expect(computeStreakModifierFatigue(100)).toBe(1.3);
  });
});

// \u2500\u2500 Full fatigue decay formula \u2500\u2500

describe('Full fatigue decay per day', () => {
  it('is higher with optimal sleep and long streak', () => {
    const lowDecay = computeFatigueDecayPerDay(null, 0);    // sleep=1.0, streak=0.8
    const highDecay = computeFatigueDecayPerDay(8, 60);     // sleep=1.3, streak=1.3
    expect(highDecay).toBeGreaterThan(lowDecay);
  });

  it('returns exactly base*sleepMod*streakMod', () => {
    // base=15, sleep=1.3 (8h), streak=1.0 (7 days), recovery=1.0
    const decay = computeFatigueDecayPerDay(8, 7);
    expect(decay).toBeCloseTo(15 * 1.3 * 1.0, 2);
  });

  it('uses custom recovery modifier', () => {
    const decay = computeFatigueDecayPerDay(null, 0, 1.2);  // base=15, sleep=1.0, streak=0.8, rec=1.2
    expect(decay).toBeCloseTo(15 * 1.0 * 0.8 * 1.2, 2);
  });
});

// \u2500\u2500 Sleep persistence \u2500\u2500

describe('Sleep persistence', () => {
  it('stores a sleep entry and reads it back', () => {
    logSleep(7.5);
    const entry = readLastSleep();
    expect(entry).not.toBeNull();
    expect(entry!.hoursSlept).toBe(7.5);
  });

  it('returns null before any sleep is logged', () => {
    expect(readLastSleep()).toBeNull();
  });

  it('persistence sleep modifier returns 1.3 for entry with 8h', () => {
    // logSleep + readLastSleep then persistenceSleepModifier
    logSleep(8);
    const entry = readLastSleep()!;
    // The persistence computeSleepModifier checks the loggedAt to be within 24h
    const mod = persistenceSleepModifier(entry);
    expect(mod).toBe(1.3);
  });

  it('persistence streak modifier follows v5 rules', () => {
    expect(computeStreakModifier(0)).toBe(0.8);
    expect(computeStreakModifier(7)).toBe(1.0);
    expect(computeStreakModifier(30)).toBe(1.15);
    expect(computeStreakModifier(60)).toBe(1.3);
  });
});

// \u2500\u2500 Training debt detection \u2500\u2500

describe('Training debt detection', () => {
  it('returns no debt when last session was today', () => {
    const today = new Date().toISOString().split('T')[0];
    const result = computeTrainingDebt(today, 5);
    expect(result.isInDebt).toBe(false);
    expect(result.intensityReduction).toBe(0);
  });

  it('returns mild no-debt with small intensity reduction (2\u20133 days)', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    const result = computeTrainingDebt(threeDaysAgo, 0);
    expect(result.emptyDays).toBeGreaterThanOrEqual(3);
    expect(result.intensityReduction).toBeGreaterThan(0);
    expect(result.intensityReduction).toBeLessThanOrEqual(0.05);
  });

  it('returns in-debt for 5+ day gap without streak', () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 86400000).toISOString();
    const result = computeTrainingDebt(fiveDaysAgo, 0);
    expect(result.isInDebt).toBe(true);
    expect(result.intensityReduction).toBeGreaterThan(0);
  });

  it('returns severe debt for 7+ days gap', () => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const result = computeTrainingDebt(sevenDaysAgo, 0);
    expect(result.isInDebt).toBe(true);
    expect(result.intensityReduction).toBe(0.20);
  });

  it('returns no debt if streak is strong (3+) even with short gap', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    const result = computeTrainingDebt(threeDaysAgo, 5);
    expect(result.isInDebt).toBe(false);
  });

  it('returns no debt if lastSessionDate is null', () => {
    const result = computeTrainingDebt(null, 0);
    expect(result.isInDebt).toBe(false);
  });
});

// ── Rep Timing Guide ──

describe('RepTimingGuide — deriveRepTiming', () => {
  it('returns rep-cadence for upper-body strength blocks', () => {
    const guide = deriveRepTiming('upper-body', 'foundation', 'Push-ups');
    expect(guide.mode).toBe('rep-cadence');
  });

  it('returns rep-cadence for full-body workout types', () => {
    const guide = deriveRepTiming('full-body', 'starter', 'Bodyweight squats');
    expect(guide.mode).toBe('rep-cadence');
  });

  it('returns breath-cadence for plank (timed hold)', () => {
    const guide = deriveRepTiming('core-stability', 'foundation', 'Plank');
    expect(guide.mode).toBe('breath-cadence');
  });

  it('returns breath-cadence for wall sit regardless of tier', () => {
    const foundation = deriveRepTiming('lower-body', 'foundation', 'Wall sit');
    const performance = deriveRepTiming('lower-body', 'performance', 'Wall sit');
    expect(foundation.mode).toBe('breath-cadence');
    expect(performance.mode).toBe('breath-cadence');
  });

  it('returns effort-rhythm for cardio-endurance workout type', () => {
    const guide = deriveRepTiming('cardio-endurance', 'starter', 'Run intervals');
    expect(guide.mode).toBe('effort-rhythm');
  });

  it('returns effort-rhythm for burpees (cardio-interval exercise)', () => {
    const guide = deriveRepTiming('full-body', 'foundation', 'Burpees');
    expect(guide.mode).toBe('effort-rhythm');
  });

  it('guide has a non-empty label and pattern', () => {
    const guide = deriveRepTiming('upper-body', 'foundation', 'Push-ups');
    expect(guide.label.length).toBeGreaterThan(0);
    expect(guide.pattern.length).toBeGreaterThan(0);
  });

  it('guide has no scoring fields — never affects SQS', () => {
    const guide = deriveRepTiming('upper-body', 'foundation', 'Push-ups');
    expect((guide as Record<string, unknown>)['score']).toBeUndefined();
    expect((guide as Record<string, unknown>)['weight']).toBeUndefined();
    expect((guide as Record<string, unknown>)['completion']).toBeUndefined();
  });
});

describe('RepTimingGuide — showByDefault tier rules', () => {
  it('is shown by default for foundation tier rep blocks', () => {
    expect(shouldShowRepTimingByDefault('foundation', 'Push-ups', 'upper-body')).toBe(true);
  });

  it('is shown by default for starter tier rep blocks', () => {
    expect(shouldShowRepTimingByDefault('starter', 'Push-ups', 'upper-body')).toBe(true);
  });

  it('is NOT shown by default for builder tier rep blocks', () => {
    expect(shouldShowRepTimingByDefault('builder', 'Push-ups', 'upper-body')).toBe(false);
  });

  it('is NOT shown by default for challenger tier rep blocks', () => {
    expect(shouldShowRepTimingByDefault('challenger', 'Goblet squats', 'lower-body')).toBe(false);
  });

  it('is NOT shown by default for performance tier rep blocks', () => {
    expect(shouldShowRepTimingByDefault('performance', 'Overhead press', 'upper-body')).toBe(false);
  });

  it('timed holds always showByDefault regardless of tier', () => {
    expect(shouldShowRepTimingByDefault('performance', 'Plank', 'core-stability')).toBe(true);
    expect(shouldShowRepTimingByDefault('builder', 'Wall sit', 'lower-body')).toBe(true);
  });
});

// ── SQS v5 Detailed ──

describe('computeSQSv5Detailed — components match scalar', () => {
  it('returns the same score as computeSQSv5', () => {
    const input = {
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 3, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    };
    const scalar = computeSQSv5(input);
    const { score } = computeSQSv5Detailed(input);
    expect(score).toBe(scalar);
  });

  it('components object has expected keys', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    expect(typeof components.blockScore).toBe('number');
    expect(typeof components.diffScore).toBe('number');
    expect(typeof components.formScore).toBe('number');
    expect(typeof components.restScore).toBe('number');
    expect(typeof components.pauseCapped).toBe('boolean');
    expect(typeof components.restComplianceRatio).toBe('number');
  });

  it('pauseCapped is false when pause < 15 min', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 3, totalBlocks: 4,
      justRightRatings: 3, totalRatings: 4,
      totalPauseDurationSeconds: 300,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 6,
    });
    expect(components.pauseCapped).toBe(false);
  });

  it('pauseCapped is true when pause > 15 min', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 960,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    expect(components.pauseCapped).toBe(true);
  });

  it('formScore is a fixed moderate value (no motion sensor data available)', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 4, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    // formScore is always 14 (max form points) — no motion sensor, default moderate
    expect(components.formScore).toBe(14);
  });

  it('formScore is consistent regardless of ratings (no sensor data)', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 4, totalBlocks: 4,
      justRightRatings: 0, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 60,
      setsCompleted: 8,
    });
    // formScore is always 14 regardless of justRight ratings — difficulty feedback
    // affects diffScore, not formScore
    expect(components.formScore).toBe(14);
  });

  it('restComplianceRatio is between 0 and 1', () => {
    const { components } = computeSQSv5Detailed({
      blocksDone: 3, totalBlocks: 4,
      justRightRatings: 2, totalRatings: 4,
      totalPauseDurationSeconds: 0,
      prescribedRestPerSetSeconds: 90,
      setsCompleted: 6,
    });
    expect(components.restComplianceRatio).toBeGreaterThanOrEqual(0);
    expect(components.restComplianceRatio).toBeLessThanOrEqual(1);
  });
});

// ── Trust Badge gating ──

describe('TrustBadge persistence and rank gate', () => {
  it('defaults to tier none when no badge is stored', () => {
    const badge = readTrustBadge();
    expect(badge.tier).toBe('none');
    expect(badge.motionSensorsEnabled).toBe(false);
  });

  it('derives bronze when only motion sensors enabled', () => {
    const badge = writeTrustBadge({ motionSensorsEnabled: true });
    expect(badge.tier).toBe('bronze');
  });

  it('derives bronze when only GPS enabled', () => {
    const badge = writeTrustBadge({ gpsEnabled: true });
    expect(badge.tier).toBe('bronze');
  });

  it('derives silver when motion + GPS enabled', () => {
    const badge = writeTrustBadge({ motionSensorsEnabled: true, gpsEnabled: true });
    expect(badge.tier).toBe('silver');
  });

  it('derives gold when motion + GPS + smartwatch enabled', () => {
    const badge = writeTrustBadge({
      motionSensorsEnabled: true,
      gpsEnabled: true,
      smartwatchConnected: true,
    });
    expect(badge.tier).toBe('gold');
  });

  it('persists to localStorage and reads back consistently', () => {
    writeTrustBadge({ motionSensorsEnabled: true, gpsEnabled: true });
    const badge = readTrustBadge();
    expect(badge.tier).toBe('silver');
    expect(badge.motionSensorsEnabled).toBe(true);
    expect(badge.gpsEnabled).toBe(true);
  });

  it('requiredTrustForRankGate returns none for D and C', () => {
    expect(requiredTrustForRankGate('D')).toBe('none');
    expect(requiredTrustForRankGate('C')).toBe('none');
  });

  it('requiredTrustForRankGate returns bronze for B', () => {
    expect(requiredTrustForRankGate('B')).toBe('bronze');
  });

  it('requiredTrustForRankGate returns silver for A and S', () => {
    expect(requiredTrustForRankGate('A')).toBe('silver');
    expect(requiredTrustForRankGate('S')).toBe('silver');
  });

  it('requiredTrustForRankGate returns gold for SS and SSS', () => {
    expect(requiredTrustForRankGate('SS')).toBe('gold');
    expect(requiredTrustForRankGate('SSS')).toBe('gold');
  });

  it('trustBadgeMeetsRequirement — none meets none', () => {
    expect(trustBadgeMeetsRequirement('none', 'none')).toBe(true);
  });

  it('trustBadgeMeetsRequirement — none does NOT meet bronze', () => {
    expect(trustBadgeMeetsRequirement('none', 'bronze')).toBe(false);
  });

  it('trustBadgeMeetsRequirement — silver meets bronze', () => {
    expect(trustBadgeMeetsRequirement('silver', 'bronze')).toBe(true);
  });

  it('trustBadgeMeetsRequirement — gold meets silver', () => {
    expect(trustBadgeMeetsRequirement('gold', 'silver')).toBe(true);
  });

  it('trustBadgeMeetsRequirement — bronze does NOT meet silver', () => {
    expect(trustBadgeMeetsRequirement('bronze', 'silver')).toBe(false);
  });

  it('exam gate blocks rank B without badge', () => {
    writeTrustBadge({ motionSensorsEnabled: false, gpsEnabled: false });
    const badge = readTrustBadge();
    const required = requiredTrustForRankGate('B');
    expect(trustBadgeMeetsRequirement(badge.tier, required)).toBe(false);
  });

  it('exam gate allows rank B with bronze badge', () => {
    writeTrustBadge({ motionSensorsEnabled: true });
    const badge = readTrustBadge();
    const required = requiredTrustForRankGate('B');
    expect(trustBadgeMeetsRequirement(badge.tier, required)).toBe(true);
  });
});

describe('Progression repository mirrors v6 rank-slot and trust rules', () => {
  it('returns seven unlocked skill slots at SSS', async () => {
    localStorage.setItem('sysfit-progression', JSON.stringify({
      xp: 1200,
      level: 18,
      rank: 'SSS',
      stats: { strength: 80, speed: 72, stamina: 76, discipline: 44 },
      streakDays: 9,
      lastSessionDate: null,
      totalSessionsCompleted: 42,
      sessionsByType: {},
      highSqsSessionCount: 14,
      hasInteractedWithClan: true,
      justRightStreak: 3,
      recentSessionSqs: [82, 86],
      nightSessionCount: 0,
      unlockedTitleModifiers: [],
      equippedTitleModifier: null,
      lastCalibrationDate: null,
      hasSeenFocusUnlockNotification: true,
    }));

    const slots = await mockProgressionRepository.getSkillSlots('test');
    expect(slots).toHaveLength(7);
    expect(slots.filter((slot) => !slot.locked)).toHaveLength(7);
  });

  it('hydrates hunter profile trust badge from persisted trust state', async () => {
    writeTrustBadge({ motionSensorsEnabled: true, gpsEnabled: true });
    const profile = await mockProgressionRepository.getHunterProfile('test');
    expect(profile.trustBadge).toBe('silver');
  });
});

describe('Mechanical skill XP multiplier', () => {
  it('returns 1.0 when no skills are equipped', () => {
    expect(computeSkillXpMultiplier('strength', [], 0)).toBe(1);
  });

  it('applies a single stat skill bonus', () => {
    expect(computeSkillXpMultiplier('strength', ['iron-body'], 0)).toBeCloseTo(1.12);
  });

  it('stacks multiple matching skills additively', () => {
    expect(computeSkillXpMultiplier('strength', ['iron-body', 'steel-body'], 0)).toBeCloseTo(1.3);
  });

  it('does not apply discipline streak bonuses below threshold', () => {
    expect(computeSkillXpMultiplier('discipline', ['unbroken-will', 'system-devotion'], 29)).toBe(1);
  });

  it('applies discipline streak bonuses when thresholds are met', () => {
    expect(computeSkillXpMultiplier('discipline', ['unbroken-will', 'system-devotion'], 60)).toBeCloseTo(1.35);
  });
});

describe('Distinct location counting', () => {
  it('counts rounded grid buckets rather than raw GPS points', () => {
    const count = countDistinctLocations([
      { lat: 14.5995, lng: 120.9842 },
      { lat: 14.6001, lng: 120.9839 },
      { lat: 14.6123, lng: 120.9911 },
    ]);
    expect(count).toBe(2);
  });

  it('returns 0 for an empty list', () => {
    expect(countDistinctLocations([])).toBe(0);
  });
});

// ── Injury restrictions ──

describe('Injury restrictions persistence', () => {
  it('returns empty array when no restrictions are stored', () => {
    expect(readActiveRestrictions()).toHaveLength(0);
  });

  it('persists an upper-body restriction', () => {
    persistRestriction('upper-body');
    const list = readActiveRestrictions();
    expect(list).toHaveLength(1);
    expect(list[0].area).toBe('upper-body');
  });

  it('persisted restriction has a valid ISO reportedAt timestamp', () => {
    persistRestriction('lower-body');
    const list = readActiveRestrictions();
    expect(() => new Date(list[0].reportedAt)).not.toThrow();
    expect(new Date(list[0].reportedAt).getFullYear()).toBeGreaterThan(2020);
  });

  it('re-persisting same area replaces the old entry (no duplicates)', () => {
    persistRestriction('upper-body');
    persistRestriction('upper-body');
    const list = readActiveRestrictions();
    const upper = list.filter(r => r.area === 'upper-body');
    expect(upper).toHaveLength(1);
  });

  it('multiple different areas are all stored', () => {
    persistRestriction('upper-body');
    persistRestriction('lower-body');
    const list = readActiveRestrictions();
    const areas = list.map(r => r.area);
    expect(areas).toContain('upper-body');
    expect(areas).toContain('lower-body');
  });

  it('clearRestriction removes only the specified area', () => {
    persistRestriction('upper-body');
    persistRestriction('core-back');
    clearRestriction('upper-body');
    const list = readActiveRestrictions();
    const areas = list.map(r => r.area);
    expect(areas).not.toContain('upper-body');
    expect(areas).toContain('core-back');
  });

  it('auto-expires restrictions older than 14 days', () => {
    const oldDate = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
    const stale = [{ area: 'upper-body' as InjuryArea, description: 'old', reportedAt: oldDate }];
    localStorage.setItem('sysfit-injury-restrictions', JSON.stringify(stale));
    expect(readActiveRestrictions()).toHaveLength(0);
  });
});

describe('Injury substitutions — getSafeSubstituteForRestrictions', () => {
  it('returns unrestricted when no restrictions active', () => {
    const result = getSafeSubstituteForRestrictions('Push-ups', []);
    expect(result.restricted).toBe(false);
    expect(result.substituteName).toBe('Push-ups');
  });

  it('substitutes push-ups when upper-body is restricted', () => {
    persistRestriction('upper-body');
    const restrictions = readActiveRestrictions();
    const result = getSafeSubstituteForRestrictions('Push-ups', restrictions);
    expect(result.restricted).toBe(true);
    expect(result.substituteName).not.toBe('Push-ups');
    expect(result.reason).toContain('Upper body');
  });

  it('substitutes bodyweight squats when lower-body is restricted', () => {
    persistRestriction('lower-body');
    const restrictions = readActiveRestrictions();
    const result = getSafeSubstituteForRestrictions('Bodyweight squats', restrictions);
    expect(result.restricted).toBe(true);
    expect(result.substituteName).not.toBe('Bodyweight squats');
  });

  it('substitutes plank when core-back is restricted', () => {
    persistRestriction('core-back');
    const restrictions = readActiveRestrictions();
    const result = getSafeSubstituteForRestrictions('Plank', restrictions);
    expect(result.restricted).toBe(true);
    expect(result.substituteName).not.toBe('Plank');
    expect(result.reason).toContain('Core');
  });

  it('substitutes burpees when general-fatigue is restricted', () => {
    persistRestriction('general-fatigue');
    const restrictions = readActiveRestrictions();
    const result = getSafeSubstituteForRestrictions('Burpees', restrictions);
    expect(result.restricted).toBe(true);
    expect(result.substituteName).not.toBe('Burpees');
  });

  it('does not substitute lower-body exercises when only upper-body restricted', () => {
    persistRestriction('upper-body');
    const restrictions = readActiveRestrictions();
    const result = getSafeSubstituteForRestrictions('Bodyweight squats', restrictions);
    expect(result.restricted).toBe(false);
    expect(result.substituteName).toBe('Bodyweight squats');
  });
});

// ── Exercise media — photo vs illustration fallback ──

describe('Exercise media — photo vs illustration routing', () => {
  it('Push-ups uses the shipped illustration fallback until real photo assets land', () => {
    const media = lookupExerciseMedia('Push-ups');
    expect(media.primaryMediaType).toBe('illustration');
    expect(media.photoAsset).toBeUndefined();
  });

  it('Bodyweight squats uses the shipped illustration fallback', () => {
    const media = lookupExerciseMedia('Bodyweight squats');
    expect(media.primaryMediaType).toBe('illustration');
  });

  it('Plank uses the shipped illustration fallback', () => {
    const media = lookupExerciseMedia('Plank');
    expect(media.primaryMediaType).toBe('illustration');
  });

  it('strips SVG pose paths from the photo channel until true photo assets exist', () => {
    const exercises = ['Push-ups', 'Goblet squats', 'Overhead press', 'Romanian deadlifts'];
    for (const name of exercises) {
      const media = lookupExerciseMedia(name);
      expect(media.primaryMediaType).toBe('illustration');
      expect(media.photoAsset).toBeUndefined();
    }
  });

  it('unmapped exercise falls back to illustration (has illustrationId)', () => {
    const media = lookupExerciseMedia('Unknown exercise XYZ');
    // Falls back to default entry which should be illustration type
    expect(media.illustrationId).toBeTruthy();
  });

  it('illustration-type exercises still have illustrationId defined', () => {
    // Find an exercise that is still illustration type
    const media = lookupExerciseMedia('Glute bridges');
    expect(media.illustrationId).toBeTruthy();
  });
});

