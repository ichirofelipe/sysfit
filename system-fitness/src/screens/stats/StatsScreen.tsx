import { useNavigate } from 'react-router-dom';
import { OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './StatsScreen.module.css';

function radarPoints(values: number[]): string {
  const cx = 80;
  const cy = 80;
  const r = 60;
  const angles = [-90, 0, 90, 180];
  return values.map((v, i) => {
    const pct = v / 100;
    const rad = (angles[i] * Math.PI) / 180;
    return `${cx + r * pct * Math.cos(rad)},${cy + r * pct * Math.sin(rad)}`;
  }).join(' ');
}

export function StatsScreen() {
  const navigate = useNavigate();
  const prog = readProgression();
  const theme = getRankTheme(prog.rank);
  const color = theme.c;

  const analystUnlocked = computeIdentitySkillProgress({
    totalSessions: prog.totalSessionsCompleted,
    sessionsByType: prog.sessionsByType,
    highSqsSessionCount: prog.highSqsSessionCount,
    hasInteractedWithClan: prog.hasInteractedWithClan,
    streakDays: prog.streakDays,
    rank: prog.rank as Rank,
    justRightStreak: prog.justRightStreak ?? 0,
    nightSessionCount: prog.nightSessionCount ?? 0,
  }).some((skill) => skill.skillId === 'analyst' && skill.isUnlocked);

  const STATS = [
    { key: 'strength', label: 'Strength', value: prog.stats.strength, max: 100, color: '#00b8ff' },
    { key: 'stamina', label: 'Stamina', value: prog.stats.stamina, max: 100, color: '#00ff88' },
    { key: 'speed', label: 'Speed', value: prog.stats.speed, max: 100, color: '#ffc040' },
    { key: 'discipline', label: 'Discipline', value: prog.stats.discipline, max: 100, color: '#ff7a20' },
  ] as const;

  const vals = STATS.map(s => s.value);
  const strongest = STATS.reduce((a, b) => a.value > b.value ? a : b);
  const weakest = STATS.reduce((a, b) => a.value < b.value ? a : b);

  return (
    <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>{'<-'} Back</button>
        <h1 className={styles.title}>Stats</h1>
        <span className={styles.sysTag} style={{ color }}>// STATS</span>
      </div>

      <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span style={{ opacity: 0.5 }}>■</span> Radar profile
      </div>
      <OrnateCard accent={color}>
        <div className={styles.radarWrap}>
          <svg viewBox="0 0 160 160" className={styles.radar}>
            {[0.25, 0.5, 0.75, 1].map(r => (
              <polygon
                key={r}
                points={radarPoints([100 * r, 100 * r, 100 * r, 100 * r])}
                fill="none"
                stroke="var(--color-b1)"
                strokeWidth="0.5"
              />
            ))}
            {[-90, 0, 90, 180].map((a, i) => {
              const rad = a * Math.PI / 180;
              return (
                <line
                  key={i}
                  x1={80}
                  y1={80}
                  x2={80 + 60 * Math.cos(rad)}
                  y2={80 + 60 * Math.sin(rad)}
                  stroke="var(--color-b1)"
                  strokeWidth="0.5"
                />
              );
            })}
            <polygon
              points={radarPoints(vals)}
              fill="rgba(0, 184, 255,0.15)"
              stroke={color}
              strokeWidth="1"
            />
            {STATS.map((s, i) => {
              const angles = [-90, 0, 90, 180];
              const rad = angles[i] * Math.PI / 180;
              const lx = 80 + 72 * Math.cos(rad);
              const ly = 80 + 72 * Math.sin(rad);
              return (
                <text key={s.key} x={lx} y={ly} fontSize="7" fill={s.color} textAnchor="middle" dominantBaseline="middle">
                  {s.label.slice(0, 3).toUpperCase()}
                </text>
              );
            })}
          </svg>
        </div>
      </OrnateCard>

      <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 12 }}>
        <span style={{ opacity: 0.5 }}>■</span> Stat breakdown
      </div>
      <div className={styles.statList}>
        {STATS.map(s => (
          <OrnateCard key={s.key} accent={s.color}>
            <div className={styles.statCard} style={{ borderLeftColor: 'transparent', background: 'transparent', border: 'none', padding: 0 }}>
              <div className={styles.statCardTop}>
                <span className={styles.statLabel}>{s.label}</span>
                <span className={styles.statValue} style={{ color: s.color }}>{s.value}</span>
              </div>
              <div className={styles.statTrack}>
                <div className={styles.statFill} style={{ width: `${s.value}%`, background: s.color }} />
              </div>
            </div>
          </OrnateCard>
        ))}
      </div>

      <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 4 }}>
        <span style={{ opacity: 0.5 }}>■</span> Summary
      </div>
      <div className={styles.summaryRow}>
        <OrnateCard accent={strongest.color}>
          <div className={styles.summaryBox} style={{ background: 'transparent', border: 'none', padding: 0 }}>
            <p className={styles.summaryLabel}>Strongest</p>
            <p className={styles.summaryVal} style={{ color: strongest.color }}>{strongest.label}</p>
          </div>
        </OrnateCard>
        <OrnateCard accent={weakest.color}>
          <div className={styles.summaryBox} style={{ background: 'transparent', border: 'none', padding: 0 }}>
            <p className={styles.summaryLabel}>Needs work</p>
            <p className={styles.summaryVal} style={{ color: weakest.color }}>{weakest.label}</p>
          </div>
        </OrnateCard>
      </div>

      <button
        className={styles.back}
        style={{
          alignSelf: 'stretch',
          marginTop: 16,
          padding: '12px 14px',
          border: analystUnlocked ? '1px solid #00b8ff' : '1px solid #0d2a46',
          borderRadius: 12,
          background: analystUnlocked ? 'rgba(0, 184, 255,0.12)' : '#111025',
          color: analystUnlocked ? '#7ec8e8' : '#6d6897',
        }}
        onClick={() => navigate('/stats/analytics')}
      >
        {analystUnlocked ? 'Advanced analytics ->' : 'Advanced analytics locked - Analyst required'}
      </button>
    </div>
  );
}
