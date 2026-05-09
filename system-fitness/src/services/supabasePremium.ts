import type { PremiumRepository } from '../domain/contracts';
import type { PremiumState, StoreCategory } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { PREMIUM_FEATURES, PREMIUM_PLANS, getPremiumCosmeticsByCategory } from '../lib/premiumCatalog';
import { useAuthStore } from '../stores/useAuthStore';
import { mockPremiumRepository } from './mockPremium';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type PremiumSubscriptionRow = {
  plan_id: string;
  status: 'active' | 'canceled' | 'expired';
};

type PremiumItemOwnershipRow = {
  item_id: string;
};

function resolvePremiumUserId(userId?: string): string | null {
  if (typeof userId === 'string' && userId.trim().length > 0 && userId !== 'guest') return userId;
  return useAuthStore.getState().currentUser?.id ?? null;
}

export async function readSupabasePremiumState(userId: string): Promise<PremiumState> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return mockPremiumRepository.getPremiumState(userId);
  }

  const supabase = getSupabaseBrowserClient();
  const [subscriptionResult, ownershipResult] = await Promise.all([
    supabase
      .from('premium_subscriptions')
      .select('plan_id, status')
      .eq('user_id', userId)
      .maybeSingle<PremiumSubscriptionRow>(),
    supabase
      .from('premium_item_ownership')
      .select('item_id')
      .eq('user_id', userId)
      .returns<PremiumItemOwnershipRow[]>(),
  ]);

  const firstError = [subscriptionResult.error, ownershipResult.error].find(Boolean);
  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    activePlanId: subscriptionResult.data?.status === 'active' ? subscriptionResult.data.plan_id : null,
    ownedItemIds: (ownershipResult.data ?? []).map((row) => row.item_id),
  };
}

export const supabasePremiumRepository: PremiumRepository = {
  async getPremiumFeatures() {
    await delay(MOCK_DELAY);
    return PREMIUM_FEATURES;
  },

  async getPremiumPlans() {
    await delay(MOCK_DELAY);
    return PREMIUM_PLANS;
  },

  async getPremiumState(userId: string) {
    const resolvedUserId = resolvePremiumUserId(userId);
    if (!isSupabaseConfigured() || !resolvedUserId) {
      await delay(MOCK_DELAY);
      return mockPremiumRepository.getPremiumState(userId);
    }

    try {
      return await readSupabasePremiumState(resolvedUserId);
    } catch {
      await delay(MOCK_DELAY);
      return mockPremiumRepository.getPremiumState(userId);
    }
  },

  async getCosmetics(category: StoreCategory) {
    await delay(MOCK_DELAY);
    return getPremiumCosmeticsByCategory(category);
  },

  async purchasePlan(planId: string) {
    const resolvedUserId = resolvePremiumUserId();
    if (!isSupabaseConfigured() || !resolvedUserId) {
      await delay(MOCK_DELAY);
      return mockPremiumRepository.purchasePlan(planId);
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.rpc('activate_premium_plan', {
      requested_plan: planId,
    });

    if (error) {
      throw new Error(error.message);
    }
  },

  async purchaseCosmetic(cosmeticId: string) {
    const resolvedUserId = resolvePremiumUserId();
    if (!isSupabaseConfigured() || !resolvedUserId) {
      await delay(MOCK_DELAY);
      return mockPremiumRepository.purchaseCosmetic(cosmeticId);
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.rpc('purchase_premium_store_item', {
      requested_item: cosmeticId,
    });

    if (error) {
      throw new Error(error.message);
    }

    await syncSupabasePlayerCompatibilityState(resolvedUserId);
  },
};
