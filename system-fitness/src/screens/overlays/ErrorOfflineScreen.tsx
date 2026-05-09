import { AppShell, ScanLines, CornerBrackets } from '../../components';
import styles from './Overlays.module.css';

export function ErrorOfflineScreen() {
  const handleRetry = () => {
    window.location.reload();
  };

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color="#2a1000" />
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color: '#ff7a20' }}>// System error</p>
          <svg viewBox="0 0 80 80" className={styles.errorIcon}>
            <polygon points="40,4 74,23 74,57 40,76 6,57 6,23" fill="#120600" stroke="#ff7a20" strokeWidth="1.5" />
            <line x1="40" y1="28" x2="40" y2="48" stroke="#ff7a20" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="40" cy="56" r="2.5" fill="#ff7a20" />
          </svg>
          <h1 className={styles.errorTitle}>Connection lost</h1>
          <p className={styles.errorDesc}>"The system cannot reach the server. Your session data has been saved locally. Reconnect to sync."</p>

          <div className={styles.errorStatusCard}>
            <div className={styles.errorRow}>
              <span className={styles.errorRowLabel}>Local session data</span>
              <span className={styles.errorRowValue} style={{ color: '#00ff88' }}>Saved ✓</span>
            </div>
            <div className={styles.errorRow}>
              <span className={styles.errorRowLabel}>Streak status</span>
              <span className={styles.errorRowValue} style={{ color: '#00ff88' }}>Protected ✓</span>
            </div>
            <div className={styles.errorRow} style={{ borderBottom: 'none' }}>
              <span className={styles.errorRowLabel}>Server sync</span>
              <span className={styles.errorRowValue} style={{ color: '#ff7a20' }}>Pending...</span>
            </div>
          </div>

          <button className={styles.ctaDanger} onClick={handleRetry}>
            Retry connection
            <div className={styles.shimmer} />
          </button>
          <p className={styles.errorNote}>Session XP will sync when reconnected.</p>
        </div>
      </div>
    </AppShell>
  );
}
