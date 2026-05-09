import type { CSSProperties, ReactNode } from 'react';
import type { Rank } from '../../domain/types';
import { CornerBrackets } from '../CornerBrackets/CornerBrackets';
import { RankBadgeImg } from '../RankBadgeImg/RankBadgeImg';
import { ScanLines } from '../ScanLines/ScanLines';
import styles from './RankUpCinematic.module.css';

export interface RankUpCinematicProps {
  rankKey: Rank;
  fromRank?: Rank | null;
  title: string;
  subtitle?: string;
  accentColor: string;
  bgColor?: string;
  children: ReactNode;
}

const PARTICLES = [
  { x: -28, y: -32, delay: '0s', dur: '2.2s', animClass: styles.particleDrift, size: 3, op: 0.7 },
  { x: 22, y: -40, delay: '0.3s', dur: '2.8s', animClass: styles.particleDrift2, size: 2, op: 0.5 },
  { x: -44, y: -8, delay: '0.6s', dur: '2.4s', animClass: styles.particleDrift3, size: 2, op: 0.6 },
  { x: 40, y: 10, delay: '0.1s', dur: '3.0s', animClass: styles.particleDrift, size: 3, op: 0.4 },
  { x: -18, y: 28, delay: '0.8s', dur: '2.6s', animClass: styles.particleDrift2, size: 2, op: 0.5 },
  { x: 32, y: -24, delay: '0.5s', dur: '2.0s', animClass: styles.particleDrift3, size: 2, op: 0.6 },
  { x: -8, y: -48, delay: '0.2s', dur: '2.5s', animClass: styles.particleDrift, size: 3, op: 0.8 },
  { x: 50, y: -18, delay: '0.9s', dur: '3.2s', animClass: styles.particleDrift2, size: 2, op: 0.4 },
];

export function RankUpCinematic({
  rankKey,
  fromRank = null,
  title,
  subtitle,
  accentColor,
  bgColor = 'var(--color-bg0)',
  children,
}: RankUpCinematicProps) {
  const containerStyle = {
    background: bgColor,
    '--accent-color': accentColor,
  } as CSSProperties;

  return (
    <div className={styles.screen} style={containerStyle}>
      <ScanLines />
      <CornerBrackets color={accentColor} />

      <div className={styles.bgGlow} />
      <div className={`${styles.smokeRing} ${styles.smokeRingOne}`} />
      <div className={`${styles.smokeRing} ${styles.smokeRingTwo}`} />
      <div className={`${styles.smokeRing} ${styles.smokeRingThree}`} />
      <div className={styles.glowBlob} />

      {PARTICLES.map((particle, index) => (
        <span
          key={`${particle.x}-${particle.y}-${index}`}
          className={`${styles.particle} ${particle.animClass}`}
          style={{
            width: particle.size,
            height: particle.size,
            marginTop: -120 + particle.y,
            marginLeft: particle.x,
            opacity: particle.op,
            boxShadow: `0 0 ${particle.size * 3}px var(--accent-color)`,
            animationDelay: particle.delay,
            animationDuration: particle.dur,
          }}
        />
      ))}

      <div className={styles.content}>
        <div className={styles.systemLabel}>// Rank promotion confirmed</div>

        <div className={styles.badgeWrap}>
          <div className={styles.badgeGlow} />
          <div className={styles.lightSweep} />
          <RankBadgeImg rankKey={rankKey} size={110} spinRing glowIntensity={0.22} />
        </div>

        {fromRank && (
          <div className={styles.transitionRow}>
            <span className={styles.fromRank}>{fromRank}</span>
            <span className={styles.arrow}>→</span>
            <span className={styles.toRank}>{rankKey}</span>
          </div>
        )}

        <div className={styles.title}>{title}</div>
        {subtitle && <div className={styles.subtitle}>{subtitle}</div>}

        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
}
