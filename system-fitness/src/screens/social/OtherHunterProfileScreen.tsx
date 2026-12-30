import { ModerationMenu } from '../../components/Moderation';
import { DirectoryStrip } from '../../components/HunterStrip';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { OrnateCard, TrustBadge, RankBadgeImg } from '../../components';
import { readProgression } from '../../services/sessionPersistence';
import { ProfilePosts } from '../home/ProfilePosts';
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
  const showStats = profileData && !profileData.stealthMode;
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
  return (
    <div className={styles.screen}>
      <div className={styles.top}>
        <button type="button" className={styles.back} onClick={()=>navigate(-1)} aria-label="Go back">
          <ArrowLeft size={19}/>
        </button>
        <h1>{hunterName}</h1>
        {!isSelf && params.id && <ModerationMenu kind="hunter" id={params.id} author={params.id}
          name={hunterName} onBlock={()=>navigate('/feed',{replace:true})}/>}
      </div>
      {showStats && params.id && <DirectoryStrip id={params.id} name={hunterName} rank={rankKey}/>}
      {showStats ? <OrnateCard accent={theme.c}>
        <div className={styles.identity}>
          <RankBadgeImg rankKey={rankKey} size={56} spinRing={isHighTier(rankKey)} glowIntensity={0.14}/>
          <div>
            <strong style={{color:theme.c}}>Rank {rankKey} · {profileData.title}</strong>
            <p>Level {profileData.level} · {profileData.streakDays} day streak</p>
          </div>
          {trustTier!=='none' && <TrustBadge tier={trustTier} size="medium"/>}
        </div>
        <div className={styles.socialRow}>
          {([
            ['Followers',social.counts.followers],
            ['Following',social.counts.following],
            ['Likes',social.counts.likes],
          ] as const).map(([label,value])=><div key={label}>
            <strong>{formatSocialCount(value)}</strong>{label}
          </div>)}
        </div>
        {!isSelf && <div className={styles.actionRow}>
          <button type="button" className={styles.followBtn} aria-pressed={following}
            onClick={()=>void handleFollowToggle()} disabled={!currentUserId}>
            {following?'Following':'+ Follow'}
          </button>
          {readProgression().rank!=='E' && <button type="button"
            onClick={()=>window.dispatchEvent(new Event('sysfit:friends'))}>Friends chat</button>}
        </div>}
        <details className={styles.stats}>
          <summary>Combat statistics</summary>
          <div className={styles.statGrid}>
            {statCards.map(({label,value,accent})=><div key={label}>
              <strong style={{color:accent}}>{value ?? 'Hidden'}</strong>
              {label}
            </div>)}
          </div>
        </details>
      </OrnateCard> : <p className={styles.private}>
        <LockKeyhole size={16} aria-hidden/>Game stats are private.
      </p>}
      {params.id && <ProfilePosts authorId={params.id}/>}
    </div>
  );
}
