import { useState, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, OptionButton, ScanLines } from '../../components';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import type { TrainingRecency, WeeklyFrequency, SessionLength, InjuryArea } from '../../domain/types';
import styles from './TrainingHistoryScreen.module.css';

const RECENCY_OPTIONS: { label: string; value: TrainingRecency }[] = [
  { label: 'This week', value: 'this-week' },
  { label: '1–2 weeks ago', value: '1-2-weeks' },
  { label: '3–4 weeks ago', value: '3-4-weeks' },
  { label: '1–3 months ago', value: '1-3-months' },
  { label: '3–6 months ago', value: '3-6-months' },
  { label: '6+ months ago', value: '6-plus-months' },
  { label: 'Never trained', value: 'never' },
];

const FREQUENCY_OPTIONS: { label: string; value: WeeklyFrequency }[] = [
  { label: '0 days', value: '0' },
  { label: '1–2 days', value: '1-2' },
  { label: '3–4 days', value: '3-4' },
  { label: '5–6 days', value: '5-6' },
  { label: '7+ days', value: '7+' },
];

const DURATION_OPTIONS: { label: string; value: SessionLength }[] = [
  { label: '< 15 min', value: 'under-15' },
  { label: '15–30 min', value: '15-30' },
  { label: '30–45 min', value: '30-45' },
  { label: '45–60 min', value: '45-60' },
  { label: '60+ min', value: '60-plus' },
];

const INJURY_AREAS: { label: string; value: InjuryArea }[] = [
  { label: 'Upper body', value: 'upper-body' },
  { label: 'Lower body', value: 'lower-body' },
  { label: 'Core / Back', value: 'core-back' },
  { label: 'General fatigue', value: 'general-fatigue' },
];

export function TrainingHistoryScreen() {
  const navigate = useNavigate();
  const setTrainingHistory = useOnboardingStore(s => s.setTrainingHistory);
  const setRestrictions = useOnboardingStore(s => s.setRestrictions);

  const [recency, setRecency] = useState<TrainingRecency | ''>('');
  const [frequency, setFrequency] = useState<WeeklyFrequency | ''>('');
  const [sessionLen, setSessionLen] = useState<SessionLength | ''>('');
  const [hasInjury, setHasInjury] = useState(false);
  const [selectedInjuries, setSelectedInjuries] = useState<InjuryArea[]>([]);

  const canContinue = recency !== '' && frequency !== '' && sessionLen !== '';

  const toggleInjury = (area: InjuryArea) => {
    setSelectedInjuries(prev =>
      prev.includes(area) ? prev.filter(a => a !== area) : [...prev, area]
    );
  };

  const handleContinue = () => {
    if (!canContinue) return;
    setTrainingHistory({
      lastTrainedRecency: recency as TrainingRecency,
      weeklyFrequency: frequency as WeeklyFrequency,
      averageSessionLength: sessionLen as SessionLength,
    });
    if (hasInjury && selectedInjuries.length > 0) {
      setRestrictions(
        selectedInjuries.map(area => ({
          area,
          description: `Self-reported ${area} restriction`,
          reportedAt: new Date().toISOString(),
        }))
      );
    } else {
      setRestrictions([]);
    }
    navigate('/permissions', { state: { returnTo: '/onboarding/calibration' } });
  };

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <p className={styles.sysTag}>{'// system \u2014 activity history'}</p>
      <div className={styles.stepRow}>
        {[0, 1, 2, 3, 4].map(i => (
          <Fragment key={i}>
            {i > 0 && <span className={styles.stepLine} />}
            <span className={`${styles.stepDot} ${i <= 1 ? styles.stepDotActive : ''}`} />
          </Fragment>
        ))}
        <span className={styles.stepLabel}>Step 2 / 4</span>
      </div>

      <h1 className={styles.heading}>Training history</h1>
      <p className={styles.sub}>
        The system needs your recent activity data to calibrate session intensity.
        Answer honestly — the system adapts, not judges.
      </p>

      <p className={styles.sectionLabel}>// When did you last train?</p>
      <div className={styles.optGrid}>
        {RECENCY_OPTIONS.map(o => (
          <OptionButton key={o.value} selected={recency === o.value}
            onClick={() => setRecency(o.value)}>{o.label}</OptionButton>
        ))}
      </div>

      <p className={styles.sectionLabel}>// How often in the last 8 weeks?</p>
      <div className={styles.optGrid}>
        {FREQUENCY_OPTIONS.map(o => (
          <OptionButton key={o.value} selected={frequency === o.value}
            onClick={() => setFrequency(o.value)}>{o.label}</OptionButton>
        ))}
      </div>

      <p className={styles.sectionLabel}>// Usual session length?</p>
      <div className={styles.optGrid}>
        {DURATION_OPTIONS.map(o => (
          <OptionButton key={o.value} selected={sessionLen === o.value}
            onClick={() => setSessionLen(o.value)}>{o.label}</OptionButton>
        ))}
      </div>

      {/* Injury toggle */}
      <div className={styles.injuryRow}>
        <span className={styles.injuryLabel}>// Any current injury or restriction?</span>
        <button
          type="button"
          className={styles.injuryToggle}
          data-on={hasInjury}
          onClick={() => { setHasInjury(!hasInjury); if (hasInjury) setSelectedInjuries([]); }}
          aria-label="Toggle injury"
        />
      </div>

      {hasInjury && (
        <div className={styles.injuryOptions}>
          {INJURY_AREAS.map(o => (
            <OptionButton key={o.value} selected={selectedInjuries.includes(o.value)}
              onClick={() => toggleInjury(o.value)}>{o.label}</OptionButton>
          ))}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 24 }} />
      <button className={styles.continueBtn} onClick={handleContinue} disabled={!canContinue}>
        <span className={styles.shimmer} />
        Continue to calibration
      </button>
    </div>
  );
}
