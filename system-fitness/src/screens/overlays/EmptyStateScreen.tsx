import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import styles from './Overlays.module.css';

export function EmptyStateScreen() {
  const navigate = useNavigate();

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color: '#00b8ff' }}>// Empty state — no missions</p>
          <svg viewBox="0 0 80 80" className={styles.emptyIcon}>
            <polygon points="40,4 74,23 74,57 40,76 6,57 6,23" fill="#050e1a" stroke="#0d2a46" strokeWidth="1" />
            <polygon points="40,16 62,28 62,52 40,64 18,52 18,28" fill="none" stroke="#12102a" strokeWidth="0.5" />
            <line x1="28" y1="40" x2="52" y2="40" stroke="#091828" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="40" y1="28" x2="40" y2="52" stroke="#091828" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <p className={styles.emptyTitle}>No missions yet</p>
          <p className={styles.emptyDesc}>Complete your calibration to receive your first mission set from the system.</p>
          <button className={styles.ctaSm} onClick={() => navigate('/onboarding/calibration')}>
            Begin calibration
            <div className={styles.shimmer} />
          </button>
        </div>
      </div>
    </AppShell>
  );
}
