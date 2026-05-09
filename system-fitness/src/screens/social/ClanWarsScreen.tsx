import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell, BottomNav, CornerBrackets, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './Social.module.css';

type WarState = 'no-war-active' | 'war-in-progress' | 'war-results';

export function ClanWarsScreen() {
  const { id = '1' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const progression = readProgression();
  const rank = progression.rank as Rank;
  const color = getRankTheme(rank).c;
  const unlocked = ['B', 'A', 'S', 'SS', 'SSS', 'Monarch'].includes(rank);
  const [claimed, setClaimed] = useState(false);

  const warState = useMemo<WarState>(() => {
    const variant = id.length % 3;
    return variant === 0 ? 'no-war-active' : variant === 1 ? 'war-in-progress' : 'war-results';
  }, [id]);

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate(`/social/clan/${id}`)}>Clan profile</button>
          <p className={styles.sysTag}>// Clan wars</p>
          <h1 className={styles.title}>Weekly war room</h1>

          {!unlocked ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>Locked</p>
              <p style={{ color: '#7ec8e8', fontSize: 14 }}>Clan Wars unlock at Rank B</p>
            </div>
          ) : warState === 'no-war-active' ? (
            <>
              <div className={styles.card}>
                <p className={styles.cardTag}>No active war</p>
                <p style={{ color: '#7ec8e8', fontSize: 14, marginBottom: 8 }}>Starts Monday</p>
              </div>
              <div className={styles.card}>
                <p className={styles.cardTag}>Recent results</p>
                {['Won vs Ember Hall 42-33', 'Lost vs Tidebreak 28-31', 'Won vs Night Array 39-35'].map((result) => (
                  <p key={result} style={{ color: '#7ec8e8', fontSize: 12, marginBottom: 6 }}>{result}</p>
                ))}
              </div>
            </>
          ) : warState === 'war-in-progress' ? (
            <>
              <div className={styles.card}>
                <p className={styles.cardTag}>War in progress</p>
                <p style={{ color: '#F5F3FF', fontSize: 16, marginBottom: 8 }}>Iron Republic vs Tidebreak</p>
                <p style={{ color: '#6d6897', fontSize: 11, marginBottom: 12 }}>Time remaining: 2d 14h</p>
                <div style={{ display: 'grid', gap: 10 }}>
                  <div>
                    <p style={{ color: '#7ec8e8', fontSize: 11 }}>Iron Republic</p>
                    <div className={styles.progressTrack}><div className={styles.progressFill} style={{ width: '68%', background: '#00b8ff' }} /></div>
                  </div>
                  <div>
                    <p style={{ color: '#7ec8e8', fontSize: 11 }}>Tidebreak</p>
                    <div className={styles.progressTrack}><div className={styles.progressFill} style={{ width: '54%', background: '#00ff88' }} /></div>
                  </div>
                </div>
              </div>
              <button className={styles.cta} onClick={() => navigate('/session/focus')}>
                Contribute a session
                <div className={styles.shimmer} />
              </button>
              <div className={styles.card}>
                <p className={styles.cardTag}>Recent contributions</p>
                {['Vex - Upper Body - 12m ago', 'Mira - Cardio Endurance - 28m ago', 'Kael - Full Body - 41m ago'].map((entry) => (
                  <p key={entry} style={{ color: '#7ec8e8', fontSize: 12, marginBottom: 6 }}>{entry}</p>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className={styles.card}>
                <p className={styles.cardTag} style={{ color: '#00ff88' }}>War results</p>
                <p style={{ color: '#00ff88', fontSize: 18, marginBottom: 8 }}>Victory secured</p>
                <p style={{ color: '#7ec8e8', fontSize: 12, marginBottom: 6 }}>Score: 41 - 32</p>
                <p style={{ color: '#7ec8e8', fontSize: 12 }}>Points earned: +200</p>
              </div>
              <button className={styles.cta} onClick={() => setClaimed(true)}>
                {claimed ? 'Rewards claimed' : 'Claim rewards'}
                <div className={styles.shimmer} />
              </button>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
