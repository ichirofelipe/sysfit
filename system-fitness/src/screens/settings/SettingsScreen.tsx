import { useNavigate } from 'react-router-dom';
import { CornerBrackets, OrnateCard, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import styles from './SettingsScreen.module.css';

const ACCOUNT_ROWS = [
  { label: 'Display name', value: 'Hunter Zero' },
  { label: 'Email', value: 'hunter@sysfit.app' },
  { label: 'Password', value: '••••••••' },
];
const PREF_ROWS = [
  { label: 'Notifications', value: 'On' },
  { label: 'Dark mode', value: 'Always' },
  { label: 'Units', value: 'Metric' },
];
const PRIVACY_ROWS = [
  { label: 'Profile visibility', value: 'Private' },
  { label: 'Activity sharing', value: 'Off' },
];

export function SettingsScreen() {
  const navigate = useNavigate();
  const color = getRankTheme(readProgression().rank).c;

  return (
    <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
      <ScanLines />
      <CornerBrackets color={color} />
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>← Profile</button>
        <h1 className={styles.title}>Settings</h1>
      </div>

      {/* Account */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> Account
        </div>
        <OrnateCard accent={color}>
          <div className={styles.card} style={{ background: 'transparent', border: 'none' }}>
          {ACCOUNT_ROWS.map((r, i) => (
            <button key={i} className={styles.row}>
              <span className={styles.rowLabel}>{r.label}</span>
              <span className={styles.rowValue}>{r.value}</span>
              <span className={styles.chevron}>›</span>
            </button>
          ))}
          </div>
        </OrnateCard>
      </div>

      {/* Preferences */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> Preferences
        </div>
        <OrnateCard accent={color}>
          <div className={styles.card} style={{ background: 'transparent', border: 'none' }}>
          {PREF_ROWS.map((r, i) => (
            <button key={i} className={styles.row}>
              <span className={styles.rowLabel}>{r.label}</span>
              <span className={styles.rowValue}>{r.value}</span>
              <span className={styles.chevron}>›</span>
            </button>
          ))}
          </div>
        </OrnateCard>
      </div>

      {/* Privacy */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> Privacy
        </div>
        <OrnateCard accent={color}>
          <div className={styles.card} style={{ background: 'transparent', border: 'none' }}>
          {PRIVACY_ROWS.map((r, i) => (
            <button key={i} className={styles.row}>
              <span className={styles.rowLabel}>{r.label}</span>
              <span className={styles.rowValue}>{r.value}</span>
              <span className={styles.chevron}>›</span>
            </button>
          ))}
          </div>
        </OrnateCard>
      </div>

      {/* Danger zone */}
      <div className={styles.section}>
        <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <span style={{ opacity: 0.5 }}>■</span> Data
        </div>
        <OrnateCard accent="#ff7a20">
          <div className={styles.card} style={{ background: 'transparent', border: 'none' }}>
          <button className={styles.row} style={{ color: '#ff7a20' }}>
            <span className={styles.rowLabel} style={{ color: '#ff7a20' }}>Export data</span>
            <span className={styles.chevron} style={{ color: '#ff7a20' }}>›</span>
          </button>
          <button className={styles.row} style={{ color: '#E24B4A' }}>
            <span className={styles.rowLabel} style={{ color: '#E24B4A' }}>Delete account</span>
            <span className={styles.chevron} style={{ color: '#E24B4A' }}>›</span>
          </button>
          </div>
        </OrnateCard>
      </div>
    </div>
  );
}
