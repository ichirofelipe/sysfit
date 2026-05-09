// ──────────────────────────────────────────────
// Mock Progression Repository
// ──────────────────────────────────────────────

import type { ProgressionRepository } from '../domain/contracts';
import type { HunterProfileCard, StatBlock, RankState, SkillSlot, FatigueSnapshot, Rank } from '../domain/types';
import { readProgression, readFatigue, readTrustBadge } from './sessionPersistence';
import { useAuthStore } from '../stores/useAuthStore';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function fatigueValueToState(value: number): 'fresh' | 'active' | 'strained' | 'overloaded' {
  if (value <= 25) return 'fresh';
  if (value <= 50) return 'active';
  if (value <= 75) return 'strained';
  return 'overloaded';
}

const RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch'];

const RANK_TITLES: Record<Rank, string> = {
  E: 'Unranked Hunter',
  D: 'Initiate',
  C: 'Hunter',
  B: 'Elite Hunter',
  A: 'Apex Hunter',
  S: 'Apex Sovereign',
  SS: 'National Level',
  SSS: 'National Elite',
  Monarch: 'Monarch',
};

const SLOT_UNLOCK_PLAN: Array<{ slotIndex: number; requiredRank: Rank; levelRequired: number }> = [
  { slotIndex: 0, requiredRank: 'E', levelRequired: 1 },
  { slotIndex: 1, requiredRank: 'D', levelRequired: 8 },
  { slotIndex: 2, requiredRank: 'C', levelRequired: 15 },
  { slotIndex: 3, requiredRank: 'B', levelRequired: 24 },
  { slotIndex: 4, requiredRank: 'A', levelRequired: 35 },
  { slotIndex: 5, requiredRank: 'SS', levelRequired: 50 },
  { slotIndex: 6, requiredRank: 'SSS', levelRequired: 65 },
  // Monarch is effectively unlimited in the GDD. The current UI can render one overflow slot cleanly.
  { slotIndex: 7, requiredRank: 'Monarch', levelRequired: 80 },
];

const SKILL_NAME_MAP: Record<string, string> = {
  'iron-body': 'Iron Body',
  'steel-body': 'Steel Body',
  'titan-body': 'Titan Body',
  'quick-step': 'Quick Step',
  'velocity-boost': 'Velocity Boost',
  'ghost-step': 'Ghost Step',
  'endurance-core': 'Endurance Core',
  'second-wind': 'Second Wind',
  'iron-lungs': 'Iron Lungs',
  'unbroken-will': 'Unbroken Will',
  'system-devotion': 'System Devotion',
  'absolute-focus': 'Absolute Focus',
};

function rankIndex(rank: Rank): number {
  return RANK_ORDER.indexOf(rank);
}

function buildSkillSlots(rank: Rank, equippedSkillIds: string[] = []): SkillSlot[] {
  const visibleSlotCount = rank === 'Monarch'
    ? SLOT_UNLOCK_PLAN.length
    : SLOT_UNLOCK_PLAN.findIndex((slot) => slot.requiredRank === 'Monarch');

  return SLOT_UNLOCK_PLAN.slice(0, visibleSlotCount).map((slot, index) => {
    const unlocked = rankIndex(rank) >= rankIndex(slot.requiredRank);
    const equippedSkillId = unlocked ? equippedSkillIds[index] ?? null : null;
    return {
      slotIndex: slot.slotIndex,
      skillId: equippedSkillId,
      skillName: equippedSkillId ? SKILL_NAME_MAP[equippedSkillId] ?? equippedSkillId : null,
      locked: !unlocked,
      levelRequired: slot.levelRequired,
    };
  });
}

export const mockProgressionRepository: ProgressionRepository = {
  async getHunterProfile(_userId: string): Promise<HunterProfileCard> {
    await delay(MOCK_DELAY);
    const prog = readProgression();
    const trustBadge = readTrustBadge();
    const rank = prog.rank as Rank;
    const currentUser = useAuthStore.getState().currentUser;
    return {
      userId: _userId,
      name: currentUser?.name ?? 'Hunter',
      rank,
      level: prog.level,
      title: RANK_TITLES[rank] ?? 'Unranked Hunter',
      bodyProfile: currentUser?.bodyProfile ?? 'balanced',
      equippedSkills: buildSkillSlots(rank, prog.equippedSkillIds ?? []),
      stats: prog.stats,
      streakDays: prog.streakDays,
      trustBadge: trustBadge.tier,
    };
  },

  async updateStats(_userId: string, _stats: StatBlock): Promise<void> {
    await delay(MOCK_DELAY);
    // In real impl, persist to backend
  },

  async getRankState(_userId: string): Promise<RankState> {
    await delay(MOCK_DELAY);
    const prog = readProgression();
    const xpToNext = Math.floor(100 * Math.pow(1.15, prog.level - 1));
    const rank = prog.rank as Rank;
    return {
      currentRank: rank,
      level: prog.level,
      xp: prog.xp % xpToNext,
      xpToNext,
      title: RANK_TITLES[rank] ?? 'Unranked Hunter',
    };
  },

  async getSkillSlots(_userId: string): Promise<SkillSlot[]> {
    await delay(MOCK_DELAY);
    const prog = readProgression();
    return buildSkillSlots(prog.rank as Rank, prog.equippedSkillIds ?? []);
  },

  async getFatigueSnapshot(_userId: string): Promise<FatigueSnapshot> {
    await delay(MOCK_DELAY);
    const fat = readFatigue();
    const state = fatigueValueToState(fat.value);
    return {
      state,
      value: fat.value,
      recoverySpeed: fat.value <= 25 ? 'fast' : fat.value <= 50 ? 'normal' : 'slow',
      lastUpdated: fat.lastSessionAt ?? new Date().toISOString(),
    };
  },
};
