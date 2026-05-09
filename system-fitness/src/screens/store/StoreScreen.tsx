import { useEffect, useState } from 'react';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import { EQUIPMENT_CATALOG as SHARED_EQUIPMENT_CATALOG, EQUIPMENT_ORDER } from '../../lib/equipmentCatalog';
import { PREMIUM_STORE_COSMETICS, PREMIUM_STORE_EMOTES } from '../../lib/premiumCatalog';
import type { EquipmentItemId, PremiumState } from '../../domain/types';
import { readProgression } from '../../services/sessionPersistence';
import { purchaseSupabaseEquipmentItem, readSupabaseStoreState, type StoreEconomyState } from '../../services/supabaseStore';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './StoreScreen.module.css';

type StoreTab = 'equipment' | 'cosmetics' | 'emotes';

const RARITY_COLOR: Record<string, string> = {
  starter: '#6a7aaa',
  common: '#00b8ff',
  uncommon: '#ffc040',
  rare: '#ff3a5c',
};

const RARITY_LABEL: Record<string, string> = {
  starter: 'STARTER',
  common: 'COMMON',
  uncommon: 'UNCOMMON',
  rare: 'RARE',
};

interface StoreItem {
  id: string;
  name: string;
  rarity: string;
  cat: string;
  price: number;
  col: string;
  desc: string;
  icon?: string;
}

const EQUIPMENT_CATALOG: StoreItem[] = EQUIPMENT_ORDER.map((id) => {
  const item = SHARED_EQUIPMENT_CATALOG[id];
  return {
    id: item.id,
    name: item.name,
    rarity: item.rarity,
    cat: item.category,
    price: item.priceCoins,
    col: item.accentColor,
    desc: item.description,
  };
});

const COSMETICS_CATALOG: StoreItem[] = PREMIUM_STORE_COSMETICS.map((item) => ({
  id: item.id,
  name: item.name,
  rarity: item.rarity,
  cat: item.cat,
  price: item.priceCoins,
  col: item.col,
  desc: item.desc,
}));

const EMOTES_CATALOG: StoreItem[] = PREMIUM_STORE_EMOTES.map((item) => ({
  id: item.id,
  name: item.name,
  rarity: item.rarity,
  cat: item.cat,
  price: item.priceCoins,
  col: item.col,
  desc: item.desc,
  icon: item.icon,
}));

function renderStoreIcon(item: StoreItem, emote = false) {
  if (emote) return <span className={styles.emoteIcon} style={{ color: item.col }}>{item.icon}</span>;
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
      <polygon points="12,1 22,6.5 22,17.5 12,23 2,17.5 2,6.5" fill={`${item.col}18`} stroke={item.col} strokeWidth="1.2" />
      <polygon points="12,5 19,9 19,15 12,19 5,15 5,9" fill="none" stroke={`${item.col}50`} strokeWidth="0.6" />
    </svg>
  );
}

export function StoreScreen() {
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const [tab, setTab] = useState<StoreTab>('equipment');
  const [selected, setSelected] = useState<StoreItem | null>(null);
  const [purchasePendingId, setPurchasePendingId] = useState<string | null>(null);
  const [storeMessage, setStoreMessage] = useState('');
  const [storeState, setStoreState] = useState<StoreEconomyState>(() => {
    const progression = readProgression();
    return {
      coins: progression.coins ?? 0,
      ownedEquipmentItemIds: progression.ownedEquipmentItemIds ?? ['bodyweight'],
    };
  });
  const [premiumState, setPremiumState] = useState<PremiumState>({
    activePlanId: null,
    ownedItemIds: [],
  });
  const tabAccent = tab === 'equipment' ? '#00ff88' : tab === 'cosmetics' ? '#00b8ff' : '#ffc040';
  const catalog = tab === 'equipment' ? EQUIPMENT_CATALOG : tab === 'cosmetics' ? COSMETICS_CATALOG : EMOTES_CATALOG;
  const coins = storeState.coins ?? 0;
  const ownedEquipment = new Set<string>(storeState.ownedEquipmentItemIds ?? ['bodyweight']);
  const ownedPremium = new Set<string>(premiumState.ownedItemIds ?? []);

  useEffect(() => {
    let cancelled = false;

    async function loadStoreState() {
      try {
        const [nextState, nextPremiumState] = await Promise.all([
          readSupabaseStoreState(currentUserId),
          services.premium.getPremiumState(currentUserId),
        ]);
        if (!cancelled) {
          setStoreState(nextState);
          setPremiumState(nextPremiumState);
        }
      } catch (error) {
        if (!cancelled) {
          setStoreMessage(error instanceof Error ? error.message : 'Unable to refresh store state.');
        }
      }
    }

    void loadStoreState();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  async function handleBuy(itemId: string) {
    setPurchasePendingId(itemId);
    setStoreMessage('');
    try {
      if (tab === 'equipment') {
        const nextState = await purchaseSupabaseEquipmentItem(currentUserId, itemId as EquipmentItemId);
        setStoreState(nextState);
      } else {
        await services.premium.purchaseCosmetic(itemId);
        const [nextState, nextPremiumState] = await Promise.all([
          readSupabaseStoreState(currentUserId),
          services.premium.getPremiumState(currentUserId),
        ]);
        setStoreState(nextState);
        setPremiumState(nextPremiumState);
      }
      setSelected(null);
      setStoreMessage(tab === 'equipment' ? 'Equipment purchased and synced.' : 'Cosmetic purchase synced.');
    } catch (error) {
      setStoreMessage(error instanceof Error ? error.message : 'Purchase failed.');
    } finally {
      setPurchasePendingId(null);
    }
  }

  return (
    <AppShell bottomNav={<BottomNav accentColor={tabAccent} />}>
      <div className={styles.screen}>
        <ScanLines opacity={0.008} />
        <CornerBrackets color="#0d2a46" />
        <div className={styles.radialBg} style={{ background: `radial-gradient(ellipse 80% 50% at 50% -5%, ${tabAccent}12 0%, transparent 60%)` }} />
        <div className={styles.header}>
          <p className={styles.sysTag} style={{ color: tabAccent }}>{'\u25A0'} STORE</p>
          <div className={styles.headerRow}>
            <h1 className={styles.heading}>System Store</h1>
            <div className={styles.coinBadge}>
              <span className={styles.coinIcon}>{'\u25C8'}</span>
              <span className={styles.coinValue}>{coins}</span>
              <span className={styles.coinLabel}>COINS</span>
            </div>
          </div>
          <div className={styles.tabs}>
            {(['equipment', 'cosmetics', 'emotes'] as StoreTab[]).map((nextTab) => {
              const accent = nextTab === 'equipment' ? '#00ff88' : nextTab === 'cosmetics' ? '#00b8ff' : '#ffc040';
              const icon = nextTab === 'equipment' ? '\u2699' : nextTab === 'cosmetics' ? '\u25C8' : '\u25C6';
              return (
                <button
                  key={nextTab}
                  className={`${styles.tabBtn} ${tab === nextTab ? styles.tabBtnActive : ''}`}
                  style={tab === nextTab ? { color: accent, borderBottomColor: accent } : undefined}
                  onClick={() => {
                    setTab(nextTab);
                    setSelected(null);
                  }}
                >
                  <span>{icon}</span>
                  {nextTab.charAt(0).toUpperCase() + nextTab.slice(1)}
                </button>
              );
            })}
          </div>
          {storeMessage && (
            <p className={styles.sysTag} style={{ color: storeMessage.toLowerCase().includes('failed') || storeMessage.toLowerCase().includes('unable') || storeMessage.toLowerCase().includes('not enough') ? '#ff7a20' : tabAccent, marginTop: 8 }}>
              {storeMessage}
            </p>
          )}
        </div>

        <div className={styles.itemList}>
          <div className={styles.rarityLegend}>
            {Object.entries(RARITY_LABEL).map(([key, label]) => (
              <div key={key} className={styles.rarityPill} style={{ background: `${RARITY_COLOR[key]}10`, border: `0.5px solid ${RARITY_COLOR[key]}35` }}>
                <div className={styles.rarityDot} style={{ background: RARITY_COLOR[key] }} />
                <span style={{ color: RARITY_COLOR[key] }}>{label}</span>
              </div>
            ))}
          </div>

          <div className={styles.catalogGrid}>
            {catalog.map((item) => {
              const isOwned = tab === 'equipment'
                ? item.id === 'bodyweight' || ownedEquipment.has(item.id)
                : ownedPremium.has(item.id);
              const canAfford = coins >= item.price;
              const canInteract = isOwned || item.price === 0 || canAfford;
              const rarityColor = RARITY_COLOR[item.rarity];
              const isSelected = selected?.id === item.id;
              const isPurchasing = purchasePendingId === item.id;
              const ctaLabel = isSelected ? 'CONFIRM' : canAfford ? 'BUY' : 'NOT ENOUGH';

              return (
                <div
                  key={item.id}
                  className={`${styles.storeCard} ${isSelected ? styles.storeCardSelected : ''}`}
                  style={{
                    borderColor: isSelected ? rarityColor : `${rarityColor}35`,
                    borderLeftColor: rarityColor,
                    boxShadow: isSelected ? `0 0 18px ${rarityColor}28` : '',
                    cursor: canInteract ? 'pointer' : 'default',
                  }}
                  onClick={canInteract ? () => setSelected(isSelected ? null : item) : undefined}
                >
                  <div
                    className={styles.cardMedia}
                    style={{
                      background: `radial-gradient(circle, ${rarityColor}15 0%, transparent 70%)`,
                      borderBottomColor: `${rarityColor}18`,
                    }}
                  >
                    {isOwned && (
                      <div className={styles.ownedCheck}>
                        <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6 L5 9 L10 3" stroke="var(--color-green)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>OWNED</span>
                      </div>
                    )}
                    {renderStoreIcon(item, tab === 'emotes')}
                  </div>

                  <div className={styles.cardCopy}>
                    <div className={styles.itemName}>{item.name}</div>
                    <div className={styles.itemChips}>
                      <span
                        className={styles.rarityBadge}
                        style={{ background: `${rarityColor}18`, borderColor: `${rarityColor}55`, color: rarityColor }}
                      >
                        {RARITY_LABEL[item.rarity]}
                      </span>
                      <span className={styles.catBadge}>{item.cat}</span>
                    </div>
                    <div className={styles.itemDesc}>{item.desc}</div>
                    <div className={styles.cardFooter}>
                      {isOwned ? (
                        <span className={styles.ownedLabel}>&mdash;</span>
                      ) : item.price === 0 ? (
                        <span className={styles.freeLabel}>FREE</span>
                      ) : (
                        <div className={styles.priceGroup}>
                          <span className={styles.priceIcon} style={{ color: canAfford ? 'var(--color-gold)' : 'var(--color-text-muted)' }}>
                            {'\u25C8'}
                          </span>
                          <span className={styles.priceValue} style={{ color: canAfford ? 'var(--color-gold)' : 'var(--color-text-muted)' }}>
                            {item.price}
                          </span>
                        </div>
                      )}

                      {!isOwned && item.price > 0 && (
                        <button
                          type="button"
                          className={`${styles.buyBtn} ${isSelected ? styles.buyBtnSelected : ''}`}
                          disabled={!canAfford}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!canAfford || isPurchasing) return;
                            if (!isSelected) {
                              setSelected(item);
                              return;
                            }
                            if (tab === 'equipment' && canAfford) {
                              void handleBuy(item.id);
                            }
                          }}
                          style={{
                            background: isSelected ? `${tabAccent}dd` : canAfford ? `${tabAccent}22` : 'transparent',
                            borderColor: canAfford ? tabAccent : 'var(--color-b1)',
                            color: isSelected ? '#fff' : canAfford ? tabAccent : 'var(--color-text-muted)',
                            boxShadow: isSelected ? `0 0 12px ${tabAccent}40` : '',
                            cursor: canAfford && !isPurchasing ? 'pointer' : 'default',
                          }}
                        >
                          {isPurchasing ? 'BUYING...' : ctaLabel}
                          {isSelected && <span className={styles.buyBtnShimmer} />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
