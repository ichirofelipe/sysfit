import { LogoutButton } from '../../components/LogoutButton';
import { useState, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { FieldInput, OptionButton } from '../../components';
import { HunterGender } from '../../components/HunterGender';
import { useHunterStart } from './useHunterStart';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import type { FitnessGoal, UserProfile } from '../../domain/types';
import styles from './ProfileSetupScreen.module.css';

const GOAL_OPTIONS: { label: string; value: FitnessGoal }[] = [
  { label: 'Strength', value: 'strength' },
  { label: 'Endurance', value: 'endurance' },
  { label: 'Weight loss', value: 'weight-loss' },
  { label: 'General', value: 'general' },
];

export function ProfileSetupScreen() {
  const navigate = useNavigate();
  const {rank} = useHunterStart();
  const setProfileInput = useOnboardingStore(s => s.setProfileInput);
  const draft = useOnboardingStore(s => s.profileInput);

  const [age, setAge] = useState(String(draft?.age ?? ''));
  const [weightKg, setWeightKg] = useState(String(draft?.weightKg ?? ''));
  const [heightCm, setHeightCm] = useState(String(draft?.heightCm ?? ''));
  const [sex, setSex] = useState<UserProfile['sex'] | undefined>(draft?.sex);
  const [goal, setGoal] = useState<FitnessGoal | ''>(draft?.fitnessGoal ?? '');

  const canContinue = Number.isInteger(Number(age)) && Number(age) >= 13 && Number(age) <= 99
    && Number.isInteger(Number(heightCm)) && Number(heightCm) > 0 && Number(heightCm) <= 300
    && Number(weightKg) > 0 && Number(weightKg) <= 1000 && goal !== '' && sex !== undefined;

  const handleContinue = () => {
    if (!canContinue) return;
    setProfileInput({
      age: Number(age),
      weightKg: Number(weightKg),
      heightCm: Number(heightCm),
      sex,
      fitnessGoal: goal,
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
      <p className={styles.sub}>Gender sets your default hunter portrait. You can change your picture later in Edit profile.</p>

      <HunterGender rank={rank} value={sex} onChange={setSex}/>
      <div className={styles.measurements}>
        <FieldInput label="Age" type="number" inputMode="numeric" value={age}
          onChange={e => setAge(e.target.value)} placeholder="25" min="13" max="99" />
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
