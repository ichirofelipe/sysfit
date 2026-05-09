import type { EquipmentItemId } from '../domain/types';
import { DEFAULT_EQUIPMENT_INVENTORY, normalizeOwnedEquipmentItemIds } from '../lib/equipmentCatalog';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { readProgression, purchaseEquipmentItem } from './sessionPersistence';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

type EquipmentOwnershipRow = {
  equipment_item_id: string;
};

type ProgressionCoinsRow = {
  coins: number;
};

export interface StoreEconomyState {
  coins: number;
  ownedEquipmentItemIds: EquipmentItemId[];
}

function buildFallbackStoreState(): StoreEconomyState {
  const progression = readProgression();
  return {
    coins: progression.coins ?? 0,
    ownedEquipmentItemIds: normalizeOwnedEquipmentItemIds(
      progression.ownedEquipmentItemIds ?? DEFAULT_EQUIPMENT_INVENTORY.ownedEquipmentItemIds,
    ),
  };
}

export async function readSupabaseStoreState(userId: string): Promise<StoreEconomyState> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return buildFallbackStoreState();
  }

  const supabase = getSupabaseBrowserClient();
  const [progressionResult, ownershipResult] = await Promise.all([
    supabase
      .from('progression_state')
      .select('coins')
      .eq('user_id', userId)
      .maybeSingle<ProgressionCoinsRow>(),
    supabase
      .from('equipment_ownership')
      .select('equipment_item_id')
      .eq('user_id', userId)
      .returns<EquipmentOwnershipRow[]>(),
  ]);

  const firstError = [progressionResult.error, ownershipResult.error].find(Boolean);
  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    coins: progressionResult.data?.coins ?? 0,
    ownedEquipmentItemIds: normalizeOwnedEquipmentItemIds(
      (ownershipResult.data ?? []).map((row) => row.equipment_item_id as EquipmentItemId),
    ),
  };
}

export async function purchaseSupabaseEquipmentItem(userId: string, itemId: EquipmentItemId): Promise<StoreEconomyState> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    purchaseEquipmentItem(itemId);
    return buildFallbackStoreState();
  }

  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc('purchase_equipment_item', {
    requested_item: itemId,
  });

  if (error) {
    throw new Error(error.message);
  }

  await syncSupabasePlayerCompatibilityState(userId);
  return readSupabaseStoreState(userId);
}
