import { useEffect, useState, type CSSProperties } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { getRankTheme } from '../../lib/rankColors';
import { LEVEL_TITLES } from '../../lib/levelRewards';
import type { SessionReceipt } from '../../services/supabaseSessionCompletion';
import { readProgression } from '../../services/sessionPersistence';
import styles from './LevelUpScreen.module.css';

interface LocationState {
  userId?: string;
  returnState?: {userId:string; receipt:SessionReceipt};
}

const PARTICLES = [
  { x: -30, y: -20, delay: '0s', dur: '2.4s', size: 3, op: 0.7, anim: 'particleDrift' },
  { x: 24, y: -35, delay: '0.4s', dur: '2.8s', size: 2, op: 0.5, anim: 'particleDrift2' },
  { x: -20, y: 18, delay: '0.7s', dur: '2.2s', size: 2, op: 0.6, anim: 'particleDrift' },
  { x: 32, y: -12, delay: '0.2s', dur: '3.0s', size: 3, op: 0.4, anim: 'particleDrift2' },
] as const;

export function LevelUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const owner = useAuthStore(s => s.currentUser?.id);
  const state = (location.state as LocationState) ?? {};

  const prog = readProgression();
  const receipt = state.returnState?.receipt;
  const newLevel = receipt?.newLevel ?? prog.level;
  const rankColor = getRankTheme(prog.rank).c;
  const titles = LEVEL_TITLES.filter(t => t.level > (receipt?.prevLevel ?? newLevel)
    && t.level <= newLevel && prog.unlockedTitleModifiers.includes(t.name));
  const [visible, setVisible] = useState(false);
  const [particlesVisible, setParticlesVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 80);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setParticlesVisible(true), 200);
    return () => clearTimeout(timer);
  }, []);

  if (!owner || state.userId !== owner || state.returnState?.userId !== owner || !receipt?.leveledUp) return <Navigate to="/missions" replace />;

  return (
    <div className={styles.screen} style={{ '--rank-color': rankColor } as CSSProperties}>
      <div className={styles.bg} />


      <div className={styles.glowRing} style={{ background: `radial-gradient(circle, ${rankColor}18 0%, transparent 70%)` }} />
      <div
        className={styles.smokeRing}
        style={{ borderColor: `${rankColor}22` } as CSSProperties}
      />

      {particlesVisible && PARTICLES.map((p, i) => (
        <div
          key={i}
          className={`${styles.particle} ${styles[`drift${p.anim === 'particleDrift2' ? '2' : '1'}`]}`}
          style={{
            width: p.size,
            height: p.size,
            opacity: p.op,
            background: rankColor,
            boxShadow: `0 0 ${p.size * 3}px ${rankColor}`,
            top: `calc(50% + ${p.y}px)`,
            left: `calc(50% + ${p.x}px)`,
            animationDelay: p.delay,
            animationDuration: p.dur,
          } as CSSProperties}
        />
      ))}

      <div className={`${styles.content} ${visible ? styles.visible : ''}`}>
        <p className={`${styles.sysTag} ${styles.delay0}`} style={{ color: rankColor }}>Hunter level up</p>

        <div className={`${styles.levelBlock} ${styles.levelRevealWrap} ${styles.delay1}`}>
          <p className={styles.levelPre}>LEVEL</p>
          <div className={styles.levelNumWrap}>
            <p className={styles.levelNum} style={{ color: rankColor }}>{newLevel}</p>
            <span className={styles.levelSweep} style={{ background: `${rankColor}15` } as CSSProperties} />
          </div>
          <p className={styles.levelPost}>REACHED</p>
        </div>

        <div className={`${styles.divider} ${styles.delay2}`} style={{ background: `${rankColor}30` }} />

        <div className={`${styles.milestoneCard} ${styles.delay3}`}>
          <div className={styles.milestoneTag}>Level {receipt.prevLevel} → {newLevel}</div>
          <p className={styles.milestoneHeading}>+{receipt.awardedXp} XP
            {receipt.awardedCoins > 0 && <span> · +{receipt.awardedCoins} Gold</span>}
          </p>
          {titles.length > 0 ? <>
            <p className={styles.milestoneHeading}>Title unlocked · {titles.map(t=>t.name).join(' · ')}</p>
            <p className={styles.milestoneBody}>Equip your new title in Titles and emotes.</p>
          </> : <p className={styles.milestoneBody}>Your training level increased. Clear a rank exam in Arena to advance your hunter rank.</p>}
        </div>

        <button
          className={`${styles.ackBtn} ${styles.delay4}`}
          style={{ borderColor: `${rankColor}60`, color: rankColor }}
          onClick={() => navigate('/session/complete', { replace: true, state: state.returnState })}
        >
          <span className={styles.ackShimmer} style={{ background: `${rankColor}15` }} />
          View workout summary
        </button>

        <p className={styles.footNote}>Level {newLevel} · Progress archived</p>
      </div>
    </div>
  );
}
