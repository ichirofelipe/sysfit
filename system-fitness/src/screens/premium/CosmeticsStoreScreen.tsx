import { useEffect, useMemo, useState } from 'react';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import type { CosmeticItem, EquipmentItemId, PremiumState, StoreCategory } from '../../domain/types';
import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_ORDER,
  EQUIPMENT_RARITY_COLORS,
} from '../../lib/equipmentCatalog';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { purchaseSupabaseEquipmentItem, readSupabaseStoreState } from '../../services/supabaseStore';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './Premium.module.css';

const CATEGORIES: StoreCategory[] = ['equipment', 'themes', 'titles', 'effects'];

const CAT_LABELS: Record<StoreCategory, string> = {
  equipment: 'Equipment',
  themes: 'Themes',
  titles: 'Titles',
  effects: 'Effects',
};

export function CosmeticsStoreScreen() {
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const [category, setCategory] = useState<StoreCategory>('equipment');
  const [items, setItems] = useState<CosmeticItem[]>([]);
  const [coins, setCoins] = useState(() => readProgression().coins);
  const [ownedEquipment, setOwnedEquipment] = useState<EquipmentItemId[]>(
    () => readProgression().ownedEquipmentItemIds,
  );
  const [premiumState, setPremiumState] = useState<PremiumState>({
    activePlanId: null,
    ownedItemIds: [],
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadState() {
      try {
        const [wallet, nextPremiumState] = await Promise.all([
          readSupabaseStoreState(currentUserId),
          services.premium.getPremiumState(currentUserId),
        ]);
        if (cancelled) return;
        setCoins(wallet.coins);
        setOwnedEquipment(wallet.ownedEquipmentItemIds);
        setPremiumState(nextPremiumState);
      } catch (error) {
        if (!cancelled) {
          setFeedback(error instanceof Error ? error.message : 'Unable to refresh premium store state.');
        }
      }
    }

    void loadState();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  useEffect(() => {
    if (category === 'equipment') return;
    services.premium.getCosmetics(category).then(setItems);
  }, [category]);

  const equipmentItems = useMemo(
    () => EQUIPMENT_ORDER.filter((itemId) => itemId !== 'bodyweight').map((itemId) => EQUIPMENT_CATALOG[itemId]),
    [],
  );

  async function handleEquipmentPurchase(itemId: EquipmentItemId) {
    const item = EQUIPMENT_CATALOG[itemId];
    if (ownedEquipment.includes(itemId)) {
      setFeedback(`${item.name} already owned.`);
      return;
    }

    try {
      const wallet = await purchaseSupabaseEquipmentItem(currentUserId, itemId);
      setCoins(wallet.coins);
      setOwnedEquipment(wallet.ownedEquipmentItemIds);
      setFeedback(`${item.name} added to inventory.`);
      return;
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : `Need ${item.priceCoins} coins to unlock ${item.name}.`);
    }
  }

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.content}>
          <p className={styles.sysTag} style={{ color: '#00b8ff' }}>// System store</p>
          <h1 className={styles.storeTitle}>Store</h1>

          {category === 'equipment' && (
            <div className={styles.storeWallet}>
              <span className={styles.storeWalletLabel}>COINS</span>
              <span className={styles.storeWalletValue}>{coins}</span>
            </div>
          )}

          <div className={styles.tabBar}>
            {CATEGORIES.map((entry) => (
              <button
                key={entry}
                className={`${styles.tab} ${category === entry ? styles.tabActive : ''}`}
                onClick={() => setCategory(entry)}
              >
                {CAT_LABELS[entry]}
              </button>
            ))}
          </div>

          {category === 'equipment' ? (
            <>
              <p className={styles.equipmentIntro}>
                Bodyweight is always unlocked. Daily and weekly missions use owned gear to expand the exercise pool, while rank exams only check ownership requirements.
              </p>
              {feedback && <p className={styles.storeFeedback}>{feedback}</p>}
              <div className={styles.equipmentStoreGrid}>
                {equipmentItems.map((item) => {
                  const owned = ownedEquipment.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className={styles.equipmentStoreCard}
                      style={{ borderColor: `${item.accentColor}40` }}
                    >
                      <div className={styles.equipmentStoreTop}>
                        <span
                          className={styles.equipmentStoreCode}
                          style={{ color: item.accentColor, borderColor: `${item.accentColor}35` }}
                        >
                          {item.code}
                        </span>
                        <span
                          className={styles.equipmentStoreRarity}
                          style={{
                            color: EQUIPMENT_RARITY_COLORS[item.rarity],
                            borderColor: `${EQUIPMENT_RARITY_COLORS[item.rarity]}35`,
                          }}
                        >
                          {item.rarity}
                        </span>
                      </div>
                      <p className={styles.equipmentStoreName}>{item.name}</p>
                      <p className={styles.equipmentStoreCategory}>{item.category}</p>
                      <p className={styles.equipmentStoreDesc}>{item.description}</p>
                      <div className={styles.equipmentStoreFoot}>
                        <span className={styles.equipmentStorePrice}>
                          {owned ? 'Owned' : `${item.priceCoins} coins`}
                        </span>
                        <button
                          className={styles.equipmentStoreBtn}
                          disabled={owned || coins < item.priceCoins}
                          onClick={() => handleEquipmentPurchase(item.id)}
                        >
                          {owned ? 'In inventory' : coins >= item.priceCoins ? 'Buy' : 'Locked'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className={styles.cosmeticsGrid}>
              {items.map((item) => {
                const isPaid = item.price !== 'Free' && item.price !== 'Included';
                return (
                  <div
                    key={item.id}
                    className={styles.cosmeticCard}
                    style={{ border: `0.5px solid ${item.borderColor}`, opacity: isPaid ? 0.6 : 1 }}
                  >
                    <div className={styles.cosmeticPreview} style={{ background: `${item.previewColor}18` }}>
                      <svg style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.3 }} viewBox="0 0 160 60">
                        <polygon points="80,5 155,30 80,55 5,30" fill="none" stroke={item.previewColor} strokeWidth="0.8" />
                      </svg>
                      <span className={styles.cosmeticPreviewLabel} style={{ color: item.previewColor }}>{item.previewLabel}</span>
                    </div>
                      <div className={styles.cosmeticInfo}>
                      <p className={styles.cosmeticName}>{item.name}</p>
                      <div className={styles.cosmeticMeta}>
                        <span className={styles.cosmeticReq}>{item.requirement}</span>
                        <span
                          className={styles.cosmeticPrice}
                          style={{
                            color: premiumState.ownedItemIds.includes(item.id) || (item.price === 'Included' && premiumState.activePlanId)
                              ? '#00ff88'
                              : item.price === 'Free'
                              ? '#00ff88'
                              : item.price === 'Included'
                                ? '#ff3a5c'
                                : '#ffc040',
                          }}
                        >
                          {premiumState.ownedItemIds.includes(item.id)
                            ? 'Owned'
                            : item.price === 'Included' && premiumState.activePlanId
                              ? 'Active plan'
                              : item.price}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
