import type { ProgressionRepository } from '../domain/contracts';
import type { FatigueSnapshot, HunterProfileCard, Rank, RankState, SkillSlot, StatBlock, TrustBadgeTier } from '../domain/types';
import { applyPassiveFatigueRecovery } from '../lib/fatigueRecovery';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { readFatigue, readProgression, readTrustBadge } from './sessionPersistence';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

type ProfileRow = {
  name: string;
  body_profile: HunterProfileCard['bodyProfile'];
};

type ProgressionStateRow = {
  rank: string;
  level: number;
  xp: number;
  strength: number;
  speed: number;
  stamina: number;
  discipline: number;
  streak_days: number;
};

type SkillEquipRow = {
  skill_id: string;
};

type FatigueStateRow = {
  fatigue_value: number;
  fatigue_state: FatigueSnapshot['state'];
  recovery_speed: FatigueSnapshot['recoverySpeed'];
  last_session_at: string | null;
  updated_at: string;
};

type TrustBadgeRow = {
  tier: TrustBadgeTier;
};

function fatigueValueToState(value: number): FatigueSnapshot['state'] {
  if (value <= 25) return 'fresh';
  if (value <= 50) return 'active';
  if (value <= 75) return 'strained';
  return 'overloaded';
}

function fatigueValueToRecovery(value: number): FatigueSnapshot['recoverySpeed'] {
  if (value <= 25) return 'fast';
  if (value <= 50) return 'normal';
  return 'slow';
}

function rankIndex(rank: Rank): number {
  return RANK_ORDER.indexOf(rank);
}

function normalizeRank(value: unknown): Rank {
  return value === 'E' || value === 'D' || value === 'C' || value === 'B' || value === 'A'
    || value === 'S' || value === 'SS' || value === 'SSS' || value === 'Monarch'
    ? value
    : 'E';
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

function buildFallbackHunterProfile(userId: string): HunterProfileCard {
  const progression = readProgression();
  const trustBadge = readTrustBadge();
  const currentUser = useAuthStore.getState().currentUser;
  const rank = progression.rank as Rank;

  return {
    userId,
    name: currentUser?.name ?? 'Hunter',
    rank,
    level: progression.level,
    title: RANK_TITLES[rank] ?? 'Unranked Hunter',
    bodyProfile: currentUser?.bodyProfile ?? 'balanced',
    equippedSkills: buildSkillSlots(rank, progression.equippedSkillIds ?? []),
    stats: progression.stats,
    streakDays: progression.streakDays,
    trustBadge: trustBadge.tier,
  };
}

function buildFallbackRankState(): RankState {
  const progression = readProgression();
  const xpToNext = Math.floor(100 * Math.pow(1.15, progression.level - 1));
  const rank = progression.rank as Rank;
  return {
    currentRank: rank,
    level: progression.level,
    xp: progression.xp % xpToNext,
    xpToNext,
    title: RANK_TITLES[rank] ?? 'Unranked Hunter',
  };
}

function buildFallbackFatigueSnapshot(): FatigueSnapshot {
  const fatigue = readFatigue();
  const state = fatigueValueToState(fatigue.value);
  return {
    state,
    value: fatigue.value,
    recoverySpeed: fatigueValueToRecovery(fatigue.value),
    lastUpdated: fatigue.lastSessionAt ?? new Date().toISOString(),
  };
}

async function fetchCoreProgression(userId: string) {
  const supabase = getSupabaseBrowserClient();
  const [
    profileResult,
    progressionResult,
    trustBadgeResult,
    skillEquipResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('name, body_profile')
      .eq('id', userId)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('progression_state')
      .select('rank, level, xp, strength, speed, stamina, discipline, streak_days')
      .eq('user_id', userId)
      .maybeSingle<ProgressionStateRow>(),
    supabase
      .from('trust_badge_state')
      .select('tier')
      .eq('user_id', userId)
      .maybeSingle<TrustBadgeRow>(),
    supabase
      .from('skill_equips')
      .select('skill_id')
      .eq('user_id', userId)
      .order('equipped_at', { ascending: true })
      .returns<SkillEquipRow[]>(),
  ]);

  const firstError = [
    profileResult.error,
    progressionResult.error,
    trustBadgeResult.error,
    skillEquipResult.error,
  ].find(Boolean);

  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    profile: profileResult.data,
    progression: progressionResult.data,
    trustBadge: trustBadgeResult.data,
    equippedSkillIds: (skillEquipResult.data ?? []).map((row) => row.skill_id),
  };
}

export const supabaseProgressionRepository: ProgressionRepository = {
  async getHunterProfile(userId: string): Promise<HunterProfileCard> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return buildFallbackHunterProfile(userId);
    }

    try {
      const { profile, progression, trustBadge, equippedSkillIds } = await fetchCoreProgression(userId);
      if (!progression) {
        return buildFallbackHunterProfile(userId);
      }

      void syncSupabasePlayerCompatibilityState(userId);

      const rank = normalizeRank(progression.rank);
      return {
        userId,
        name: profile?.name?.trim() || useAuthStore.getState().currentUser?.name || 'Hunter',
        rank,
        level: progression.level,
        title: RANK_TITLES[rank] ?? 'Unranked Hunter',
        bodyProfile: profile?.body_profile ?? useAuthStore.getState().currentUser?.bodyProfile ?? 'balanced',
        equippedSkills: buildSkillSlots(rank, equippedSkillIds),
        stats: {
          strength: progression.strength,
          speed: progression.speed,
          stamina: progression.stamina,
          discipline: progression.discipline,
        },
        streakDays: progression.streak_days,
        trustBadge: trustBadge?.tier ?? 'none',
      };
    } catch {
      await delay(MOCK_DELAY);
      return buildFallbackHunterProfile(userId);
    }
  },

  async updateStats(userId: string, stats: StatBlock): Promise<void> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('progression_state')
      .update({
        strength: stats.strength,
        speed: stats.speed,
        stamina: stats.stamina,
        discipline: stats.discipline,
      })
      .eq('user_id', userId)
      .select('user_id')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await syncSupabasePlayerCompatibilityState(userId);
  },

  async getRankState(userId: string): Promise<RankState> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return buildFallbackRankState();
    }

    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from('progression_state')
        .select('rank, level, xp')
        .eq('user_id', userId)
        .maybeSingle<Pick<ProgressionStateRow, 'rank' | 'level' | 'xp'>>();

      if (error) {
        throw new Error(error.message);
      }

      if (!data) {
        return buildFallbackRankState();
      }

      const rank = normalizeRank(data.rank);
      const xpToNext = Math.floor(100 * Math.pow(1.15, data.level - 1));
      return {
        currentRank: rank,
        level: data.level,
        xp: data.xp % xpToNext,
        xpToNext,
        title: RANK_TITLES[rank] ?? 'Unranked Hunter',
      };
    } catch {
      await delay(MOCK_DELAY);
      return buildFallbackRankState();
    }
  },

  async getSkillSlots(userId: string): Promise<SkillSlot[]> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      const progression = readProgression();
      return buildSkillSlots(progression.rank as Rank, progression.equippedSkillIds ?? []);
    }

    try {
      const { progression, equippedSkillIds } = await fetchCoreProgression(userId);
      if (!progression) {
        const fallback = readProgression();
        return buildSkillSlots(fallback.rank as Rank, fallback.equippedSkillIds ?? []);
      }

      return buildSkillSlots(normalizeRank(progression.rank), equippedSkillIds);
    } catch {
      await delay(MOCK_DELAY);
      const fallback = readProgression();
      return buildSkillSlots(fallback.rank as Rank, fallback.equippedSkillIds ?? []);
    }
  },

  async getFatigueSnapshot(userId: string): Promise<FatigueSnapshot> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return buildFallbackFatigueSnapshot();
    }

    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from('fatigue_state')
        .select('fatigue_value, fatigue_state, recovery_speed, last_session_at, updated_at')
        .eq('user_id', userId)
        .maybeSingle<FatigueStateRow>();

      if (error) {
        throw new Error(error.message);
      }

      if (!data) {
        return buildFallbackFatigueSnapshot();
      }

      const recovered = applyPassiveFatigueRecovery(data);
      if (recovered.fatigue_value !== data.fatigue_value) {
        void supabase
          .from('fatigue_state')
          .update({
            fatigue_value: recovered.fatigue_value,
            fatigue_state: recovered.fatigue_state,
            recovery_speed: recovered.recovery_speed,
          })
          .eq('user_id', userId);
      }

      void syncSupabasePlayerCompatibilityState(userId);

      return {
        state: recovered.fatigue_state,
        value: recovered.fatigue_value,
        recoverySpeed: recovered.recovery_speed,
        lastUpdated: recovered.updated_at,
      };
    } catch {
      await delay(MOCK_DELAY);
      return buildFallbackFatigueSnapshot();
    }
  },
};
