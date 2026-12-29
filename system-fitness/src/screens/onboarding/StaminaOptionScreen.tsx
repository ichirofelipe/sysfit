import { useOnboardingStore } from '../../stores/useOnboardingStore';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import styles from './StaminaOptionScreen.module.css';

interface StaminaOption {
  id: 'high-knees' | 'step-test' | 'outdoor-run';
  letter: string;
  title: string;
  description: string;
  recommended?: boolean;
}

const OPTIONS: StaminaOption[] = [
  {
    id: 'high-knees',
    letter: 'A',
    title: 'High knees',
    description: 'Count knee lifts for 3 minutes. Confirm your total at the end.',
    recommended: true,
  },
  {
    id: 'step-test',
    letter: 'B',
    title: 'Step test',
    description: '3 minutes on a single stair. Step up and down at a steady pace, then rate your effort.',
  },
  {
    id: 'outdoor-run',
    letter: 'C',
    title: 'Outdoor run/walk',
    description: '3-minute walk or run. Self-report the distance covered afterwards.',
  },
];

export function StaminaOptionScreen() {
  const navigate = useNavigate();
  const record = useOnboardingStore(s => s.addCalibrationInput);
  const [selected, setSelected] = useState<StaminaOption>(OPTIONS[0]);

  function handleBegin() {
    if (selected.id === 'high-knees') {
      navigate('/onboarding/stamina/high-knees');
    } else if (selected.id === 'step-test') {
      navigate('/onboarding/stamina/step-test');
    } else {
      navigate('/onboarding/stamina/outdoor-run');
    }
  }

  return (
    <div className={styles.screen}>

      <p className={styles.sysTag}>Stamina calibration — choose your test</p>
      <h1 className={styles.heading}>Stamina test</h1>
      <p className={styles.sub}>
        Pick the stamina test that works best for your environment. All three tests
        measure the same system stat.
      </p>

      <div className={styles.optionList}>
        {OPTIONS.map(opt => {
          const isSel = selected.id === opt.id;
          return (
            <button
              key={opt.id}
              className={`${styles.optionCard} ${isSel ? styles.optionCardSel : ''}`}
              onClick={() => setSelected(opt)}
            >
              <div className={`${styles.optionLetter} ${isSel ? styles.optionLetterSel : ''}`}>
                {opt.letter}
              </div>
              <div className={styles.optionInfo}>
                <p className={styles.optionTitle}>
                  {opt.title}
                  {opt.recommended && <span className={styles.recommended}>RECOMMENDED</span>}
                </p>
                <p className={styles.optionDesc}>{opt.description}</p>
              </div>
            </button>
          );
        })}
      </div>

      <button className={styles.startBtn} onClick={handleBegin}>
        Begin test
      </button>
      <button className={styles.optionCard} onClick={()=>{
        record({testId:'stamina',rawValue:0,completedAt:new Date().toISOString()});
        navigate('/onboarding/results');
      }}>Skip for now · Start stamina at 0</button>
    </div>
  );
}
