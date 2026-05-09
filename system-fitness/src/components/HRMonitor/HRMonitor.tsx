import { useEffect, useId, useMemo, useState } from 'react';
import { HR_ZONES, getHRZone } from '../../lib/hrZones';
import styles from './HRMonitor.module.css';

export type BpmState = 'live' | 'connecting' | 'disconnected' | 'none';

export interface HRMonitorProps {
  bpm?: number;
  compact?: boolean;
  bpmState?: BpmState;
}

const ECG_CYCLE: [number, number][] = [
  [0, 0], [0.08, 0], [0.12, -0.15], [0.16, 0],
  [0.24, 0], [0.28, -0.08], [0.32, 0],
  [0.34, -0.95], [0.36, 0.6], [0.38, 0],
  [0.44, 0], [0.50, 0.25], [0.56, 0], [0.64, 0],
  [1.0, 0],
];

function buildPath(offsetFrac: number, waveW: number, waveH: number): string {
  const pts: string[] = [];
  const cy = waveH / 2;

  for (let cycle = 0; cycle < 2; cycle += 1) {
    ECG_CYCLE.forEach(([x, y]) => {
      const px = ((x + cycle - offsetFrac) % 2) * waveW;
      const py = cy - y * (waveH * 0.44);
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    });
  }

  return `M ${pts.join(' L ')}`;
}

export function HRMonitor({ bpm = 142, compact = false, bpmState = 'live' }: HRMonitorProps) {
  const [displayBpm, setDisplayBpm] = useState(bpm ?? 142);
  const [wave, setWave] = useState(0);
  const zone = getHRZone(displayBpm);
  const c = zone.color;
  const gradientId = useId().replace(/:/g, '');

  useEffect(() => {
    if (bpmState !== 'live') return;
    const interval = Math.round(60000 / displayBpm);
    const timer = setInterval(() => {
      setDisplayBpm((prev) => Math.max(60, Math.min(190, prev + Math.round((Math.random() - 0.48) * 4))));
      setWave((value) => value + 1);
    }, interval);
    return () => clearInterval(timer);
  }, [bpmState]);

  const waveW = compact ? 80 : 120;
  const waveH = compact ? 24 : 32;
  const offset = (wave % 100) / 100;
  const path = useMemo(() => buildPath(offset, waveW, waveH), [offset, waveH, waveW]);

  if (bpmState === 'none') return null;

  if (bpmState === 'connecting' && compact) {
    return (
      <div
        className={styles.compact}
        style={{ borderColor: 'rgba(100,120,160,0.3)', boxShadow: 'none' }}
      >
        <div className={styles.dotsRow}>
          <span className={`${styles.syncDot} ${styles.syncDot1}`} />
          <span className={`${styles.syncDot} ${styles.syncDot2}`} />
          <span className={`${styles.syncDot} ${styles.syncDot3}`} />
        </div>
        <div className={styles.stateLabel}>SYNC...</div>
      </div>
    );
  }

  if (bpmState === 'disconnected' && compact) {
    return (
      <div
        className={`${styles.compact} ${styles.compactDisconnected}`}
        style={{ borderColor: 'rgba(100,120,160,0.2)', boxShadow: 'none' }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
          <path
            d="M7 1v5M7 9v1M4.5 3.5l5 7M9.5 3.5l-5 7"
            stroke="#6a7aaa"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
        <div className={styles.stateLabel}>NO SIGNAL</div>
      </div>
    );
  }

  if (bpmState !== 'live' && !compact) {
    return (
      <div
        className={`${styles.full} ${styles.fullMuted}`}
        style={{ borderColor: 'rgba(100,120,160,0.2)', boxShadow: 'none' }}
      >
        <div className={styles.topLine} style={{ background: 'linear-gradient(90deg,transparent,rgba(100,120,160,0.3),transparent)' }} />
        <div className={styles.header}>
          <div className={styles.headerLabel} style={{ color: 'rgba(100,120,160,0.6)' }}>
            <div className={styles.pulseDotSmall} style={{ background: '#6a7aaa', boxShadow: 'none' }} />
            Heart Rate
          </div>
          <div className={styles.zoneTag} style={{ background: 'rgba(100,120,160,0.1)', borderColor: 'rgba(100,120,160,0.2)', color: '#6a7aaa' }}>
            {bpmState === 'connecting' ? 'Syncing...' : 'Disconnected'}
          </div>
        </div>
        <div className={styles.body}>
          <div className={styles.bpmLarge}>
            <div className={styles.bpmBig} style={{ color: '#6a7aaa40', textShadow: 'none' }}>--</div>
            <div className={styles.bpmUnit} style={{ color: '#6a7aaa40' }}>BPM</div>
          </div>
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className={styles.compact}
        style={{ borderColor: `${c}50`, boxShadow: `0 0 16px ${c}20` }}
      >
        <div className={styles.pulseDot} style={{ background: c, boxShadow: `0 0 8px ${c}` }} />
        <svg width={waveW} height={waveH} style={{ overflow: 'hidden', flexShrink: 0 }}>
          <defs>
            <linearGradient id={`${gradientId}-compact`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor={c} stopOpacity="0" />
              <stop offset="30%" stopColor={c} stopOpacity="0.8" />
              <stop offset="100%" stopColor={c} stopOpacity="1" />
            </linearGradient>
          </defs>
          <path
            d={path}
            fill="none"
            stroke={`url(#${gradientId}-compact)`}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className={styles.bpmNum} style={{ color: c, textShadow: `0 0 10px ${c}80` }}>{displayBpm}</div>
        <div className={styles.zoneLabel} style={{ color: `${c}80` }}>BPM<br />{zone.label.toUpperCase()}</div>
      </div>
    );
  }

  return (
    <div
      className={styles.full}
      style={{ borderColor: `${c}45`, boxShadow: `0 0 24px ${c}18` }}
    >
      <div className={styles.topLine} style={{ background: `linear-gradient(90deg,transparent,${c}90,transparent)` }} />

      <div className={styles.header}>
        <div className={styles.headerLabel} style={{ color: `${c}90` }}>
          <div className={styles.pulseDotSmall} style={{ background: c, boxShadow: `0 0 6px ${c}` }} />
          Heart Rate
        </div>
        <div className={styles.zoneTag} style={{ background: `${c}20`, borderColor: `${c}50`, color: c }}>
          {zone.label} - {zone.desc}
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.bpmLarge}>
          <div className={styles.bpmBig} style={{ color: c, textShadow: `0 0 20px ${c}60` }}>{displayBpm}</div>
          <div className={styles.bpmUnit} style={{ color: `${c}70` }}>BPM</div>
        </div>

        <div className={styles.waveWrap}>
          <svg
            width="100%"
            height={waveH + 4}
            viewBox={`0 0 ${waveW} ${waveH}`}
            preserveAspectRatio="none"
            style={{ display: 'block' }}
          >
            <defs>
              <linearGradient id={`${gradientId}-full`} x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" stopColor={c} stopOpacity="0" />
                <stop offset="25%" stopColor={c} stopOpacity="0.6" />
                <stop offset="100%" stopColor={c} stopOpacity="1" />
              </linearGradient>
            </defs>
            <path
              d={path}
              fill="none"
              stroke={`url(#${gradientId}-full)`}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={path}
              fill="none"
              stroke={c}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.1"
            />
          </svg>
        </div>

        <div className={styles.zoneBars}>
          {[...HR_ZONES].reverse().map((hrZone) => (
            <div key={hrZone.label} className={styles.zoneBarRow}>
              <div
                className={styles.zoneBar}
                style={{
                  height: hrZone.label === zone.label ? 14 : 8,
                  background: hrZone.label === zone.label ? hrZone.color : `${hrZone.color}30`,
                  boxShadow: hrZone.label === zone.label ? `0 0 6px ${hrZone.color}` : 'none',
                  transition: 'height 0.3s',
                }}
              />
              <div
                className={styles.zoneBarLabel}
                style={{ color: hrZone.label === zone.label ? hrZone.color : `${hrZone.color}50` }}
              >
                {hrZone.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
