import { useState } from 'react';
import type { Rank } from '../../domain/types';
import styles from './RankSigil.module.css';

interface RankSigilProps {
  rank: Rank;
  size?: number;
  animated?: boolean;
}

const SIGIL_COLORS: Record<Rank, { primary: string; inner: string; body: string }> = {
  E:       { primary: '#6a7aaa', inner: '#10182a', body: '#040608' },
  D:       { primary: '#3a9aff', inner: '#081838', body: '#04091c' },
  C:       { primary: '#00ff88', inner: '#062018', body: '#030e08' },
  B:       { primary: '#00e8d0', inner: '#061c18', body: '#030e0c' },
  A:       { primary: '#ffc040', inner: '#241c04', body: '#0c0a02' },
  S:       { primary: '#ff3a5c', inner: '#280608', body: '#0e0204' },
  SS:      { primary: '#c8d0ff', inner: '#14162a', body: '#06060e' },
  SSS:     { primary: '#c8d0ff', inner: '#14162a', body: '#06060e' },
  Monarch: { primary: '#b060ff', inner: '#160830', body: '#060210' },
};

const IMAGE_SIGILS: Partial<Record<Rank, string>> = {
  E:       '/ranks/rank-e.png',
  D:       '/ranks/rank-d.png',
  C:       '/ranks/rank-c.png',
  B:       '/ranks/rank-b.png',
  A:       '/ranks/rank-a.png',
  S:       '/ranks/rank-s.png',
  SS:      '/ranks/rank-ss.png',
  SSS:     '/ranks/rank-sss.png',
  Monarch: '/ranks/rank-monarch.png',
};

/** Compute flat-top hexagon point string at radius r centered on (cx, cy). */
function hexPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
}

export function RankSigil({ rank, size = 58, animated = true }: RankSigilProps) {
  const [imgError, setImgError] = useState(false);
  const imageSigil = IMAGE_SIGILS[rank];
  const colors = SIGIL_COLORS[rank] ?? SIGIL_COLORS.E;

  if (imageSigil && !imgError) {
    const glowPx = Math.round(size * 0.18);
    return (
      <div
        className={styles.sigil}
        style={{ width: size, height: size }}
        aria-label={`Rank ${rank} sigil`}
      >
        {/* Ambient glow — separate from the masked img so it bleeds outside cleanly */}
        <div
          className={styles.sigilGlow}
          style={{
            boxShadow: `0 0 ${glowPx}px ${colors.primary}55, 0 0 ${glowPx * 2}px ${colors.primary}22`,
            backgroundColor: colors.body,
          }}
        />
        <img
          src={imageSigil}
          alt={`Rank ${rank} sigil`}
          className={styles.sigilImage}
          draggable={false}
          onError={() => setImgError(true)}
        />
      </div>
    );
  }
  const cx = size / 2;
  const cy = size / 2;

  // Ranks B, A, S get a second counter-rotating ring for a more dramatic look
  const hasDualRing = rank === 'B' || rank === 'A' || rank === 'S' || rank === 'SS' || rank === 'SSS' || rank === 'Monarch';
  // Monarch gets 5 concentric spinning rings
  const isMonarch = rank === 'Monarch';
  // SS gets glitch class
  const isGlitch = rank === 'SS';
  // SSS shows ??? instead of rank letter
  const displayLetter = rank === 'SSS' ? '???' : rank;

  const outerR  = size * 0.47;
  const ring2R  = size * 0.41;
  const bodyR   = size * 0.35;
  const innerR  = size * 0.27;
  const fontSize = size * 0.28;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      className={styles.sigil}
      data-glitch={isGlitch || undefined}
      aria-label={`Rank ${rank} sigil`}
    >
      {/* Layer 1 — Outer dashed ring (slow rotation) */}
      <polygon
        points={hexPoints(cx, cy, outerR)}
        stroke={colors.primary}
        strokeWidth="0.8"
        strokeDasharray="4 3"
        strokeOpacity="0.5"
        className={animated ? styles.rotateSlow : undefined}
      />

      {/* Layer 2 — Second ring (only B / A / S+, counter-rotates) */}
      {hasDualRing && (
        <polygon
          points={hexPoints(cx, cy, ring2R)}
          stroke={colors.primary}
          strokeWidth="0.6"
          strokeDasharray="3 4"
          strokeOpacity="0.35"
          className={animated ? styles.rotateReverse : undefined}
        />
      )}

      {/* Monarch extra spinning rings */}
      {isMonarch && [0.44, 0.38, 0.32].map((scale, i) => (
        <polygon
          key={i}
          points={hexPoints(cx, cy, size * scale)}
          stroke={colors.primary}
          strokeWidth="0.4"
          strokeDasharray="2 3"
          strokeOpacity={0.2 + i * 0.1}
          className={animated ? (i % 2 === 0 ? styles.rotateSlow : styles.rotateReverse) : undefined}
        />
      ))}

      {/* Layer 3 — Solid body hex */}
      <polygon
        points={hexPoints(cx, cy, bodyR)}
        fill={colors.body}
        stroke={colors.primary}
        strokeWidth="1.5"
      />

      {/* Layer 4 — Inner detail hex */}
      <polygon
        points={hexPoints(cx, cy, innerR)}
        fill="none"
        stroke={colors.inner}
        strokeWidth="0.5"
      />

      {/* Layer 5 — Rank letter */}
      <text
        x={cx}
        y={cy}
        fontSize={fontSize}
        fill={colors.primary}
        className={styles.rankLetter}
      >
        {displayLetter}
      </text>
    </svg>
  );
}
