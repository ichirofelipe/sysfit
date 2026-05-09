import { useEffect, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ScanLines, CornerBrackets } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression, unlockTitleModifier } from '../../services/sessionPersistence';
import styles from './LevelUpScreen.module.css';

interface LocationState {
  newLevel?: number;
  prevLevel?: number;
  rankColor?: string;
  returnTo?: string;
  returnState?: unknown;
}

interface Milestone {
  type: 'lore' | 'xp-bonus' | 'title' | 'emote';
  heading: string;
  body: string;
  accentColor: string;
}

const PARTICLES = [
  { x: -30, y: -20, delay: '0s', dur: '2.4s', size: 3, op: 0.7, anim: 'particleDrift' },
  { x: 24, y: -35, delay: '0.4s', dur: '2.8s', size: 2, op: 0.5, anim: 'particleDrift2' },
  { x: -20, y: 18, delay: '0.7s', dur: '2.2s', size: 2, op: 0.6, anim: 'particleDrift' },
  { x: 32, y: -12, delay: '0.2s', dur: '3.0s', size: 3, op: 0.4, anim: 'particleDrift2' },
] as const;

const MILESTONES: Record<number, Milestone> = {
  5: {
    type: 'xp-bonus',
    heading: 'System bonus activated',
    body: '+10% XP gain for the next 48 hours. Your early consistency has been noted by the system.',
    accentColor: '#ffc040',
  },
  10: {
    type: 'lore',
    heading: 'System log - fragment 001',
    body: 'Signal detected at outlier threshold. Subject shows deviation from baseline projections. Continued monitoring protocol engaged. Anomaly classification: pending.',
    accentColor: '#00b8ff',
  },
  15: {
    type: 'xp-bonus',
    heading: 'System bonus activated',
    body: '+10% XP gain for the next 48 hours. Consistency is the rarest currency in this system.',
    accentColor: '#ffc040',
  },
  20: {
    type: 'title',
    heading: 'Title modifier unlocked',
    body: 'Prefix "Relentless" is now available. Apply it to your title from your profile page.',
    accentColor: '#7ec8e8',
  },
  25: {
    type: 'emote',
    heading: 'Emote unlocked',
    body: '"System acknowledged" - now available in clan chat reactions.',
    accentColor: '#00ff88',
  },
  30: {
    type: 'lore',
    heading: 'System log - fragment 002',
    body: 'Biological adaptation confirmed. Performance ceiling has shifted beyond projection model. Recalibrating subject classification. Status: non-standard.',
    accentColor: '#00b8ff',
  },
  40: {
    type: 'xp-bonus',
    heading: 'System bonus activated',
    body: '+10% XP gain for the next 48 hours. Forty levels. The system did not expect this.',
    accentColor: '#ffc040',
  },
  50: {
    type: 'lore',
    heading: 'System log - fragment 003',
    body: 'Subject has exceeded all classification boundaries. Initiating new monitoring protocol. The system is watching. The system is learning.',
    accentColor: '#ff3a5c',
  },
};

function getMilestone(level: number): Milestone | null {
  return MILESTONES[level] ?? null;
}

export function LevelUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState) ?? {};

  const prog = readProgression();
  const newLevel = state.newLevel ?? prog.level;
  const rankColor = state.rankColor ?? getRankTheme(prog.rank).c;
  const milestone = getMilestone(newLevel);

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

  return (
    <div className={styles.screen} style={{ '--rank-color': rankColor } as CSSProperties}>
      <div className={styles.bg} />
      <ScanLines />
      <CornerBrackets color={rankColor} />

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
        <p className={`${styles.sysTag} ${styles.delay0}`} style={{ color: rankColor }}>// SYSTEM EVENT</p>

        <div className={`${styles.levelBlock} ${styles.levelRevealWrap} ${styles.delay1}`}>
          <p className={styles.levelPre}>LEVEL</p>
          <div className={styles.levelNumWrap}>
            <p className={styles.levelNum} style={{ color: rankColor }}>{newLevel}</p>
            <span className={styles.levelSweep} style={{ background: `${rankColor}15` } as CSSProperties} />
          </div>
          <p className={styles.levelPost}>REACHED</p>
        </div>

        <div className={`${styles.divider} ${styles.delay2}`} style={{ background: `${rankColor}30` }} />

        {milestone ? (
          <div
            className={`${styles.milestoneCard} ${styles.delay3}`}
            style={{ borderColor: `${milestone.accentColor}40`, background: `${milestone.accentColor}08` }}
          >
            <div className={styles.milestoneTag} style={{ color: milestone.accentColor }}>
              {milestone.type === 'lore' && '// LORE FRAGMENT'}
              {milestone.type === 'xp-bonus' && '// XP BONUS WINDOW'}
              {milestone.type === 'title' && '// TITLE MODIFIER UNLOCKED'}
              {milestone.type === 'emote' && '// EMOTE UNLOCKED'}
            </div>
            <p className={styles.milestoneHeading} style={{ color: milestone.accentColor }}>
              {milestone.heading}
            </p>
            <p className={styles.milestoneBody}>{milestone.body}</p>
          </div>
        ) : (
          <div className={`${styles.genericCard} ${styles.delay3}`}>
            <p className={styles.genericText}>
              Each level is earned - not granted. The system records your progress.
            </p>
          </div>
        )}

        <button
          className={`${styles.ackBtn} ${styles.delay4}`}
          style={{ borderColor: `${rankColor}60`, color: rankColor }}
          onClick={() => {
            if (milestone?.type === 'title') {
              const match = milestone.body.match(/"([^"]+)"/);
              if (match) unlockTitleModifier(match[1]);
            }

            if (state.returnTo) {
              navigate(state.returnTo, { replace: true, state: state.returnState });
              return;
            }

            navigate('/home', { replace: true });
          }}
        >
          <span className={styles.ackShimmer} style={{ background: `${rankColor}15` }} />
          Acknowledged
        </button>

        <p className={styles.footNote}>Level {newLevel} · Progress archived</p>
      </div>
    </div>
  );
}
