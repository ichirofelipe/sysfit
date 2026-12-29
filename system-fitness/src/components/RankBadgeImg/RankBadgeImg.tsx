import { type CSSProperties } from 'react';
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

export function RankBadgeImg({
  rankKey,
  size = 64,
  spinRing = false,
  glowIntensity = 0.1,
  style,
}: RankBadgeImgProps) {
  const glow = alphaColor(getRankTheme(rankKey).c, glowIntensity);
  return (
    <span className={styles.wrap} style={{ width:size, height:size, background:'radial-gradient('+glow+',transparent 72%)', ...style }}>
      <RankSigil rank={rankKey} size={size} animated={spinRing}/>
    </span>
  );
}
