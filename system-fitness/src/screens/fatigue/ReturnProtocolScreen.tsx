import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets, OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import type { ReturnProtocol } from '../../domain/types';
import styles from './ReturnProtocolScreen.module.css';

export function ReturnProtocolScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [protocol, setProtocol] = useState<ReturnProtocol | null>(null);
  const color = getRankTheme(readProgression().rank).c;

  useEffect(() => {
    services.fatigue.getReturnProtocol(userId).then(setProtocol);
  }, [userId]);

  if (!protocol) return null;

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color }}>// Return protocol</p>

          <div className={styles.hexIcon}>
            <svg className={styles.hexOuter} viewBox="0 0 72 72">
              <polygon points="36,2 68,20 68,52 36,70 4,52 4,20" fill="none" stroke="#1e1848" strokeWidth="0.8" strokeDasharray="3 2" />
            </svg>
            <svg className={styles.hexInner} viewBox="0 0 72 72">
              <polygon points="36,8 64,24 64,48 36,64 8,48 8,24" fill="#0d0c22" stroke="#00b8ff" strokeWidth="1.5" />
            </svg>
            <svg width="28" height="28" viewBox="0 0 28 28" className={styles.hexIconSvg}>
              <path d="M8 14 a6 6 0 1 1 12 0" />
              <path d="M16 10 L20 14 L16 18" />
            </svg>
          </div>

          <h1 className={styles.title}>Hunter. You've been away.</h1>
          <p className={styles.quote}>
            "The system has been waiting. Your streak is paused — not broken. A recalibration protocol has been assigned."
          </p>

          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', marginBottom: 0, padding: 0 }}>
            <p className={styles.cardTag}>Status</p>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Days offline</span>
              <span className={styles.rowValue} style={{ color: '#ffc040' }}>{protocol.daysOffline} days</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Streak status</span>
              <span className={styles.rowValue} style={{ color: '#ffc040' }}>{protocol.streakStatus}</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Fatigue</span>
              <span className={styles.rowValue} style={{ color: '#00ff88' }}>Reset to Fresh</span>
            </div>
            </div>
          </OrnateCard>

          <OrnateCard accent={color}>
            <div className={styles.missionCard} style={{ background: 'transparent', border: 'none', marginBottom: 0, padding: 0 }}>
            <p className={styles.cardTag}>Return mission assigned</p>
            <p className={styles.missionTitle}>{protocol.missionTitle}</p>
            <p className={styles.missionDesc}>{protocol.missionDescription}</p>
            <p className={styles.missionBonus}>+Return Bonus: +{protocol.xpBonusPercent}% XP this session</p>
            </div>
          </OrnateCard>

          <button className={styles.cta} onClick={() => navigate('/missions')} style={{ borderColor: color, color }}>
            Begin recalibration
            <div className={styles.shimmer} />
          </button>
        </div>
      </div>
    </AppShell>
  );
}
