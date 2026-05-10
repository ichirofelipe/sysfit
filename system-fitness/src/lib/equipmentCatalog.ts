import type {
  EquipmentInventory,
  EquipmentItemId,
  EquipmentRarity,
  EquipmentStoreItem,
  Rank,
} from '../domain/types';

export interface RankEquipmentRequirement {
  mode: 'none' | 'specific' | 'all-store';
  items: EquipmentItemId[];
}

const BODYWEIGHT_ONLY: EquipmentItemId[] = ['bodyweight'];

export const EQUIPMENT_CATALOG: Record<EquipmentItemId, EquipmentStoreItem> = {
  bodyweight: {
    id: 'bodyweight',
    name: 'Bodyweight',
    code: 'BW',
    category: 'Basic',
    rarity: 'starter',
    priceCoins: 0,
    description: 'Always available. The foundation of every session.',
    accentColor: '#00b8ff',
  },
  'resistance-bands': {
    id: 'resistance-bands',
    name: 'Resistance Bands',
    code: 'RB',
    category: 'Resistance',
    rarity: 'common',
    priceCoins: 100,
    description: 'Portable tension for rows, curls, presses, and recovery work.',
    accentColor: '#00ff88',
  },
  dumbbells: {
    id: 'dumbbells',
    name: 'Dumbbells',
    code: 'DB',
    category: 'Free Weight',
    rarity: 'common',
    priceCoins: 180,
    description: 'Versatile free weights for pressing, rows, squats, and carries.',
    accentColor: '#00b8ff',
  },
  'pull-up-bar': {
    id: 'pull-up-bar',
    name: 'Pull-up Bar',
    code: 'PUB',
    category: 'Bodyweight+',
    rarity: 'uncommon',
    priceCoins: 220,
    description: 'Unlocks vertical pulling patterns and advanced calisthenics work.',
    accentColor: '#3a9aff',
  },
  bench: {
    id: 'bench',
    name: 'Bench',
    code: 'BEN',
    category: 'Support',
    rarity: 'uncommon',
    priceCoins: 380,
    description: 'Flat bench support for presses, rows, split squats, and accessory work.',
    accentColor: '#3a9aff',
  },
  barbell: {
    id: 'barbell',
    name: 'Barbell',
    code: 'BAR',
    category: 'Free Weight',
    rarity: 'rare',
    priceCoins: 450,
    description: 'Heavy loading for squats, deadlifts, rows, and pressing strength.',
    accentColor: '#ffc040',
  },
  'cable-machine': {
    id: 'cable-machine',
    name: 'Cable Machine',
    code: 'CBL',
    category: 'Machine',
    rarity: 'rare',
    priceCoins: 900,
    description: 'Smooth resistance across rows, presses, pulldowns, and isolation work.',
    accentColor: '#ffc040',
  },
  treadmill: {
    id: 'treadmill',
    name: 'Treadmill',
    code: 'TRD',
    category: 'Cardio',
    rarity: 'rare',
    priceCoins: 850,
    description: 'Indoor running intervals and steady-state cardio progression.',
    accentColor: '#ff3a5c',
  },
  'stationary-bike': {
    id: 'stationary-bike',
    name: 'Stationary Bike',
    code: 'BIK',
    category: 'Cardio',
    rarity: 'rare',
    priceCoins: 700,
    description: 'Low-impact conditioning with interval and endurance session support.',
    accentColor: '#ff3a5c',
  },
  kettlebell: {
    id: 'kettlebell',
    name: 'Kettlebell',
    code: 'KTB',
    category: 'Free Weight',
    rarity: 'uncommon',
    priceCoins: 320,
    description: 'Ballistic hinges, carries, and unilateral strength work.',
    accentColor: '#3a9aff',
  },
  'squat-rack': {
    id: 'squat-rack',
    name: 'Squat Rack',
    code: 'RCK',
    category: 'Free Weight',
    rarity: 'rare',
    priceCoins: 700,
    description: 'Safer heavy squats, presses, and rack-based barbell progression.',
    accentColor: '#ffc040',
  },
  'leg-press': {
    id: 'leg-press',
    name: 'Leg Press',
    code: 'LGP',
    category: 'Machine',
    rarity: 'rare',
    priceCoins: 1000,
    description: 'Heavy lower-body machine work for quad- and glute-biased sessions.',
    accentColor: '#ffc040',
  },
};

export const EQUIPMENT_ORDER: EquipmentItemId[] = [
  'bodyweight',
  'resistance-bands',
  'dumbbells',
  'pull-up-bar',
  'bench',
  'barbell',
  'cable-machine',
  'treadmill',
  'stationary-bike',
  'kettlebell',
  'squat-rack',
  'leg-press',
];

export const STORE_EQUIPMENT_ITEM_IDS: EquipmentItemId[] = EQUIPMENT_ORDER.filter(
  (id) => id !== 'bodyweight',
);

export const DEFAULT_EQUIPMENT_INVENTORY: EquipmentInventory = {
  ownedEquipmentItemIds: BODYWEIGHT_ONLY,
  preferredMissionLoadoutItemIds: BODYWEIGHT_ONLY,
};

export const COIN_REWARDS = {
  dailyMission: 25,
  weeklyMission: 60,
  firstMission: 40,
  rankExam: 75,
} as const;

export const EQUIPMENT_RARITY_COLORS: Record<EquipmentRarity, string> = {
  starter: '#00b8ff',
  common: '#00b8ff',
  uncommon: '#00ff88',
  rare: '#ffc040',
};

export const RANK_EQUIPMENT_REQUIREMENTS: Record<Rank, RankEquipmentRequirement> = {
  E: { mode: 'none', items: [] },
  D: { mode: 'specific', items: ['resistance-bands', 'dumbbells'] },
  C: { mode: 'specific', items: ['pull-up-bar', 'bench'] },
  B: { mode: 'specific', items: ['barbell'] },
  A: { mode: 'specific', items: ['cable-machine', 'treadmill', 'stationary-bike'] },
  S: { mode: 'all-store', items: STORE_EQUIPMENT_ITEM_IDS },
  SS: { mode: 'all-store', items: STORE_EQUIPMENT_ITEM_IDS },
  SSS: { mode: 'all-store', items: STORE_EQUIPMENT_ITEM_IDS },
  Monarch: { mode: 'all-store', items: STORE_EQUIPMENT_ITEM_IDS },
};

const LEGACY_TO_NEW: Record<string, EquipmentItemId[]> = {
  bodyweight: ['bodyweight'],
  'resistance-bands': ['bodyweight', 'resistance-bands'],
  dumbbells: ['bodyweight', 'dumbbells'],
  'full-gym': ['bodyweight', ...STORE_EQUIPMENT_ITEM_IDS],
};

function dedupeEquipment(ids: EquipmentItemId[]): EquipmentItemId[] {
  return [...new Set(ids.filter((id) => id in EQUIPMENT_CATALOG))];
}

export function normalizeOwnedEquipmentItemIds(ids: EquipmentItemId[] | undefined | null): EquipmentItemId[] {
  const base = dedupeEquipment(ids ?? []);
  if (!base.includes('bodyweight')) base.unshift('bodyweight');
  return base.length > 0 ? base : BODYWEIGHT_ONLY;
}

export function normalizeMissionLoadoutItemIds(
  ownedIds: EquipmentItemId[] | undefined | null,
  loadoutIds: EquipmentItemId[] | undefined | null,
): EquipmentItemId[] {
  const owned = normalizeOwnedEquipmentItemIds(ownedIds);
  const filtered = dedupeEquipment((loadoutIds ?? []).filter((id) => owned.includes(id)));
  // Only fall back to bodyweight if filtered list is completely empty.
  // User's equipment preference is respected — bodyweight is no longer force-injected.
  return filtered.length > 0 ? filtered : BODYWEIGHT_ONLY;
}

export function getLegacyOwnedEquipmentItemIds(legacyItems: string[] | undefined | null): EquipmentItemId[] {
  if (!legacyItems || legacyItems.length === 0) return BODYWEIGHT_ONLY;
  const granted = legacyItems.flatMap((item) => LEGACY_TO_NEW[item] ?? []);
  return normalizeOwnedEquipmentItemIds(granted);
}

export function getEquipmentRequirementLabel(rank: Rank): string {
  const rule = RANK_EQUIPMENT_REQUIREMENTS[rank];
  if (rule.mode === 'none') return 'Bodyweight only';
  if (rule.mode === 'all-store') return 'Own every store equipment item';
  return rule.items.map((id) => EQUIPMENT_CATALOG[id].name).join(', ');
}

export function meetsRankEquipmentRequirement(rank: Rank, ownedIds: EquipmentItemId[]): boolean {
  const owned = normalizeOwnedEquipmentItemIds(ownedIds);
  const rule = RANK_EQUIPMENT_REQUIREMENTS[rank];
  if (rule.mode === 'none') return true;
  if (rule.mode === 'all-store') {
    return STORE_EQUIPMENT_ITEM_IDS.every((id) => owned.includes(id));
  }
  return rule.items.every((id) => owned.includes(id));
}

export function buildDefaultMissionInventory(ownedIds: EquipmentItemId[] | undefined | null): EquipmentInventory {
  const owned = normalizeOwnedEquipmentItemIds(ownedIds);
  return {
    ownedEquipmentItemIds: owned,
    preferredMissionLoadoutItemIds: normalizeMissionLoadoutItemIds(owned, BODYWEIGHT_ONLY),
  };
}

export function getEquipmentIdsForArchetype(archetype: string | undefined): EquipmentItemId[] {
  if (archetype === 'cardio-endurance') {
    return EQUIPMENT_ORDER.filter(
      (id) => EQUIPMENT_CATALOG[id].category === 'Cardio' || id === 'bodyweight',
    );
  }
  return EQUIPMENT_ORDER.filter((id) => EQUIPMENT_CATALOG[id].category !== 'Cardio');
}
