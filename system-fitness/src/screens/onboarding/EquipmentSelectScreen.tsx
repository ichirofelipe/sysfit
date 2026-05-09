import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, ScanLines } from '../../components';
import styles from './EquipmentSelectScreen.module.css';

export function EquipmentSelectScreen() {
  const navigate = useNavigate();

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <p className={styles.sysTag}>// system - arsenal configuration</p>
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
        Equipment selection is no longer part of onboarding. New hunters begin bodyweight-only, then earn coins from missions to unlock more gear in the store.
      </p>

      <p className={styles.sectionLabel}>// Starter loadout</p>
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
          Rank exams now check what you own, not what you manually declared during onboarding. Daily and weekly missions will let you choose from owned equipment later.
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
