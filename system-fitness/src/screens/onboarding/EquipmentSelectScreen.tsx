import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';

import styles from './EquipmentSelectScreen.module.css';

export function EquipmentSelectScreen() {
  const navigate = useNavigate();

  return (
    <div className={styles.screen}>
      <p className={styles.sysTag}>system - arsenal configuration</p>
      <div className={styles.stepRow}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Fragment key={i}>
            {i > 0 && <span className={styles.stepLine} />}
            <span className={`${styles.stepDot} ${i <= 2 ? styles.stepDotActive : ''}`} />
          </Fragment>
        ))}
        <span className={styles.stepLabel}>Step 3 / 4</span>
      </div>

      <h1 className={styles.heading}>Inventory economy active</h1>
      <p className={styles.sub}>
        Start with bodyweight or select any equipment you have in Training → Setup.
      </p>

      <p className={styles.sectionLabel}>Starter loadout</p>
      <div className={styles.equipGrid}>
        <div className={styles.equipCard} data-selected="true">
          <span className={styles.equipCode}>BW</span>
          <span className={styles.equipName}>Bodyweight only</span>
          <span className={styles.equipDesc}>Your body is the default system until you unlock more gear.</span>
        </div>
      </div>

      <div className={styles.notice}>
        <span className={styles.noticeGlyph}>[i]</span>
        <p className={styles.noticeText}>
          The Arena uses bodyweight movements. No equipment purchase is required.
        </p>
      </div>

      <div style={{ flex: 1, minHeight: 24 }} />
      <button className={styles.continueBtn} onClick={() => navigate('/permissions', { state: { returnTo: '/onboarding/calibration' } })}>
        <span className={styles.shimmer} />
        Continue to calibration
      </button>
    </div>
  );
}
