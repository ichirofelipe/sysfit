import type { PremiumRepository } from '../domain/contracts';
import type { PremiumState, StoreCategory } from '../domain/types';
import { PREMIUM_FEATURES, PREMIUM_PLANS, getPremiumCosmeticsByCategory } from '../lib/premiumCatalog';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_PREMIUM_STATE: PremiumState = {
  activePlanId: null,
  ownedItemIds: [],
};

export const mockPremiumRepository: PremiumRepository = {
  async getPremiumFeatures() {
    await delay(MOCK_DELAY);
    return PREMIUM_FEATURES;
  },

  async getPremiumPlans() {
    await delay(MOCK_DELAY);
    return PREMIUM_PLANS;
  },

  async getPremiumState() {
    await delay(MOCK_DELAY);
    return DEFAULT_PREMIUM_STATE;
  },

  async getCosmetics(category: StoreCategory) {
    await delay(MOCK_DELAY);
    return getPremiumCosmeticsByCategory(category);
  },

  async purchasePlan() {
    await delay(MOCK_DELAY);
  },

  async purchaseCosmetic() {
    await delay(MOCK_DELAY);
  },
};
