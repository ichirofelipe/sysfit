import { useNavigate } from 'react-router-dom';
import { CornerBrackets, OrnateCard, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import styles from './LevelXPScreen.module.css';

const LEVEL = 38;
const XP_NOW = 6184;
const XP_NEXT = 8000;
const RANK = 'E';
const TITLE = 'Determined Hunter';
const xpPct = (XP_NOW / XP_NEXT) * 100;

const MILESTONES = [
  { level: 35, desc: 'Unlock Speed Path skills', unlocked: true },
  { level: 40, desc: 'Rank D examination available', unlocked: false },
  { level: 45, desc: 'Discipline path: System Devotion', unlocked: false },
  { level: 50, desc: 'Prestige mode available', unlocked: false },
];

const XP_BREAKDOWN = [
  { label: 'Mission completions', value: 420 },
  { label: 'Daily bonuses', value: 126 },
  { label: 'Streak multiplier', value: 84 },
  { label: 'Exam attempt', value: 0 },
];

export function LevelXPScreen() {
  const navigate = useNavigate();
  const color = getRankTheme(RANK).c;

  return (
    <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
      <ScanLines />
      <CornerBrackets color={color} />
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>← Back</button>
        <h1 className={styles.heading}>Level &amp; XP</h1>
      </div>

      {/* Level card */}
      <OrnateCard accent={color}>
        <div className={styles.levelCard} style={{ background: 'transparent', border: 'none', marginBottom: 0, padding: 0 }}>
        <p className={styles.rankLabel}>Rank {RANK} Hunter</p>
        <div className={styles.levelRow}>
          <span className={styles.levelNum}>{LEVEL}</span>
          <span className={styles.levelTitle}>{TITLE}</span>
        </div>
        <div className={styles.xpTrack}>
          <div className={styles.xpFill} style={{ width: `${xpPct}%` }}>
            <div className={styles.xpShimmer} />
          </div>
        </div>
        <div className={styles.xpRange}>
          <span className={styles.xpLabel}>Level {LEVEL}</span>
          <span className={styles.xpNums}>{XP_NOW.toLocaleString()} / {XP_NEXT.toLocaleString()} XP</span>
        </div>
        </div>
      </OrnateCard>

      {/* Milestone unlocks */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> Milestones
        </div>
        {MILESTONES.map((m, i) => (
          <div key={i} className={styles.milestoneRow}>
            <div className={`${styles.milestoneCircle} ${m.unlocked ? styles.milestoneUnlocked : ''}`}>
              {m.level}
            </div>
            <span className={styles.milestoneDesc}
              style={{ color: m.unlocked ? '#7ec8e8' : '#0d2a46' }}>
              {m.desc}
            </span>
            {m.unlocked ? (
              <span className={styles.milestoneDone}>✓</span>
            ) : (
              <span className={styles.milestoneLock}>🔒</span>
            )}
          </div>
        ))}
      </div>

      {/* XP this week breakdown */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> XP this week
        </div>
        <OrnateCard accent={color}>
          <div className={styles.card} style={{ background: 'transparent', border: 'none', padding: 0 }}>
          {XP_BREAKDOWN.map((b, i) => (
            <div key={i} className={styles.xpBreakRow}>
              <span className={styles.xpBreakLabel}>{b.label}</span>
              <span className={styles.xpBreakVal}
                style={{ color: b.value > 0 ? '#7ec8e8' : '#0d2a46' }}>
                {b.value > 0 ? `+${b.value}` : '—'}
              </span>
            </div>
          ))}
          <div className={styles.xpBreakTotal}>
            <span className={styles.xpBreakLabel} style={{ color: '#7ec8e8' }}>Total</span>
            <span className={styles.xpBreakVal} style={{ color: '#7ec8e8' }}>
              +{XP_BREAKDOWN.reduce((s, b) => s + b.value, 0)}
            </span>
          </div>
          </div>
        </OrnateCard>
      </div>
    </div>
  );
}
