import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { services } from '../../services';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import type { AssessmentResult } from '../../domain/types';
import styles from './CalibrationResultsScreen.module.css';

const STAT_META = [
  { key: 'strength' as const, label: 'Strength',  color: '#00b8ff' },
  { key: 'speed'    as const, label: 'Speed',      color: '#00ff88' },
  { key: 'stamina'  as const, label: 'Stamina',    color: '#ffc040' },
];

const BODY_PROFILE_TIERS = ['Novice', 'Builder', 'Athlete', 'Elite', 'Specialist'] as const;
const TIER_COLORS: Record<string, string> = {
  Novice: '#00b8ff',
  Builder: '#00ff88',
  Athlete: '#3a9aff',
  Elite: '#ffc040',
  Specialist: '#ff3a5c',
};
const TIER_DESCRIPTIONS: Record<string, string> = {
  Novice: 'Foundation phase. The system will build your base from the ground up.',
  Builder: 'Solid foundation detected. Your body is ready for structured loading.',
  Athlete: 'Above-baseline capacity. The system will push your ceiling.',
  Elite: 'High-performance baseline. Prescription intensity is elevated.',
  Specialist: 'Peak physical readiness. Maximum prescription tier unlocked.',
};

export function CalibrationResultsScreen() {
  const navigate = useNavigate();
  const calibrationInputs = useOnboardingStore(s => s.calibrationInputs);
  const setAssessmentResult = useOnboardingStore(s => s.setAssessmentResult);

  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealedCount, setRevealedCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    services.assessment.runCalibration(calibrationInputs).then(r => {
      if (cancelled) return;
      setAssessmentResult(r);
      setResult(r);
      setLoading(false);
      // Stagger each stat card reveal 350ms apart
      STAT_META.forEach((_, i) => {
        setTimeout(() => setRevealedCount(i + 1), 200 + i * 350);
      });
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className={styles.screen}>
        <div className={styles.loadingState}>
          <p className={styles.loadingText}>Processing results<span className={styles.loadingDots} /></p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className={styles.screen}>
      <p className={styles.sysTag}>Assessment complete</p>
      <h1 className={styles.heading}>Your baseline stats</h1>
      <p className={styles.sub}>
        Your entries set your starting game stats. Complete training to build them and take camera exams to advance your rank.
      </p>

      <div className={styles.statsGrid}>
        {STAT_META.map((m, i) => (
          <div key={m.key}
            className={`${styles.statCard} ${i < revealedCount ? styles.revealed : ''}`}
            style={{ '--stat-color': m.color } as React.CSSProperties}>
            <span className={styles.statValue} style={{ color: m.color }}>
              {result.stats[m.key]}
            </span>
            <span className={styles.statLabel}>{m.label}</span>
          </div>
        ))}
      </div>

      {(() => {
        const bodyProfileLabel = String(result.bodyProfile);
        const tierColor = TIER_COLORS[bodyProfileLabel] ?? '#00b8ff';
        const tierIndex = BODY_PROFILE_TIERS.indexOf(
          bodyProfileLabel as typeof BODY_PROFILE_TIERS[number],
        );
        const desc = TIER_DESCRIPTIONS[bodyProfileLabel] ?? 'Profile assessed. Prescription calibrated.';

        return (
          <div className={styles.tierBadge} style={{ borderColor: `${tierColor}40` }}>
            <p className={styles.tierBadgeTag} style={{ color: tierColor }}>
              // Body profile detected
            </p>

            <p className={styles.tierBadgeName} style={{ color: tierColor }}>
              {bodyProfileLabel}
            </p>

            <p className={styles.tierBadgeDesc}>{desc}</p>

            <div className={styles.tierScale}>
              {BODY_PROFILE_TIERS.map((tier, i) => {
                const isActive = tier === bodyProfileLabel;
                const isPast = tierIndex >= 0 && i < tierIndex;
                const nodeColor = TIER_COLORS[tier] ?? '#00b8ff';
                return (
                  <div key={tier} className={styles.tierScaleStep}>
                    {i > 0 && (
                      <div
                        className={styles.tierScaleLine}
                        style={{
                          background: isPast || isActive ? tierColor : '#0d2a46',
                          opacity: isPast || isActive ? 0.4 : 1,
                        }}
                      />
                    )}
                    <div
                      className={`${styles.tierScaleNode} ${isActive ? styles.tierScaleNodeActive : ''}`}
                      style={{
                        background: isActive ? nodeColor : isPast ? `${nodeColor}40` : '#0d2a46',
                        borderColor: isActive ? nodeColor : isPast ? `${nodeColor}60` : '#0d2a46',
                        boxShadow: isActive ? `0 0 8px ${nodeColor}60` : 'none',
                      }}
                    />
                    <p
                      className={styles.tierScaleLabel}
                      style={{
                        color: isActive ? nodeColor : isPast ? `${nodeColor}80` : '#0d2a46',
                        fontWeight: isActive ? 600 : 400,
                      }}
                    >
                      {tier}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <button className={styles.continueBtn} onClick={() => navigate('/onboarding/rank')}>
        See your rank →
      </button>
    </div>
  );
}
