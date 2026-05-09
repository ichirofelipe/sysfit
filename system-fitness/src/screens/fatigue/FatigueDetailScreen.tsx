import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, ScanLines, CornerBrackets, OrnateCard } from '../../components';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import type { FatigueDetail } from '../../domain/types';
import styles from './FatigueDetailScreen.module.css';

const STATE_COLORS: Record<string, string> = {
  fresh: '#00ff88', active: '#ffc040', strained: '#ff7a20', overloaded: '#ff3a5c',
};

const STATE_ORDER = ['fresh', 'active', 'strained', 'overloaded'];

const STATUS_COLORS: Record<string, string> = {
  green: '#00ff88', yellow: '#ffc040', orange: '#ff7a20', red: '#ff3a5c',
};

export function FatigueDetailScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [detail, setDetail] = useState<FatigueDetail | null>(null);

  useEffect(() => {
    services.fatigue.getFatigueDetail(userId).then(setDetail);
  }, [userId]);

  if (!detail) return null;

  const color = STATE_COLORS[detail.state] ?? '#00ff88';
  const filledSegs = STATE_ORDER.indexOf(detail.state) + 1;
  const bgColor = detail.state === 'fresh' ? '#05120a' : detail.state === 'active' ? '#120e00' : '#120600';

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.content}>
          <p className={styles.sysTag}>// Fatigue system</p>
          <h1 className={styles.title}>Fatigue status</h1>

          <OrnateCard accent={color}>
            <div className={styles.fatigueHero}
              style={{ background: bgColor, border: 'none', marginBottom: 0, padding: 0 }}>
              <div className={styles.heroHeader}>
                <div>
                  <p className={styles.stateLabel} style={{ color }}>{detail.state === 'fresh' ? 'Current state' : 'Warning'}</p>
                  <p className={styles.stateValue} style={{ color: `${color}cc` }}>
                    {detail.state.charAt(0).toUpperCase() + detail.state.slice(1)}
                  </p>
                </div>
                <div className={styles.pulseDot} style={{ background: color }} />
              </div>

              <div className={styles.segBar}>
                {STATE_ORDER.map((_, i) => (
                  <div key={i} className={styles.seg}
                    style={{ background: i < filledSegs ? color : `${bgColor}` }} />
                ))}
              </div>
              <div className={styles.segLabels} style={{ color: bgColor }}>
                <span>Fresh</span><span>Active</span><span>Strained</span><span>Overloaded</span>
              </div>
            </div>
          </OrnateCard>

          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> What&apos;s driving fatigue
          </div>
          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', padding: 0, marginBottom: 0 }}>
              {detail.drivers.map((d, i) => (
                <div key={i} className={styles.row}>
                  <span className={styles.rowLabel}>{d.label}</span>
                  <span className={styles.rowValue} style={{ color: STATUS_COLORS[d.statusColor] }}>{d.status}</span>
                </div>
              ))}
            </div>
          </OrnateCard>

          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> Current effects
          </div>
          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', padding: 0, marginBottom: 0 }}>
              <div className={styles.effectsList}>
                {detail.effects.map((e, i) => (
                  <div key={i} className={styles.effectItem}>
                    <div className={styles.effectDot} style={{ background: color }} />
                    <span className={styles.effectText} style={{ color: `${color}cc` }}>{e}</span>
                  </div>
                ))}
              </div>
            </div>
          </OrnateCard>

          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> 7-day fatigue history
          </div>
          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', padding: 0, marginBottom: 0 }}>
              <div className={styles.historyChart}>
                {detail.weeklyHistory.map((h, i) => (
                  <div key={i} className={styles.historyBar}>
                    <div className={styles.historyBarFill}
                      style={{ height: `${h.level}px`, background: h.color, opacity: 0.5 + (h.level / 100) }} />
                  </div>
                ))}
              </div>
              <div className={styles.historyLabels}>
                {detail.weeklyHistory.map((h, i) => <span key={i}>{h.day}</span>)}
              </div>
            </div>
          </OrnateCard>

          <div className={styles.actionRow}>
            <button className={styles.secondaryBtn} onClick={() => navigate('/fatigue/sleep')}>
              Log sleep
            </button>
            <button className={styles.secondaryBtn} onClick={() => navigate('/fatigue/rest')}>
              Log rest day
            </button>
          </div>

          <button className={styles.cta} onClick={() => navigate('/missions')}>
            Start session now
            <div className={styles.shimmer} />
          </button>
        </div>
      </div>
    </AppShell>
  );
}
