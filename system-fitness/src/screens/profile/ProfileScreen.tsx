import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AppShell,
  BottomNav,
  CornerBrackets,
  HunterIdentityBadge,
  OrnateCard,
  ScanLines,
  SocialSheet,
  TrustBadge,
} from '../../components';
import type { ClanSummary, EquipmentItemId, FatigueSnapshot, HunterProfileCard, Rank, RankState } from '../../domain/types';
import { EMPTY_SOCIAL_DATA, type ProfileSocialData, type SocialTab } from '../../lib/socialTypes';
import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_ORDER,
  STORE_EQUIPMENT_ITEM_IDS,
} from '../../lib/equipmentCatalog';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { formatSocialCount, readProfileSocialData } from '../../services/supabaseSocialGraph';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './ProfileScreen.module.css';

const PROFILE_DISPLAY_KEY = 'sysfit-profile-display';

function readDisplayName(): string | null {
  try {
    const raw = localStorage.getItem(PROFILE_DISPLAY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { name?: string };
      return parsed.name?.trim() || null;
    }
  } catch {
    // ignore
  }
  return null;
}

const STAT_META = [
  { key: 'strength' as const, label: 'Strength', color: '#00b8ff' },
  { key: 'speed' as const, label: 'Speed', color: '#ffc040' },
  { key: 'stamina' as const, label: 'Stamina', color: '#00ff88' },
  { key: 'discipline' as const, label: 'Discipline', color: '#ff7a20' },
];

const FATIGUE_COLORS: Record<string, string> = {
  fresh: '#00ff88',
  active: '#ffc040',
  strained: '#ff7a20',
  overloaded: '#ff3a5c',
};

export function ProfileScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? 'guest';

  const [profile, setProfile] = useState<HunterProfileCard | null>(null);
  const [rankState, setRankState] = useState<RankState | null>(null);
  const [fatigue, setFatigue] = useState<FatigueSnapshot | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<EquipmentItemId>('bodyweight');
  const [socialSheet, setSocialSheet] = useState<SocialTab | null>(null);
  const [socialData, setSocialData] = useState<ProfileSocialData>(EMPTY_SOCIAL_DATA);
  const [userClan, setUserClan] = useState<ClanSummary | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      services.progression.getHunterProfile(userId),
      services.progression.getRankState(userId),
      services.progression.getFatigueSnapshot(userId),
    ]).then(([nextProfile, nextRankState, nextFatigue]) => {
      if (cancelled) return;
      setProfile(nextProfile);
      setRankState(nextRankState);
      setFatigue(nextFatigue);
    });

    readProfileSocialData(userId, userId)
      .then((nextSocialData) => {
        if (!cancelled) setSocialData(nextSocialData);
      })
      .catch(() => {
        if (!cancelled) setSocialData(EMPTY_SOCIAL_DATA);
      });

    services.social.getMyClanSummary()
      .then((clan) => {
        if (!cancelled) setUserClan(clan);
      })
      .catch(() => {
        // Hide the clan card if clan lookup fails.
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const progression = readProgression();
  const ownedEquipment = progression.ownedEquipmentItemIds ?? ['bodyweight'];
  const preferredLoadout = progression.preferredMissionLoadoutItemIds ?? ['bodyweight'];
  const coins = progression.coins ?? 0;
  const ownedStoreCount = STORE_EQUIPMENT_ITEM_IDS.filter((id) => ownedEquipment.includes(id)).length;
  const selectedInventoryItem = EQUIPMENT_CATALOG[selectedInventoryItemId] ?? EQUIPMENT_CATALOG.bodyweight;

  const rank = (profile?.rank ?? 'E') as Rank;
  const theme = getRankTheme(rank);
  const color = theme.c;
  const xpPct = rankState ? Math.round((rankState.xp / rankState.xpToNext) * 100) : 0;

  const fatigueState = fatigue?.state ?? 'fresh';
  const fatiguePct = Math.round(fatigue?.value ?? 15);
  const fatigueColor = FATIGUE_COLORS[fatigueState] ?? '#00ff88';

  const lastSleep = progression.sleepSessions?.at(-1);
  const sleepDisplay = lastSleep ? `${(lastSleep.durationMinutes / 60).toFixed(1)}h` : '--';

  const recoveryDisplay =
    fatigue?.recoverySpeed === 'fast' ? 'x1.2' :
    fatigue?.recoverySpeed === 'slow' ? 'x0.8' :
    'x1.0';

  const streakDays = profile?.streakDays ?? 0;
  const streakMod =
    streakDays >= 21 ? 'x1.15' :
    streakDays >= 14 ? 'x1.10' :
    streakDays >= 7 ? 'x1.05' :
    'x1.00';

  function openInventory() {
    const firstInteresting =
      preferredLoadout.find((id) => id !== 'bodyweight')
      ?? ownedEquipment.find((id) => id !== 'bodyweight')
      ?? 'bodyweight';
    setSelectedInventoryItemId(firstInteresting);
    setInventoryOpen(true);
  }

  if (!profile) {
    return (
      <AppShell bottomNav={<BottomNav rankColor={color} />}>
        <div className={styles.screen}>
          <div className={styles.loadingBlock}>Loading hunter profile...</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen} style={{ background: theme.bg }}>
        <div
          className={styles.radialGlow}
          style={{ background: `radial-gradient(ellipse 80% 60% at 50% 20%, ${theme.glow} 0%, transparent 65%)` }}
        />
        <ScanLines opacity={0.008} />
        <CornerBrackets color={theme.border} />

        <div className={styles.content}>
          <OrnateCard accent={color} style={{ marginBottom: 18 }}>
            <div className={styles.heroRow}>
              <div className={styles.sigilWrap}>
                <HunterIdentityBadge
                  rank={rank}
                  avatarUrl={currentUser?.avatarUrl}
                  displayMode={currentUser?.displayMode}
                  size={64}
                  animated={true}
                  alt={`${profile.name} avatar`}
                />
              </div>
              <div className={styles.heroInfo}>
                <div className={styles.heroSubLabel} style={{ color: `${color}80` }}>
                  Hunter - Rank {rank}
                </div>
                <div className={styles.heroName}>{readDisplayName() ?? profile.name}</div>
                <div className={styles.heroTitle} style={{ color }}>
                  {rankState?.title ?? 'Unranked Hunter'}{' '}
                  <span style={{ color: 'var(--color-text-3)' }}>- Lv. {rankState?.level ?? 1}</span>
                </div>
                <div className={styles.heroStreak}>
                  streak:{' '}
                  <span style={{ fontWeight: 700, color: 'var(--color-gold)' }}>{streakDays} days</span>
                </div>
              </div>
              <TrustBadge tier={profile.trustBadge ?? 'none'} size="medium" />
            </div>

            <div className={styles.xpSection}>
              <div className={styles.xpLabels}>
                <span>XP progress</span>
                <span>{xpPct}% to next rank</span>
              </div>
              <div className={styles.xpTrack}>
                <div
                  className={styles.xpFill}
                  style={{
                    width: `${xpPct}%`,
                    background: `linear-gradient(90deg, ${color}, ${color}aa)`,
                    boxShadow: `0 0 8px ${color}50`,
                  }}
                >
                  <div className={styles.xpShimmer} />
                </div>
              </div>
            </div>

            <div className={styles.socialRow}>
              {([
                { label: 'Followers', val: formatSocialCount(socialData.counts.followers), key: 'followers' as SocialTab },
                { label: 'Following', val: formatSocialCount(socialData.counts.following), key: 'following' as SocialTab },
                { label: 'Likes', val: formatSocialCount(socialData.counts.likes), key: 'likes' as SocialTab },
              ]).map((s, i) => (
                <div
                  key={s.key}
                  className={styles.socialItem}
                  style={{ borderRight: i < 2 ? `0.5px solid ${color}20` : 'none' }}
                  onClick={() => setSocialSheet(s.key)}
                >
                  <div className={styles.socialValue}>{s.val}</div>
                  <div className={styles.socialLabel} style={{ color: `${color}80` }}>{s.label}</div>
                </div>
              ))}
            </div>

            <div className={styles.italicTitle} style={{ color: `${color}70` }}>
              "{rankState?.title ?? 'Unranked Hunter'}"
            </div>
          </OrnateCard>

          <div className={styles.sectionLabel} style={{ color }}>
            <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Combat Statistics
          </div>
          <div className={styles.statGrid}>
            {STAT_META.map((meta) => {
              const val = profile.stats[meta.key];
              return (
                <div
                  key={meta.key}
                  className={styles.statCard}
                  style={{
                    background: `linear-gradient(145deg, ${meta.color}10, transparent)`,
                    border: `0.5px solid ${meta.color}35`,
                  }}
                >
                  <div className={styles.statValue} style={{ color: meta.color }}>{val}</div>
                  <div className={styles.statLabel} style={{ color: `${meta.color}99` }}>{meta.label}</div>
                  <div className={styles.statBar}>
                    <div style={{ width: `${val}%`, height: '100%', background: meta.color, borderRadius: 1 }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.sectionLabel} style={{ color }}>
            <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Health &amp; Recovery
          </div>
          <OrnateCard accent={fatigueColor} style={{ marginBottom: 14 }}>
            <div className={styles.fatigueRow}>
              <span className={styles.fatiguePulse} style={{ background: fatigueColor, boxShadow: `0 0 8px ${fatigueColor}` }} />
              <div style={{ flex: 1 }}>
                <div className={styles.fatigueStateRow}>
                  <span className={styles.fatigueStateName} style={{ color: fatigueColor }}>
                    {fatigueState.charAt(0).toUpperCase() + fatigueState.slice(1)}
                  </span>
                  <span className={styles.fatiguePct}>{fatiguePct}% fatigue</span>
                </div>
                <div className={styles.fatigueBar}>
                  <div
                    style={{
                      width: `${fatiguePct}%`,
                      height: '100%',
                      background: fatigueColor,
                      borderRadius: 3,
                      boxShadow: `0 0 6px ${fatigueColor}50`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className={styles.recoveryGrid}>
              {([
                ['Sleep', sleepDisplay, 'var(--color-accent)'],
                ['Recovery', recoveryDisplay, 'var(--color-green)'],
                ['Streak', streakMod, 'var(--color-gold)'],
              ] as const).map(([label, val, col]) => (
                <div
                  key={label}
                  className={styles.recoveryCell}
                  style={{ background: `${col}10`, border: `0.5px solid ${col}30` }}
                >
                  <div className={styles.recoveryCellValue} style={{ color: col }}>{val}</div>
                  <div className={styles.recoveryCellLabel}>{label}</div>
                </div>
              ))}
            </div>
          </OrnateCard>

          <div className={styles.sectionLabel} style={{ color }}>
            <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Active Skills
          </div>
          <div className={styles.skillPills}>
            {profile.equippedSkills
              .filter((slot) => !slot.locked && slot.skillId)
              .map((slot) => (
                <div
                  key={slot.slotIndex}
                  className={styles.skillPill}
                  style={{ background: `${color}15`, border: `0.5px solid ${color}50` }}
                >
                  <div className={styles.skillPillDot} style={{ background: color }} />
                  <span className={styles.skillPillName}>{slot.skillName}</span>
                </div>
              ))}
            {(() => {
              const freeSlots = profile.equippedSkills.filter((s) => !s.skillId).length;
              return freeSlots > 0 ? (
                <div className={styles.skillPill} style={{ background: 'var(--color-bg2)', border: '0.5px solid var(--color-b1)' }}>
                  <span className={styles.skillPillName} style={{ color: 'var(--color-text-3)' }}>
                    +{freeSlots} slots
                  </span>
                </div>
              ) : null;
            })()}
          </div>

          <div className={styles.actionTileRow}>
            <button
              className={styles.actionTile}
              style={{
                background: `linear-gradient(135deg, ${color}22, ${color}10)`,
                border: `1px solid ${color}45`,
                color,
                boxShadow: `0 0 20px ${color}12`,
              }}
              onClick={() => navigate('/skills')}
            >
              <div className={styles.actionTileShimmer} />
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M8 1.5l1.8 4.5 4.7.4-3.6 2.9 1.1 4.7L8 11.5 4 14l1.1-4.7-3.6-2.9 4.7-.4L8 1.5Z" stroke={color} strokeWidth="1.1" strokeLinejoin="round" />
              </svg>
              <span>Open Skill Tree</span>
              <span className={styles.actionTileSub} style={{ color: `${color}50` }}>Builds and passives</span>
            </button>
            <button
              className={styles.actionTile}
              style={{
                background: `linear-gradient(135deg, ${color}22, ${color}10)`,
                border: `1px solid ${color}45`,
                color,
                boxShadow: `0 0 20px ${color}12`,
              }}
              onClick={openInventory}
            >
              <div className={styles.actionTileShimmer} />
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <polygon points="8,0.5 15,4 15,12 8,15.5 1,12 1,4" fill="none" stroke={color} strokeWidth="1.2" />
                <polygon points="8,3 12,5.5 12,10.5 8,13 4,10.5 4,5.5" fill={`${color}20`} stroke={color} strokeWidth="0.6" />
              </svg>
              <span>Open Inventory</span>
              <span className={styles.actionTileSub} style={{ color: `${color}50` }}>Owned equipment</span>
            </button>
            <button
              className={styles.actionTile}
              style={{
                background: `linear-gradient(135deg, ${color}22, ${color}10)`,
                border: `1px solid ${color}45`,
                color,
                boxShadow: `0 0 20px ${color}12`,
              }}
              onClick={() => navigate('/profile/edit')}
            >
              <div className={styles.actionTileShimmer} />
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M2.5 13.5 L2.5 11 L11 2.5 L13.5 5 L5 13.5 Z" stroke={color} strokeWidth="1.1" strokeLinejoin="round" fill="none" />
                <path d="M9.5 4 L12 6.5" stroke={color} strokeWidth="1.1" />
              </svg>
              <span>Edit Profile</span>
              <span className={styles.actionTileSub} style={{ color: `${color}50` }}>Bio - stats - privacy</span>
            </button>
            <button
              className={styles.actionTile}
              style={{
                background: 'linear-gradient(135deg, #ff3a5c18, #ff3a5c08)',
                border: '1px solid #ff3a5c40',
                color: '#ff3a5c',
                boxShadow: '0 0 18px #ff3a5c10',
              }}
              onClick={async () => {
                await services.auth.logOut();
                navigate('/welcome');
              }}
            >
              <div className={styles.actionTileShimmer} />
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M9 2.5 L4 2.5 L4 13.5 L9 13.5" stroke="#ff3a5c" strokeWidth="1.2" strokeLinecap="round" fill="none" />
                <path d="M7.5 8 L13.5 8 M11 5.5 L13.5 8 L11 10.5" stroke="#ff3a5c" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </svg>
              <span>Log Out</span>
              <span className={styles.actionTileSub} style={{ color: '#ff3a5c60' }}>End session</span>
            </button>
          </div>

          {userClan && (
            <button
              className={styles.clanEntry}
              style={{
                background: `linear-gradient(135deg, ${color}15, ${color}05)`,
                border: `0.5px solid ${color}40`,
              }}
              onClick={() => navigate('/social/my-clan')}
              type="button"
            >
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill={`${color}20`} stroke={color} strokeWidth="1.4" />
                <polygon points="16,7 23,11 23,21 16,25 9,21 9,11" fill="none" stroke={color} strokeWidth="1" />
                <text x="16" y="19" textAnchor="middle" fontSize="9" fontWeight="700" fill={color} fontFamily="var(--font-mono)">
                  {userClan.tag.substring(0, 2).toUpperCase()}
                </text>
              </svg>
              <div className={styles.clanEntryInfo}>
                <div className={styles.clanEntryTag} style={{ color: `${color}80` }}>// Your Clan</div>
                <div className={styles.clanEntryName}>{userClan.name}</div>
                <div className={styles.clanEntrySub} style={{ color }}>
                  {userClan.avgRank ? `Rank ${userClan.avgRank}` : ''} - {userClan.memberCount} hunters
                </div>
              </div>
              <span className={styles.clanEntryChevron} style={{ color }}>{'\u203A'}</span>
            </button>
          )}
        </div>

        {inventoryOpen && (
          <div className={styles.inventoryModalOverlay}>
            <div className={styles.inventoryModalScrim} onClick={() => setInventoryOpen(false)} />
            <div className={styles.inventoryModalSheet} style={{ borderColor: `${color}50` }}>
              <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${color}, transparent)`, borderRadius: '18px 18px 0 0' }} />
              <div className={styles.modalHandle} />

              <div className={styles.inventoryModalHeader}>
                <div>
                  <div className={styles.modalHeaderTag} style={{ color }}>{'\u25A0'} Equipment</div>
                  <div className={styles.modalHeaderTitle}>Inventory</div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className={styles.modalOwnedCount}>{ownedStoreCount} / {STORE_EQUIPMENT_ITEM_IDS.length} owned - {coins} coins</span>
                  <button
                    className={styles.modalStoreBtn}
                    style={{ color, borderColor: `${color}35`, background: `${color}12` }}
                    onClick={() => {
                      setInventoryOpen(false);
                      navigate('/store');
                    }}
                  >
                    Go to Store -&gt;
                  </button>
                  <button className={styles.inventoryModalClose} onClick={() => setInventoryOpen(false)}>X</button>
                </div>
              </div>

              <div className={styles.equipmentGrid4}>
                {EQUIPMENT_ORDER.map((itemId) => {
                  const item = EQUIPMENT_CATALOG[itemId];
                  const owned = ownedEquipment.includes(itemId);
                  const selected = selectedInventoryItemId === itemId;

                  return (
                    <button
                      key={itemId}
                      type="button"
                      className={styles.equipmentCell}
                      onClick={() => setSelectedInventoryItemId(itemId)}
                      style={{
                        background: owned ? `${item.accentColor}18` : '#09081e',
                        borderColor: selected ? item.accentColor : owned ? `${item.accentColor}55` : '#12112a',
                        boxShadow: selected ? `0 0 18px ${item.accentColor}45` : '',
                        opacity: owned ? 1 : 0.5,
                      }}
                    >
                      {owned && <div className={styles.ownedDot} style={{ background: item.accentColor }} />}
                      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                        <polygon
                          points="10,1 18,5.5 18,14.5 10,19 2,14.5 2,5.5"
                          fill={owned ? `${item.accentColor}25` : '#0a091e'}
                          stroke={owned ? item.accentColor : '#1e1c44'}
                          strokeWidth="1.2"
                        />
                      </svg>
                      <span className={styles.cellName} style={{ color: owned ? item.accentColor : '#1e1c44', opacity: owned ? 0.9 : 0.35 }}>
                        {item.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedInventoryItem && (
                <div
                  className={styles.inventoryDetailCard}
                  style={{
                    background: `${selectedInventoryItem.accentColor}15`,
                    border: `0.5px solid ${selectedInventoryItem.accentColor}50`,
                  }}
                >
                  <div className={styles.inventoryDetailTop}>
                    <div>
                      <div className={styles.inventoryDetailName}>{selectedInventoryItem.name}</div>
                      <div className={styles.inventoryDetailCategory}>{selectedInventoryItem.category}</div>
                    </div>
                    <span
                      className={styles.inventoryStatusChip}
                      style={{
                        color: ownedEquipment.includes(selectedInventoryItem.id) ? 'var(--color-green)' : 'var(--color-text-muted)',
                        borderColor: ownedEquipment.includes(selectedInventoryItem.id) ? 'rgba(0,255,136,0.5)' : 'var(--color-b1)',
                      }}
                    >
                      {ownedEquipment.includes(selectedInventoryItem.id) ? 'OWNED' : 'LOCKED'}
                    </span>
                  </div>
                  <p className={styles.inventoryDetailText}>{selectedInventoryItem.description}</p>
                  {!ownedEquipment.includes(selectedInventoryItem.id) && selectedInventoryItem.id !== 'bodyweight' && (
                    <button
                      className={styles.inventoryStoreBtn}
                      style={{ color, borderColor: `${color}35`, background: `${color}12` }}
                      onClick={() => {
                        setInventoryOpen(false);
                        navigate('/store');
                      }}
                    >
                      Go to store -&gt;
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {socialSheet && (
          <SocialSheet
            open={true}
            activeTab={socialSheet}
            onTabChange={setSocialSheet}
            onClose={() => setSocialSheet(null)}
            data={socialData.lists}
            accentColor={color}
          />
        )}
      </div>
    </AppShell>
  );
}
