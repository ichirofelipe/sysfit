import type { ReactNode, CSSProperties } from 'react';
import styles from './OrnateCard.module.css';

interface OrnateCardProps {
  children: ReactNode;
  accent?: string;
  style?: CSSProperties;
  className?: string;
  innerStyle?: CSSProperties;
}

export function OrnateCard({
  children,
  accent = '#00b8ff',
  style,
  className,
  innerStyle,
}: OrnateCardProps) {
  return (
    <div className={`${styles.card} ${className ?? ''}`} style={style}>
      <div className={styles.glowBorder} style={{ borderColor: `${accent}35` }} />
      <div
        className={styles.topLine}
        style={{ background: `linear-gradient(90deg, transparent, ${accent}80, transparent)` }}
      />
      <div
        className={styles.bottomLine}
        style={{ background: `linear-gradient(90deg, transparent, ${accent}40, transparent)` }}
      />
      <svg className={styles.diamondTL} viewBox="0 0 22 22">
        <polygon
          points="11,0 22,11 11,22 0,11"
          fill="var(--color-bg0)"
          stroke={accent}
          strokeWidth="1"
          opacity="0.9"
        />
        <polygon points="11,4 18,11 11,18 4,11" fill={accent} opacity="0.3" />
      </svg>
      <svg className={styles.diamondTR} viewBox="0 0 22 22">
        <polygon
          points="11,0 22,11 11,22 0,11"
          fill="var(--color-bg0)"
          stroke={accent}
          strokeWidth="1"
          opacity="0.9"
        />
        <polygon points="11,4 18,11 11,18 4,11" fill={accent} opacity="0.3" />
      </svg>
      <svg className={styles.diamondBL} viewBox="0 0 22 22">
        <polygon
          points="11,0 22,11 11,22 0,11"
          fill="var(--color-bg0)"
          stroke={accent}
          strokeWidth="1"
          opacity="0.9"
        />
        <polygon points="11,4 18,11 11,18 4,11" fill={accent} opacity="0.3" />
      </svg>
      <svg className={styles.diamondBR} viewBox="0 0 22 22">
        <polygon
          points="11,0 22,11 11,22 0,11"
          fill="var(--color-bg0)"
          stroke={accent}
          strokeWidth="1"
          opacity="0.9"
        />
        <polygon points="11,4 18,11 11,18 4,11" fill={accent} opacity="0.3" />
      </svg>
      <div className={styles.content} style={innerStyle}>{children}</div>
    </div>
  );
}
