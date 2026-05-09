import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets } from '../../components';
import { services } from '../../services';
import type { PremiumFeature, PremiumPlan, PremiumState } from '../../domain/types';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './Premium.module.css';

export function PremiumScreen() {
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const [features, setFeatures] = useState<PremiumFeature[]>([]);
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  const [premiumState, setPremiumState] = useState<PremiumState>({ activePlanId: null, ownedItemIds: [] });
  const [selectedPlan, setSelectedPlan] = useState<string>('yearly');

  useEffect(() => {
    Promise.all([
      services.premium.getPremiumFeatures(),
      services.premium.getPremiumPlans(),
      services.premium.getPremiumState(currentUserId),
    ]).then(([f, p, state]) => {
      setFeatures(f);
      setPlans(p);
      setPremiumState(state);
      if (state.activePlanId) {
        setSelectedPlan(state.activePlanId);
      }
    });
  }, [currentUserId]);

  const activePlan = plans.find(p => p.id === selectedPlan) ?? plans[0];
  const isSelectedPlanActive = premiumState.activePlanId === selectedPlan;

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color="#2a0830" />
        <div className={styles.content}>
          <p className={styles.sysTag}>// Premium</p>
          <h1 className={styles.title}>Monarch Pass</h1>
          <p className={styles.subtitle}>Unlock the full system experience.</p>

          <div className={styles.featureCard}>
            <div className={styles.featureList}>
              {features.map((f, i) => (
                <div key={i} className={styles.featureItem}>
                  <div className={styles.featureCheck}>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M2 5 L4 7 L8 3" stroke="#ff3a5c" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div>
                    <p className={styles.featureTitle}>{f.title}</p>
                    <p className={styles.featureDesc}>{f.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.pricingRow}>
            {plans.map(plan => (
              <div
                key={plan.id}
                className={styles.planCard}
                style={{
                  background: selectedPlan === plan.id ? '#1a0820' : '#12060f',
                  border: selectedPlan === plan.id ? '1px solid #ff3a5c' : '0.5px solid #993556',
                }}
                onClick={() => setSelectedPlan(plan.id)}
              >
                {plan.recommended && <div className={styles.planBadge}>Best value</div>}
                <p className={styles.planLabel} style={{ color: selectedPlan === plan.id ? '#ff3a5c' : '#2a0828' }}>{plan.label}</p>
                <p className={styles.planPrice}>{plan.price}</p>
                <p className={styles.planPeriod} style={{ color: selectedPlan === plan.id ? '#3a0a30' : '#2a0828' }}>{plan.savingsLabel ?? plan.period}</p>
              </div>
            ))}
          </div>

          <button className={styles.cta}
            onClick={() => activePlan && !isSelectedPlanActive && navigate(`/premium/confirm/${activePlan.id}`)}
            disabled={isSelectedPlanActive}>
            {isSelectedPlanActive ? 'Monarch Pass Active' : 'Unlock Monarch Pass'}
            <div className={styles.shimmer} />
          </button>
          <p className={styles.disclaimer}>Cancel anytime · No hidden fees</p>
        </div>
      </div>
    </AppShell>
  );
}
