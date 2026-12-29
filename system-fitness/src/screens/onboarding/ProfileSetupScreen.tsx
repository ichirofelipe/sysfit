import { LogoutButton } from '../../components/LogoutButton';
import { useState, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { FieldInput, FieldSelect, OptionButton } from '../../components';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import type { FitnessGoal } from '../../domain/types';
import styles from './ProfileSetupScreen.module.css';

const GOAL_OPTIONS: { label: string; value: FitnessGoal }[] = [
  { label: 'Strength', value: 'strength' },
  { label: 'Endurance', value: 'endurance' },
  { label: 'Weight loss', value: 'weight-loss' },
  { label: 'General', value: 'general' },
];

export function ProfileSetupScreen() {
  const navigate = useNavigate();
  const setProfileInput = useOnboardingStore(s => s.setProfileInput);

  const [age, setAge] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | 'other'>('male');
  const [goal, setGoal] = useState<FitnessGoal | ''>('');

  const canContinue = Number.isInteger(Number(age)) && Number(age) >= 13 && Number(age) <= 99
    && Number.isInteger(Number(heightCm)) && Number(heightCm) > 0 && Number(heightCm) <= 300
    && Number(weightKg) > 0 && Number(weightKg) <= 1000 && goal !== '';

  const handleContinue = () => {
    if (!canContinue) return;
    setProfileInput({
      age: Number(age),
      weightKg: Number(weightKg),
      heightCm: Number(heightCm),
      sex,
      fitnessGoal: goal as FitnessGoal,
    });
    navigate('/onboarding/training-history');
  };

  return (
    <div className={styles.screen}>
      <p className={styles.sysTag}>{'// system \u2014 profile intake'}</p>
      {/* Step indicator */}
      <div className={styles.stepRow}>
        {[0, 1, 2, 3, 4].map(i => (
          <Fragment key={i}>
            {i > 0 && <span className={styles.stepLine} />}
            <span className={`${styles.stepDot} ${i === 0 ? styles.stepDotActive : ''}`} />
          </Fragment>
        ))}
        <span className={styles.stepLabel}>Step 1 / 4</span>
      </div>

      <h1 className={styles.heading}>Physical profile</h1>
      <p className={styles.sub}>These details personalize your profile. Only camera assessments change your physical stats.</p>

      <div className={styles.grid2}>
        <FieldInput label="Age" type="number" inputMode="numeric" value={age}
          onChange={e => setAge(e.target.value)} placeholder="25" min="13" max="99" />
        <FieldSelect label="Sex" value={sex} onChange={e => setSex(e.target.value as typeof sex)}>
          <option value="male">Male</option>
          <option value="female">Female</option>
          <option value="other">Other</option>
        </FieldSelect>
        <FieldInput label="Weight (kg)" type="number" inputMode="decimal" value={weightKg}
          onChange={e => setWeightKg(e.target.value)} placeholder="70" />
        <FieldInput label="Height (cm)" type="number" inputMode="decimal" value={heightCm}
          onChange={e => setHeightCm(e.target.value)} placeholder="175" />
      </div>

      <p className={styles.sectionLabel}>Primary goal</p>
      <div className={styles.optRow}>
        {GOAL_OPTIONS.map(o => (
          <OptionButton key={o.value} selected={goal === o.value}
            onClick={() => setGoal(o.value)}>{o.label}</OptionButton>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 24 }} />
      <button className={styles.continueBtn} onClick={handleContinue} disabled={!canContinue}>
        <span className={styles.shimmer} />
        Continue to training history
      </button>
      <LogoutButton/>
    </div>
  );
}
