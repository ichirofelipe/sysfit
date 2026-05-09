import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets } from '../../components';
import { getPremiumPlanCopy } from '../../lib/premiumCatalog';
import { services } from '../../services';
import styles from './Premium.module.css';

export function PurchaseConfirmScreen() {
  const { planId } = useParams<{ planId: string }>();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const activePlan = getPremiumPlanCopy(planId ?? 'yearly');

  const handleConfirm = async () => {
    if (!planId) return;
    setPending(true);
    try {
      await services.premium.purchasePlan(planId);
      navigate('/home');
    } finally {
      setPending(false);
    }
  };

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.confirmCenter}>
          <p className={styles.sysTag} style={{ color: '#00b8ff', textAlign: 'center' }}>// Purchase confirmation</p>
          <h1 className={styles.confirmTitle}>Confirm purchase</h1>
          <p className={styles.confirmSubtitle}>{`Monarch Pass · ${activePlan.label} plan`}</p>

          <div className={styles.confirmCard}>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Plan</span>
              <span className={styles.confirmRowValue}>{`Monarch Pass ${activePlan.label}`}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Amount</span>
              <span className={styles.confirmRowValueAccent}>{activePlan.price}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Billing</span>
              <span className={styles.confirmRowValue}>{activePlan.id === 'yearly' ? 'Annual · Auto-renew' : 'Monthly · Auto-renew'}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmRowLabel}>Payment</span>
              <span className={styles.confirmRowValue}>•••• 4242</span>
            </div>
          </div>

          <div className={styles.confirmDisclaimer}>
            <p className={styles.confirmDisclaimerText}>
              By confirming you agree to the Terms of Service. You can cancel anytime from settings before your renewal date.
            </p>
          </div>

          <button className={styles.ctaPrimary} onClick={() => { void handleConfirm(); }} disabled={pending}>
            {pending ? 'Confirming…' : `Confirm ${activePlan.price}`}
            <div className={styles.shimmer} />
          </button>
          <button className={styles.secondaryBtn} onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </div>
    </AppShell>
  );
}
