import type { CSSProperties } from 'react';
import { OrnateCard } from '../OrnateCard/OrnateCard';
import styles from './HighTierStatsPanel.module.css';

export interface HighTierStatRow {
  label: string;
  value: number | string;
  width?: number;
}

export interface HighTierStatsPanelProps {
  accent?: string;
  title?: string;
  rows: HighTierStatRow[];
  footerLabel?: string | null;
  footerValue?: string | null;
  mode: 'S' | 'SS' | 'Monarch';
  style?: CSSProperties;
}

type ModeConfig = {
  title: string;
  background: string;
  track: string;
  borderClassName: string;
};

const MODE_CONFIG: Record<HighTierStatsPanelProps['mode'], ModeConfig> = {
  S: {
    title: 'S-CLASS STATS',
    background: '#0a0204',
    track: '#1a0408',
    borderClassName: styles.modeS,
  },
  SS: {
    title: 'SS-CLASS STATS',
    background: '#050510',
    track: '#10142a',
    borderClassName: styles.modeSS,
  },
  Monarch: {
    title: 'MONARCH STATS',
    background: '#080102',
    track: '#190427',
    borderClassName: styles.modeMonarch,
  },
};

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

function resolveWidth(row: HighTierStatRow): number {
  if (typeof row.width === 'number') {
    return Math.max(0, Math.min(100, row.width));
  }
  if (typeof row.value === 'number') {
    return Math.max(0, Math.min(100, row.value));
  }
  return 100;
}

export function HighTierStatsPanel({
  accent = 'var(--color-accent)',
  title,
  rows,
  footerLabel = null,
  footerValue = null,
  mode,
  style,
}: HighTierStatsPanelProps) {
  const config = MODE_CONFIG[mode];
  const panelStyle = {
    '--panel-accent': accent,
    '--panel-accent-soft': alphaColor(accent, 0.6),
    '--panel-accent-border': alphaColor(accent, 0.3),
    '--panel-accent-glow': alphaColor(accent, mode === 'Monarch' ? 0.3 : 0.15),
    '--panel-track': config.track,
    '--panel-bg': config.background,
    '--panel-value-glow': mode === 'Monarch' ? `0 0 12px ${alphaColor(accent, 0.3)}` : 'none',
    '--panel-footer-value': mode === 'Monarch' ? 'var(--color-gold)' : alphaColor(accent, 0.5),
  } as CSSProperties;

  return (
    <OrnateCard accent={accent} style={style} innerStyle={{ padding: 0 }}>
      <div className={`${styles.panel} ${config.borderClassName}`} style={panelStyle}>
        <div className={`${styles.header} ${mode === 'SS' ? styles.glitchHeader : ''}`}>
          {title ?? config.title}
        </div>

        <div className={styles.rows}>
          {rows.map((row) => {
            const width = resolveWidth(row);
            const numericValue = typeof row.value === 'number' ? row.value : Number.NaN;
            const isOverCap = mode === 'SS' && Number.isFinite(numericValue) && numericValue > 100;

            return (
              <div key={row.label} className={styles.row}>
                <span className={styles.label}>{row.label}</span>

                <div className={styles.track}>
                  <div
                    className={styles.fill}
                    style={{
                      width: `${width}%`,
                      background: `linear-gradient(90deg, ${accent}, color-mix(in srgb, ${accent} 72%, white))`,
                    }}
                  >
                    <span className={styles.shimmer} />
                  </div>
                </div>

                <div className={styles.valueWrap}>
                  <span className={styles.value}>{row.value}</span>
                  {isOverCap && <span className={styles.overCap}>OVER CAP</span>}
                </div>
              </div>
            );
          })}
        </div>

        {footerLabel && footerValue && (
          <div className={styles.footer}>
            <div className={styles.divider} />
            <div className={styles.footerRow}>
              <span className={styles.footerLabel}>{footerLabel}</span>
              <span className={`${styles.footerValue} ${mode === 'Monarch' ? styles.footerValueMonarch : ''}`}>
                {footerValue}
              </span>
            </div>
          </div>
        )}
      </div>
    </OrnateCard>
  );
}
