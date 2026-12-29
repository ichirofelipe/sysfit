import { useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../../components';
import { getPremiumPlanCopy } from '../../lib/premiumCatalog';
import styles from './Premium.module.css';

export function PurchaseConfirmScreen() {
  const { planId } = useParams<{ planId: string }>();
  const navigate = useNavigate();
  const activePlan = getPremiumPlanCopy(planId ?? 'yearly');

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.confirmCenter}>
          <p className={styles.sysTag} style={{ color: '#00b8ff', textAlign: 'center' }}>Monarch Pass</p>
          <h1 className={styles.confirmTitle}>Plan preview</h1>
          <p className={styles.confirmSubtitle}>{`Monarch Pass · ${activePlan.label} plan`}</p>

          <div className={styles.confirmCard}>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Plan</span>
              <span className={styles.confirmRowValue}>{`Monarch Pass ${activePlan.label}`}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Listed price</span>
              <span className={styles.confirmRowValueAccent}>{activePlan.price}</span>
            </div>
          </div>
          <p className={styles.confirmDisclaimerText}>
            Billing is unavailable. Viewing this plan won’t start a subscription or charge you.
          </p>
          <button className={styles.secondaryBtn} onClick={() => navigate(-1)}>Back to plans</button>
        </div>
      </div>
    </AppShell>
  );
}
