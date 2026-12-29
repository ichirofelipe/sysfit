import { ModerationMenu } from '../../components/Moderation';
import { DirectoryStrip } from '../../components/HunterStrip';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppShell, OrnateCard, TrustBadge, RankBadgeImg } from '../../components';
import type { Rank } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import { EMPTY_SOCIAL_DATA, type OtherHunterProfileData } from '../../lib/socialTypes';
import {
  formatSocialCount,
  readOtherHunterProfileData,
  toggleSupabaseFollow,
} from '../../services/supabaseSocialGraph';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './OtherHunterProfile.module.css';

interface LocationState {
  rankKey?: Rank;
  stealthMode?: boolean;
  hunterName?: string;
}

function isHighTier(rank: Rank) {
  return ['S', 'SS', 'SSS', 'Monarch'].includes(rank);
}

export function OtherHunterProfileScreen() {
  const {id}=useParams();
  return <ProfileView key={id}/>;
}

function ProfileView() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ id: string }>();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const state = (location.state as LocationState | null) ?? null;

  const fallbackRank: Rank = state?.rankKey ?? 'E';
  const fallbackName = state?.hunterName ?? 'Hunter';
  const [profileData, setProfileData] = useState<OtherHunterProfileData | null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [attempt,retry]=useState(0);
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      const targetId = params.id ?? '';
      try {
        const data = await readOtherHunterProfileData(targetId, currentUserId);
        if (cancelled) return;
        setStatus('ready');setProfileData(data);
        setFollowing(data?.social.isFollowing ?? false);
      } catch {
        if (cancelled) return;
        setStatus('error');setProfileData(null);
        setFollowing(false);
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [currentUserId, params.id,attempt]);

  const rankKey = profileData?.rankKey ?? fallbackRank;
  const hunterName = profileData?.name ?? fallbackName;
  const stealthMode = !profileData || profileData.stealthMode;
  const social = profileData?.social ?? EMPTY_SOCIAL_DATA;
  const isSelf = profileData?.isSelf ?? currentUserId === params.id;
  const theme = getRankTheme(rankKey);
  const trustTier = profileData?.trustBadge ?? 'none';
  const statValues = profileData
    ? [profileData.stats.strength, profileData.stats.speed, profileData.stats.stamina, profileData.stats.discipline]
    : [null, null, null, null];
  const statCards = [
    { label: 'Strength', value: statValues[0] ?? null, accent: 'var(--color-accent)' },
    { label: 'Speed', value: statValues[1] ?? null, accent: 'var(--color-gold)' },
    { label: 'Stamina', value: statValues[2] ?? null, accent: 'var(--color-green)' },
    { label: 'Arena activity', value: statValues[3] ?? null, accent: 'var(--color-teal, #00e8d0)' },
  ];

  async function handleFollowToggle() {
    if (!profileData || !currentUserId || isSelf) return;

    const nextOptimistic = !following;
    setFollowing(nextOptimistic);
    setProfileData((current) => current
      ? {
          ...current,
          social: {
            ...current.social,
            isFollowing: nextOptimistic,
            counts: {
              ...current.social.counts,
              followers: Math.max(0, current.social.counts.followers + (nextOptimistic ? 1 : -1)),
            },
          },
        }
      : current);

    try {
      const next = await toggleSupabaseFollow(currentUserId, profileData.userId);
      setFollowing(next);
      setProfileData((current) => current
        ? {
            ...current,
            social: {
              ...current.social,
              isFollowing: next,
            },
          }
        : current);
    } catch {
      setFollowing(!nextOptimistic);
      setProfileData((current) => current
        ? {
            ...current,
            social: {
              ...current.social,
              isFollowing: !nextOptimistic,
              counts: {
                ...current.social.counts,
                followers: Math.max(0, current.social.counts.followers + (nextOptimistic ? -1 : 1)),
              },
            },
          }
        : current);
    }
  }

  if(status==='loading')return <p role="status">Loading hunter…</p>;
  if(status==='error')return <section role="alert">Unable to load hunter.
    <button onClick={()=>{setStatus('loading');retry(n=>n+1);}}>Retry</button>
    <button onClick={()=>navigate(-1)}>Back</button>
  </section>;
  const followLabel = isSelf ? 'Your Profile' : !profileData ? 'Unavailable' : following ? 'Following' : stealthMode ? 'Follow' : '+ Follow';

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: theme.bg }}>
        {stealthMode ? (
          <div className={styles.centeredContent}>
            <button type="button" className={styles.msgBtn} style={{ alignSelf: 'flex-start' }} onClick={() => navigate(-1)} aria-label="Go back">
              {'<-'}
            </button>

            <div
              className={styles.stealthBadge}
              style={{ background: `${theme.c}10`, border: `0.5px solid ${theme.c}30`, color: `${theme.c}70` }}
            >
              {'\u25A0'} Private profile
            </div>

            <RankBadgeImg rankKey={rankKey} size={90} spinRing={isHighTier(rankKey)} glowIntensity={0.14} />

            <div style={{ textAlign: 'center' }}>
              <div className={styles.hunterName}>{hunterName}</div>
              <div style={{ fontSize: 13, color: theme.c, fontFamily: 'var(--font-mono)', marginBottom: 2 }}>
                Rank {rankKey} - {theme.label}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-text-muted, var(--color-text-3))', fontFamily: 'var(--font-mono)' }}>
                Game stats unavailable
              </div>
            </div>

            {profileData && <TrustBadge tier={trustTier} size="full" />}

            <OrnateCard accent={theme.border} style={{ width: '100%', textAlign: 'center' }}>
              <div className={styles.lockNotice}>
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                  <rect x="6" y="13" width="16" height="11" rx="2" stroke={theme.c} strokeWidth="1.4" />
                  <path d="M9 13 Q9 7 14 7 Q19 7 19 13" stroke={theme.c} strokeWidth="1.4" fill="none" />
                  <circle cx="14" cy="18.5" r="1.8" fill={theme.c} />
                </svg>
                <div style={{ fontSize: 13, color: 'var(--color-text-muted, var(--color-text-3))', lineHeight: 1.6 }}>
                  This hunter has <span style={{ color: 'var(--color-accent)' }}>Stealth</span> equipped.
                  <br />
                  Stats, skills and activity are hidden.
                </div>
              </div>
            </OrnateCard>

            <div className={styles.actionRow}>
              <button
                type="button"
                className={`${styles.followBtn} ${following ? styles.followBtnActive : ''}`}
                style={
                  following || isSelf
                    ? { background: `${theme.c}20`, borderColor: `${theme.c}60`, color: theme.c }
                    : {
                        background: `linear-gradient(135deg,${theme.c}dd,${theme.c}99)`,
                        borderColor: `${theme.c}60`,
                        color: '#fff',
                        boxShadow: `0 0 20px ${theme.c}25`,
                      }
                }
                onClick={() => { void handleFollowToggle(); }}
                disabled={isSelf || !profileData || !currentUserId}
              >
                {followLabel}
              </button>
              <button type="button" className={styles.msgBtn} onClick={()=>window.dispatchEvent(new Event('sysfit:friends'))}>Friends chat</button>
              {!isSelf && params.id && <ModerationMenu kind="hunter" id={params.id} author={params.id} name={hunterName} onBlock={()=>navigate('/feed',{replace:true})}/>}
            </div>
          </div>
        ) : (
          <div className={styles.scrollContent}>
            <button type="button" className={styles.msgBtn} style={{ marginBottom: 12 }} onClick={() => navigate(-1)} aria-label="Go back">
              {'<-'}
            </button>

            <DirectoryStrip id={params.id??''} name={hunterName} rank={rankKey}/>
            <OrnateCard accent={theme.c} style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
                <RankBadgeImg rankKey={rankKey} size={64} spinRing={isHighTier(rankKey)} glowIntensity={isHighTier(rankKey) ? 0.18 : 0.08} />
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 13,
                      color: `${theme.c}80`,
                      textTransform: 'uppercase',
                      letterSpacing: '0.1em',
                      marginBottom: 4,
                    }}
                  >
                    Hunter - Rank {rankKey}
                  </div>
                  <div className={styles.hunterName} style={{ textAlign: 'left', fontSize: 18 }}>
                    {hunterName}
                  </div>
                  <div style={{ fontSize: 13, color: theme.c, marginBottom: 4 }}>
                    {profileData?.title ?? theme.label} -{' '}
                    <span style={{ color: 'var(--color-text-muted, var(--color-text-3))' }}>
                      Lv. {profileData?.level ?? 1}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--color-gold)', fontFamily: 'var(--font-mono)' }}>
                    streak: <span style={{ fontWeight: 700 }}>{profileData?.streakDays ?? 0} days</span>
                  </div>
                </div>
                <TrustBadge tier={trustTier} size="medium" />
              </div>

              <div className={styles.socialRow} style={{ borderTop: `0.5px solid ${theme.c}20` }}>
                {[
                  { label: 'Followers', val: formatSocialCount(social.counts.followers) },
                  { label: 'Following', val: formatSocialCount(social.counts.following) },
                  { label: 'Likes', val: formatSocialCount(social.counts.likes) },
                ].map((item, index) => (
                  <div key={item.label} className={styles.socialItem} style={{ borderRight: index < 2 ? `0.5px solid ${theme.c}20` : 'none' }}>
                    <div className={styles.socialVal}>{item.val}</div>
                    <div className={styles.socialLbl} style={{ color: `${theme.c}80` }}>
                      {item.label}
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.clanRow} style={{ background: `${theme.c}10`, border: `0.5px solid ${theme.c}30` }}>
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <polygon points="6,0.5 11,3 11,9 6,11.5 1,9 1,3" fill="none" stroke={theme.c} strokeWidth="1.2" />
                </svg>
                <span style={{ fontSize: 13, color: theme.c, fontFamily: 'var(--font-mono)', flex: 1 }}>No clan linked</span>
                <span style={{ fontSize: 13, color: 'var(--color-text-muted, var(--color-text-3))', fontFamily: 'var(--font-mono)' }}>
                  Social profile
                </span>
              </div>

              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={`${styles.followBtn} ${following ? styles.followBtnActive : ''}`}
                  style={
                    following || isSelf
                      ? { flex: 2, background: `${theme.c}20`, borderColor: `${theme.c}60`, color: theme.c }
                      : {
                          flex: 2,
                          background: `linear-gradient(135deg,${theme.c}dd,${theme.c}99)`,
                          borderColor: `${theme.c}60`,
                          color: '#fff',
                          boxShadow: `0 0 20px ${theme.c}30`,
                        }
                  }
                  onClick={() => { void handleFollowToggle(); }}
                  disabled={isSelf || !profileData || !currentUserId}
                >
                  {followLabel}
                </button>
                <button type="button" className={styles.msgBtn} onClick={()=>window.dispatchEvent(new Event('sysfit:friends'))}>Friends chat</button>
              {!isSelf && params.id && <ModerationMenu kind="hunter" id={params.id} author={params.id} name={hunterName} onBlock={()=>navigate('/feed',{replace:true})}/>}
              </div>
            </OrnateCard>

            <div className={styles.sectionLabel} style={{ color: theme.c }}>
              <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Combat Statistics
            </div>
            <div className={styles.statGrid}>
              {statCards.map(({ label, value, accent }) => (
                <div
                  key={label}
                  className={styles.statCard}
                  style={{
                    background: `linear-gradient(145deg,${accent}10,transparent)`,
                    border: `0.5px solid ${value != null ? `${accent}35` : 'var(--color-border, var(--color-b1))'}`,
                  }}
                >
                  {value !== null ? (
                    <div className={styles.statNum} style={{ color: accent }}>
                      {value}
                    </div>
                  ) : (
                    <div className={styles.statHidden}>HIDDEN</div>
                  )}
                  <div className={styles.statLabel} style={{ color: value != null ? `${accent}99` : 'var(--color-accent)' }}>
                    {label}
                  </div>
                  {value !== null && (
                    <div className={styles.statBar}>
                      <div style={{ width: `${value}%`, height: '100%', background: accent, borderRadius: 1 }} />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className={styles.sectionLabel} style={{ color: theme.c }}>
              <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Recent Posts
            </div>
            {(profileData?.posts ?? []).length > 0 ? (
              profileData?.posts.map((post) => (
                <div key={post.id} className={styles.postCard} style={{ border: `0.5px solid ${theme.c}25` }}>
                  <div className={styles.postContent}>{post.content}</div>
                  <div className={styles.postMeta}>
                    <span className={styles.postTime}>{post.time}</span>
                    <div className={styles.postLikes}>
                      <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                        <path
                          d="M5.5 9.5 C5.5 9.5 1 6.5 1 3.8 C1 2.3 2.1 1 3.5 1 C4.3 1 5 1.5 5.5 2.2 C6 1.5 6.7 1 7.5 1 C8.9 1 10 2.3 10 3.8 C10 6.5 5.5 9.5 5.5 9.5Z"
                          stroke="var(--color-text-muted, var(--color-text-3))"
                          strokeWidth="1"
                          fill="none"
                        />
                      </svg>
                      {post.likes}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className={styles.postCard} style={{ border: `0.5px solid ${theme.c}25` }}>
                <div className={styles.postContent}>No public posts yet.</div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
