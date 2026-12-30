import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ProfilePosts } from '../home/ProfilePosts';
import { AppShell, MentorBadge } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import type { FriendProfile } from '../../domain/types';
import styles from './Social.module.css';

const STAT_META = [
  { key: 'strength' as const, label: 'Str' },
  { key: 'speed' as const, label: 'Spd' },
  { key: 'stamina' as const, label: 'Sta' },
  { key: 'discipline' as const, label: 'Activity' },
];

export function FriendProfileScreen() {
  const {id}=useParams();
  return <ProfileView key={id}/>;
}

function ProfileView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [friend, setFriend] = useState<FriendProfile | null>(null);

  const [failure,setFailure]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(() => {
    let live=true;
    if(id)services.social.getFriendProfile(id).then(value=>{
      if(live)setFriend(value);
    },()=>{if(live)setFailure(true);});
    return ()=>{live=false;};
  }, [id,retry]);
  if (failure || !id) return <section role="alert">This profile is unavailable or private.
    <button onClick={()=>{setFailure(false);setRetry(n=>n+1);}}>Retry</button>
    <button onClick={()=>navigate(-1)}>Back</button></section>;
  if (!friend) return <p role="status">Loading profile…</p>;


  const color = getRankTheme(friend.rank).c;
  const showMentorBadge = ['A', 'S', 'SS', 'SSS', 'Monarch'].includes(friend.rank);

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/social/leaderboard')}>
            {'<-'} Leaderboard
          </button>
          <p className={styles.sysTag}>Friend profile</p>

          <div className={styles.card} style={{ textAlign: 'center', padding: 16 }}>
            <div className={styles.profileHex}>
              <svg className={styles.hexSpin} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} viewBox="0 0 56 56">
                <polygon points="28,1 53,15 53,41 28,55 3,41 3,15" fill="none" stroke="#0d2a46" strokeWidth="0.8" strokeDasharray="3 2" />
              </svg>
              <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} viewBox="0 0 56 56">
                <polygon points="28,5 51,18 51,38 28,51 5,38 5,18" fill={`${color}18`} stroke={color} strokeWidth="1.5" />
              </svg>
              <span style={{ fontSize: 20, fontWeight: 500, color, position: 'relative', zIndex: 2 }}>{friend.name[0]}</span>
            </div>
            <p className={styles.profileName} style={{ color }}>{friend.name}</p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              <p className={styles.profileMeta} style={{ color: `${color}80` }}>
                Hunter · Rank {friend.rank} - Lv {friend.level}
              </p>
              {showMentorBadge && <MentorBadge size="sm" color={color} />}
            </div>
            <p className={styles.profileTitle} style={{ color }}>"{friend.title}"</p>
          </div>

          <div className={styles.statsGrid4}>
            {STAT_META.map(m => (
              <div key={m.key} className={styles.statBox}>
                <p className={styles.statBoxValueSm} style={{ color }}>{friend.stats[m.key]}</p>
                <p className={styles.statBoxLabel}>{m.label}</p>
              </div>
            ))}
          </div>

          <div className={styles.card}>
            <p className={styles.cardTag}>Recent activity</p>
            {friend.recentActivity.map((a, i) => (
              <div key={i} className={styles.row}>
                <span style={{ fontSize: 13, color: a.color ?? '#7ec8e8' }}>{a.label}</span>
                <span style={{ fontSize: 13, color: a.color ?? '#b4c9e6', fontFamily: 'var(--font-mono)' }}>{a.time}</span>
              </div>
            ))}
          </div>

          <ProfilePosts authorId={friend.userId}/>

          <button className={styles.cta}>
            Add friend
            <div className={styles.shimmer} />
          </button>
        </div>
      </div>
    </AppShell>
  );
}
