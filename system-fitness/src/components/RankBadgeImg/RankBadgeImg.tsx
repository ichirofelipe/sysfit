import { useMemo, useState, type CSSProperties } from 'react';
import type { Rank } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import { RankSigil } from '../RankSigil/RankSigil';
import styles from './RankBadgeImg.module.css';

export interface RankBadgeImgProps {
  rankKey: Rank;
  size?: number;
  spinRing?: boolean;
  glowIntensity?: number;
  style?: CSSProperties;
}

const PNG_RANKS: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];

function alphaColor(color: string, alpha: number): string {
  const opacity = Math.max(0, Math.min(1, alpha));
  if (/^#([0-9a-f]{6}|[0-9a-f]{3})$/i.test(color)) {
    const hex = color.slice(1);
    const normalized = hex.length === 3
      ? hex.split('').map((segment) => `${segment}${segment}`).join('')
      : hex;
    const alphaHex = Math.round(opacity * 255).toString(16).padStart(2, '0');
    return `#${normalized}${alphaHex}`;
  }

  return `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)`;
}

function hexPoints(size: number): string {
  const center = (size + 8) / 2;
  const radius = (size + 8) / 2 - 4;

  return Array.from({ length: 6 }, (_, index) => {
    const angle = ((60 * index) - 30) * (Math.PI / 180);
    const x = center + radius * Math.cos(angle);
    const y = center + radius * Math.sin(angle);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

export function RankBadgeImg({
  rankKey,
  size = 64,
  spinRing = false,
  glowIntensity = 0.1,
  style,
}: RankBadgeImgProps) {
  const [imgError, setImgError] = useState(false);
  const rankColor = getRankTheme(rankKey).c;
  const imageSrc = `/ranks/rank-${rankKey.toLowerCase()}.png`;
  const hasPng = PNG_RANKS.includes(rankKey);
  const ringPoints = useMemo(() => hexPoints(size), [size]);

  if (imgError || !hasPng) {
    return <RankSigil rank={rankKey} size={size} animated={spinRing} />;
  }

  return (
    <div
      className={styles.wrap}
      style={{ width: size, height: size, ...style }}
    >
      <div
        className={styles.glow}
        style={{
          background: `radial-gradient(circle, ${alphaColor(rankColor, glowIntensity)} 0%, transparent 70%)`,
        }}
      />

      <img
        src={imageSrc}
        alt={`Rank ${rankKey} badge`}
        className={styles.image}
        draggable={false}
        onError={() => setImgError(true)}
        style={{
          WebkitMaskImage: 'radial-gradient(ellipse 85% 85% at 50% 50%, black 60%, transparent 100%)',
          maskImage: 'radial-gradient(ellipse 85% 85% at 50% 50%, black 60%, transparent 100%)',
        }}
      />

      {spinRing && (
        <svg
          className={styles.ringWrap}
          viewBox={`0 0 ${size + 8} ${size + 8}`}
          aria-hidden="true"
        >
          <polygon
            className={styles.spinRing}
            points={ringPoints}
            fill="none"
            stroke={rankColor}
            strokeWidth="1"
            strokeDasharray="4 3"
            strokeOpacity="0.5"
          />
        </svg>
      )}
    </div>
  );
}
