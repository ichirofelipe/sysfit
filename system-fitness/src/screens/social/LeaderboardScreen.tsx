import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, OrnateCard } from '../../components';
import { computeSocialUnlocks } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import type { LeaderboardEntry, LeaderboardPeriod, Rank } from '../../domain/types';
import styles from './Social.module.css';

const PERIODS: LeaderboardPeriod[] = ['weekly', 'all-time', 'by-rank'];
const PERIOD_LABELS: Record<LeaderboardPeriod, string> = { weekly: 'Weekly', 'all-time': 'All time', 'by-rank': 'By rank' };


export function LeaderboardScreen() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

  const [status,setStatus]=useState('Loading standings…');
  const [retry,setRetry]=useState(0);
  const prog = readProgression();
  const unlocks = computeSocialUnlocks(prog.rank as Rank);
  const color = getRankTheme(prog.rank as Rank).c;

  useEffect(() => {
    if (!unlocks.canAccessLeaderboard) return;
    let live=true;
    services.social.getLeaderboard(period).then(rows=>{
      if(live){setEntries(rows);setStatus(rows.length?'':'No hunters ranked yet.');}
    },()=>{if(live)setStatus('Could not load standings.');});
    return ()=>{live=false;};
  }, [period, unlocks.canAccessLeaderboard,retry]);

  const top3 = entries.filter((e) => e.rank <= 3).sort((a, b) => a.rank - b.rank);
  const rest = top3.length < 3 ? entries : entries.filter((e) => e.rank > 3);

  if (!unlocks.canAccessLeaderboard) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <div className={styles.content}>
            <p className={styles.sysTag} style={{ color }}>Leaderboard</p>
            <h1 className={styles.title}>Rankings</h1>
            <OrnateCard accent={color} style={{ marginTop: 24 }}>
              <div style={{ textAlign: 'center', padding: '20px 16px' }}>
                <p style={{ fontSize: 32, marginBottom: 12 }}>🔒</p>
                <p style={{ fontSize: 14, color: '#7ec8e8', marginBottom: 6 }}>Leaderboard locked</p>
                <p style={{ fontSize: 13, color: 'var(--color-text-2)', lineHeight: 1.5 }}>
                  Competitive rankings unlock at Rank B.
                  <br />
                  Reach Rank B to see where you stand globally.
                </p>
                {unlocks.requiredRankForNext && (
                  <p style={{ fontSize: 13, color: '#00b8ff', marginTop: 12, fontFamily: 'var(--font-mono)' }}>
                    Next: {unlocks.nextUnlockLabel}
                  </p>
                )}
              </div>
            </OrnateCard>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <p className={styles.sysTag} style={{ color }}>Leaderboard</p>
          <h1 className={styles.title}>Rankings</h1>
          <p style={{ fontSize: 13, color: '#00b8ff', fontFamily: 'var(--font-mono)', marginBottom: 12, letterSpacing: '0.08em' }}>
            {period==='by-rank'?'Rank '+prog.rank:'All ranks'} · Hidden entries keep their places
          </p>

          <div className={styles.tabBar}>
            {PERIODS.map((p) => (
              <button key={p} className={`${styles.tab} ${period === p ? styles.tabActive : ''}`} onClick={() => {if(p!==period){setEntries([]);setStatus('Loading standings…');setPeriod(p);}}}>
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>

          {status && <p role="status">{status} <button className={styles.backLink} onClick={()=>setRetry(n=>n+1)}>Refresh</button></p>}
          {period!=='weekly' && <p>Lifetime XP plus attributes · Top 100 and your place</p>}
          {top3.length >= 3 && (
            <>
              <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span style={{ opacity: 0.5 }}>■</span> Top hunters
              </div>
              <div className={styles.podium}>
                <div className={styles.podiumItem} style={{ height: 80 }}>
                  <p className={styles.podiumName}>{top3[1].name}</p>
                  <p className={styles.podiumRank} style={{ color: 'var(--color-text-2)' }}>Rank {top3[1].hunterRank}</p>
                  <p className={styles.podiumScore} style={{ fontSize: 13, color: '#7ec8e8' }}>{top3[1].score.toLocaleString()}</p>
                  <p className={styles.podiumPlace} style={{ color: '#B4B2A9' }}>2nd</p>
                </div>
                <div className={`${styles.podiumItem} ${styles.podiumFirst}`} style={{ height: 110 }}>
                  <p className={styles.podiumName}>{top3[0].name}</p>
                  <p className={styles.podiumRank} style={{ color: '#2a1800' }}>Rank {top3[0].hunterRank}</p>
                  <p className={styles.podiumScore} style={{ fontSize: 13, color: '#ffc040' }}>{top3[0].score.toLocaleString()}</p>
                  <p className={styles.podiumPlace} style={{ color: '#ffc040', fontWeight: 500 }}>1st</p>
                </div>
                <div className={styles.podiumItem} style={{ height: 64 }}>
                  <p className={styles.podiumName}>{top3[2].name}</p>
                  <p className={styles.podiumRank} style={{ color: 'var(--color-text-2)' }}>Rank {top3[2].hunterRank}</p>
                  <p className={styles.podiumScore} style={{ fontSize: 13, color: '#7ec8e8' }}>{top3[2].score.toLocaleString()}</p>
                  <p className={styles.podiumPlace} style={{ color: '#888780' }}>3rd</p>
                </div>
              </div>
            </>
          )}

          <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> Ranking list
          </div>
          <div className={styles.clanList}>
            {rest.map((entry) => (
              <OrnateCard key={entry.rank} accent={entry.isCurrentUser ? color : getRankTheme(entry.hunterRank).c}>
                <div
                  className={styles.row}
                  onClick={() => !entry.isCurrentUser && entry.userId && navigate(`/social/hunter/${entry.userId}`)}
                  style={{ cursor: entry.isCurrentUser ? 'default' : 'pointer', padding: 0, borderBottom: 'none' }}
                >
                  <div className={styles.memberRow}>
                    <span className={styles.memberRank} style={{ color: entry.isCurrentUser ? color : 'var(--color-text-muted)' }}>{entry.rank}</span>
                    <span className={styles.memberName} style={{ color: entry.isCurrentUser ? color : '#7ec8e8', fontWeight: entry.isCurrentUser ? 500 : 400 }}>{entry.name}</span>
                    <span className={styles.memberBadge} style={{ background: 'var(--color-bg2)', border: `0.5px solid ${entry.isCurrentUser ? color : 'var(--color-b1)'}`, color: entry.isCurrentUser ? color : 'var(--color-text-muted)' }}>
                      {entry.hunterRank}
                    </span>
                  </div>
                  <span className={styles.memberScore} style={{ color: entry.isCurrentUser ? color : 'var(--color-text-muted)' }}>{entry.score.toLocaleString()}</span>
                </div>
              </OrnateCard>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
