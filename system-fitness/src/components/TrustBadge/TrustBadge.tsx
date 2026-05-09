import { useId } from 'react';
import type { TrustBadgeTier } from '../../domain/types';
import styles from './TrustBadge.module.css';

interface TrustBadgeProps {
  tier: TrustBadgeTier;
  size?: 'full' | 'medium' | 'mini';
}

// ── Size helpers ──────────────────────────────────────────────────────────────

interface SizeDef {
  w: number;
  h: number;
  vw: number;
  vh: number;
}

const SIZES: Record<string, SizeDef> = {
  full:   { w: 160, h: 180, vw: 160, vh: 180 },
  medium: { w:  64, h:  72, vw:  64, vh:  72 },
  mini:   { w:  28, h:  32, vw:  28, vh:  32 },
};

/** Flat-top hexagon points centered on (cx, cy) at radius r. */
function hexPts(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

// ── Per-tier SVG sub-components ───────────────────────────────────────────────

function NoneBadge({ size, uid }: { size: SizeDef; uid: string }) {
  const cx = size.vw / 2;
  const cy = size.vh / 2;
  const r  = Math.min(cx, cy) * 0.82;
  const ri = r * 0.75;
  const xs = size.vw * 0.22;

  return (
    <>
      <defs>
        <pattern
          id={`none-hatch-${uid}`}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="#1a1a2e" strokeWidth="0.8" />
        </pattern>
      </defs>
      {/* Outer dashed ring */}
      <polygon points={hexPts(cx, cy, r)} stroke="#1a1a2e" strokeWidth="1" strokeDasharray="5 4" fill="none" opacity="0.6" />
      {/* Main body */}
      <polygon points={hexPts(cx, cy, ri)} fill="#09090f" stroke="#1a1a2e" strokeWidth="1" />
      <polygon points={hexPts(cx, cy, ri)} fill={`url(#none-hatch-${uid})`} opacity="0.4" />
      {/* X mark */}
      <line x1={cx - xs} y1={cy - xs} x2={cx + xs} y2={cy + xs} stroke="#1a1a2e" strokeWidth="1.5" strokeLinecap="round" />
      <line x1={cx + xs} y1={cy - xs} x2={cx - xs} y2={cy + xs} stroke="#1a1a2e" strokeWidth="1.5" strokeLinecap="round" />
      {/* Label (full size only) */}
      {size.w >= 100 && (
        <text x={cx} y={size.vh - 14} textAnchor="middle" fontSize="10" fill="#1a1a2e" fontFamily="monospace" letterSpacing="0.15em">
          NONE
        </text>
      )}
    </>
  );
}

function BronzeBadge({ size, uid }: { size: SizeDef; uid: string }) {
  const cx = size.vw / 2;
  const cy = size.vh / 2;
  const r  = Math.min(cx, cy) * 0.85;
  const rb = r * 0.82;
  const ri = r * 0.65;

  // Eye emblem radii
  const eye1 = rb * 0.38;
  const eye2 = rb * 0.25;
  const eye3 = rb * 0.12;

  return (
    <>
      <defs>
        <linearGradient id={`bronze-grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%"   stopColor="#7A4A1A" />
          <stop offset="100%" stopColor="#C8762A" />
        </linearGradient>
        <pattern
          id={`bronze-hatch-${uid}`}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(30)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="#C8762A" strokeWidth="0.6" />
        </pattern>
      </defs>

      {/* Outer dashed ring */}
      <polygon points={hexPts(cx, cy, r)} stroke="#C8762A" strokeWidth="0.8" strokeDasharray="4 3" fill="none" opacity="0.5" />

      {/* Main body */}
      <polygon points={hexPts(cx, cy, rb)} fill="#0c0806" stroke="#C8762A" strokeWidth="1.5" />
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#bronze-hatch-${uid})`} opacity="0.2" />

      {/* Inner detail ring */}
      <polygon points={hexPts(cx, cy, ri)} fill="none" stroke="#C8762A" strokeWidth="0.6" opacity="0.3" />

      {/* Concentric eye emblem */}
      <circle cx={cx} cy={cy} r={eye1} fill="none" stroke="#C8762A" strokeWidth="0.8" />
      <circle cx={cx} cy={cy} r={eye2} fill="none" stroke="#ffc040" strokeWidth="0.6" />
      <circle cx={cx} cy={cy} r={eye3} fill="#ffc040" opacity="0.9" />

      {/* 4 radial tick lines at cardinal points */}
      {[0, 90, 180, 270].map(deg => {
        const a = (Math.PI / 180) * (deg - 90);
        const x1 = cx + eye1 * Math.cos(a);
        const y1 = cy + eye1 * Math.sin(a);
        const x2 = cx + rb * 0.72 * Math.cos(a);
        const y2 = cy + rb * 0.72 * Math.sin(a);
        return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#C8762A" strokeWidth="0.7" opacity="0.6" />;
      })}

      {/* Gradient fill tint overlay */}
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#bronze-grad-${uid})`} opacity="0.07" />

      {/* Label (full size only) */}
      {size.w >= 100 && (
        <text x={cx} y={size.vh - 12} textAnchor="middle" fontSize="10" fill="#C8762A" fontFamily="monospace" letterSpacing="0.15em">
          BRONZE
        </text>
      )}
    </>
  );
}

function SilverBadge({ size, uid }: { size: SizeDef; uid: string }) {
  const cx = size.vw / 2;
  const cy = size.vh / 2;
  const r  = Math.min(cx, cy) * 0.85;
  const rb = r * 0.82;
  const ri = r * 0.65;
  const ri2 = r * 0.55;

  // Checkmark dimensions
  const ck = rb * 0.28;

  return (
    <>
      <defs>
        <linearGradient id={`silver-grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%"   stopColor="#6a6a8a" />
          <stop offset="100%" stopColor="#A0A0C0" />
        </linearGradient>
        <pattern
          id={`silver-hatch-${uid}`}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="#A0A0C0" strokeWidth="0.6" />
        </pattern>
      </defs>

      {/* Outer dashed ring */}
      <polygon points={hexPts(cx, cy, r)} stroke="#A0A0C0" strokeWidth="0.8" strokeDasharray="4 3" fill="none" opacity="0.5" />

      {/* 4 diamond rune nodes at midpoints of outer ring */}
      {[30, 90, 150, 210, 270, 330].filter((_, i) => i % 2 === 0).map(deg => {
        const a = (Math.PI / 180) * deg;
        const nx = cx + r * 0.95 * Math.cos(a);
        const ny = cy + r * 0.95 * Math.sin(a);
        const ds = r * 0.045;
        return (
          <polygon key={deg}
            points={`${nx},${ny - ds} ${nx + ds},${ny} ${nx},${ny + ds} ${nx - ds},${ny}`}
            fill="#A0A0C0" opacity="0.7"
          />
        );
      })}

      {/* Main body */}
      <polygon points={hexPts(cx, cy, rb)} fill="#0E0E18" stroke="#A0A0C0" strokeWidth="1.5" />
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#silver-hatch-${uid})`} opacity="0.15" />

      {/* Double inner rings */}
      <polygon points={hexPts(cx, cy, ri)}  fill="none" stroke="#A0A0C0" strokeWidth="0.6" opacity="0.3" />
      <polygon points={hexPts(cx, cy, ri2)} fill="none" stroke="#D0D0E8" strokeWidth="0.5" opacity="0.2" />

      {/* Checkmark emblem */}
      <path
        d={`M${cx - ck} ${cy} L${cx - ck * 0.3} ${cy + ck * 0.8} L${cx + ck} ${cy - ck * 0.8}`}
        stroke="#A0A0C0"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Gradient tint */}
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#silver-grad-${uid})`} opacity="0.06" />

      {/* Label (full size only) */}
      {size.w >= 100 && (
        <text x={cx} y={size.vh - 12} textAnchor="middle" fontSize="10" fill="#A0A0C0" fontFamily="monospace" letterSpacing="0.15em">
          SILVER
        </text>
      )}
    </>
  );
}

function GoldBadge({ size, uid }: { size: SizeDef; uid: string }) {
  const cx = size.vw / 2;
  const cy = size.vh / 2;
  const r  = Math.min(cx, cy) * 0.85;
  const rb = r * 0.82;
  const ri  = r * 0.68;
  const ri2 = r * 0.58;
  const ri3 = r * 0.48;

  const ck = rb * 0.30;

  return (
    <>
      <defs>
        <linearGradient id={`gold-grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%"   stopColor="#9a7a00" />
          <stop offset="100%" stopColor="#DAA520" />
        </linearGradient>
        <pattern
          id={`gold-hatch-${uid}`}
          patternUnits="userSpaceOnUse"
          width="6"
          height="6"
          patternTransform="rotate(60)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="#DAA520" strokeWidth="0.7" />
        </pattern>
      </defs>

      {/* Outer dashed ring */}
      <polygon points={hexPts(cx, cy, r)} stroke="#DAA520" strokeWidth="1" strokeDasharray="4 2" fill="none" opacity="0.6" />

      {/* 8 diamond nodes — all 6 corners + 2 cardinal midpoints */}
      {Array.from({ length: 8 }, (_, i) => {
        const deg = i * 45;
        const a = (Math.PI / 180) * deg;
        const nx = cx + r * 0.97 * Math.cos(a);
        const ny = cy + r * 0.97 * Math.sin(a);
        const ds = r * 0.05;
        return (
          <polygon key={deg}
            points={`${nx},${ny - ds} ${nx + ds},${ny} ${nx},${ny + ds} ${nx - ds},${ny}`}
            fill="#DAA520" opacity="0.8"
          />
        );
      })}

      {/* Main body */}
      <polygon points={hexPts(cx, cy, rb)} fill="#100d00" stroke="#DAA520" strokeWidth="2" />
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#gold-hatch-${uid})`} opacity="0.2" />

      {/* Triple inner rings */}
      <polygon points={hexPts(cx, cy, ri)}  fill="none" stroke="#DAA520" strokeWidth="0.8" opacity="0.4" />
      <polygon points={hexPts(cx, cy, ri2)} fill="none" stroke="#ffc040" strokeWidth="0.6" opacity="0.3" />
      <polygon points={hexPts(cx, cy, ri3)} fill="none" stroke="#DAA520" strokeWidth="0.4" opacity="0.2" />

      {/* Double-stroke checkmark emblem */}
      <path
        d={`M${cx - ck} ${cy} L${cx - ck * 0.3} ${cy + ck * 0.8} L${cx + ck} ${cy - ck * 0.8}`}
        stroke="#9a7a00"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity="0.4"
      />
      <path
        d={`M${cx - ck} ${cy} L${cx - ck * 0.3} ${cy + ck * 0.8} L${cx + ck} ${cy - ck * 0.8}`}
        stroke="#DAA520"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Gradient tint */}
      <polygon points={hexPts(cx, cy, rb)} fill={`url(#gold-grad-${uid})`} opacity="0.08" />

      {/* Label (full size only) */}
      {size.w >= 100 && (
        <text x={cx} y={size.vh - 12} textAnchor="middle" fontSize="10" fill="#DAA520" fontFamily="monospace" letterSpacing="0.15em">
          GOLD
        </text>
      )}
    </>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function TrustBadge({ tier, size = 'medium' }: TrustBadgeProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const s = SIZES[size];

  const tierMap = {
    none:   <NoneBadge   size={s} uid={uid} />,
    bronze: <BronzeBadge size={s} uid={uid} />,
    silver: <SilverBadge size={s} uid={uid} />,
    gold:   <GoldBadge   size={s} uid={uid} />,
  };

  return (
    <div className={`${styles.root} ${styles[size]}`}>
      <svg
        width={s.w}
        height={s.h}
        viewBox={`0 0 ${s.vw} ${s.vh}`}
        fill="none"
        className={styles.svg}
        aria-label={`Trust badge: ${tier}`}
      >
        {tierMap[tier]}
      </svg>
    </div>
  );
}
