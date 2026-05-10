import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { FieldInput, CornerBrackets, ScanLines } from '../../components';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import type { CalibrationTestId } from '../../domain/types';
import {
  getCalibrationInputMax,
  type CalibrationValidationMode,
  validateCalibrationRawValue,
} from '../../lib/calibrationValidation';
import styles from './CalibrationActiveScreen.module.css';

const TEST_ORDER: CalibrationTestId[] = ['strength', 'squat', 'stamina'];

interface TestConfig {
  color: string;
  name: string;
  stat: string;
  maxTime: number;       // 0 = unlimited (count-up), -1 = manual input only (no timer)
  timerType: 'countdown' | 'countup' | 'manual';
  instruction: string;
  inputLabel: string;
  inputUnit: string;
  validationMode: CalibrationValidationMode;
}

const TEST_CONFIG: Record<CalibrationTestId, TestConfig> = {
  strength: {
    color: '#00b8ff', name: 'Strength test', stat: 'Strength stat',
    maxTime: -1, timerType: 'manual',
    instruction: 'How many strict push-ups can you do in one set? Enter your best effort or estimate.',
    inputLabel: 'Maximum push-up count', inputUnit: 'reps',
    validationMode: 'max-reps',
  },
  squat: {
    color: '#00ff88', name: 'Lower body test', stat: 'Speed stat',
    maxTime: -1, timerType: 'manual',
    instruction: 'How many bodyweight squats can you do in one set? Enter your best effort or estimate.',
    inputLabel: 'Maximum squat count', inputUnit: 'reps',
    validationMode: 'max-reps',
  },
  stamina: {
    color: '#ffc040', name: 'Stamina test', stat: 'Stamina stat',
    maxTime: 360, timerType: 'countdown',
    instruction: 'Walk or jog at a steady pace. The timer runs for 6 minutes.',
    inputLabel: 'Distance covered (meters)', inputUnit: 'm',
    validationMode: 'distance-6min',
  },
};

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export function CalibrationActiveScreen() {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const addCalibrationInput = useOnboardingStore(s => s.addCalibrationInput);

  const id = TEST_ORDER.includes((testId ?? '') as CalibrationTestId)
    ? (testId as CalibrationTestId)
    : 'strength';
  const config = TEST_CONFIG[id] ?? TEST_CONFIG.strength;
  const currentIndex = TEST_ORDER.indexOf(id);
  const isLast = currentIndex === TEST_ORDER.length - 1;
  // Redirect to stamina option selector instead of direct stamina test
  const nextTestId = isLast ? null : TEST_ORDER[currentIndex + 1];
  const nextRoute = isLast
    ? '/onboarding/results'
    : nextTestId === 'stamina'
    ? '/onboarding/stamina-option'
    : `/onboarding/calibration/${nextTestId}`;

  // Manual tests skip the timer phase entirely
  const isManual = config.timerType === 'manual';
  const [phase, setPhase] = useState<'active' | 'input'>(isManual ? 'input' : 'active');
  const [elapsed, setElapsed] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  // Reset when testId changes
  useEffect(() => {
    const manual = TEST_CONFIG[(testId ?? 'strength') as CalibrationTestId]?.timerType === 'manual';
    setPhase(manual ? 'input' : 'active');
    setElapsed(0);
    setInputValue('');
    setInputError(null);
  }, [testId]);

  useEffect(() => {
    if (phase !== 'active' || isManual) return;
    const interval = setInterval(() => {
      setElapsed(prev => {
        const next = prev + 1;
        if (config.timerType === 'countdown' && config.maxTime > 0 && next >= config.maxTime) {
          setPhase('input');
          return config.maxTime;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, config.timerType, config.maxTime, isManual]);

  const handleEnd = () => {
    if (config.timerType === 'countup') {
      setInputValue(String(elapsed));
    }
    setPhase('input');
  };

  const handleSubmit = () => {
    const raw = config.timerType === 'countup' ? elapsed : parseInt(inputValue, 10);
    const validationError = validateCalibrationRawValue(raw, config.validationMode, config.inputLabel);
    if (validationError) {
      setInputError(validationError);
      return;
    }
    addCalibrationInput({ testId: id, rawValue: raw, completedAt: new Date().toISOString() });
    navigate(nextRoute);
  };

  const displayTime = config.timerType === 'countdown'
    ? fmtTime(config.maxTime - elapsed)
    : fmtTime(elapsed);

  const { color } = config;
  const hexPts = '27,2 50,15 50,39 27,52 4,39 4,15';

  return (
    <div className={styles.screen}>
      <ScanLines />
      {/* Background SVG */}
      <svg className={styles.bgArt} viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none">
        <circle cx="195" cy="420" r="280" stroke="#0d0d22" strokeWidth="0.4" />
        <circle cx="195" cy="420" r="180" stroke="#0d0d1e" strokeWidth="0.4" />
        <circle cx="195" cy="420" r="90" stroke="#0d0d1e" strokeWidth="0.4" />
      </svg>
      <CornerBrackets color={color} />

      {/* Header */}
      <div className={styles.header}>
        <span className={styles.stepTag}>Test {currentIndex + 1} / {TEST_ORDER.length}</span>
        <span className={styles.testTag} style={{ color }}>{config.stat}</span>
      </div>

      <div className={styles.content}>
        {phase === 'active' ? (
          <>
            {/* Hex timer */}
            <div className={styles.hexWrap}>
              <svg className={styles.hexSvg} viewBox="0 0 54 54" fill="none">
                <polygon points={hexPts} stroke={color} strokeWidth="1.5"
                  fill={`${color}12`} />
                <polygon points={hexPts} stroke={color} strokeWidth="0.3"
                  transform="scale(1.18) translate(-5, -5)" opacity="0.3" />
              </svg>
              <div className={styles.hexTimer}>
                <div className={styles.timerNumber} style={{ color }}>{displayTime}</div>
                <div className={styles.timerLabel}>
                  {config.timerType === 'countdown' ? 'remaining' : 'elapsed'}
                </div>
              </div>
            </div>

            {/* Info panel */}
            <div className={styles.infoPanel}>
              <p className={styles.infoPanelName} style={{ color }}>{config.name}</p>
              <p className={styles.infoPanelInstruction}>{config.instruction}</p>
            </div>

            <button className={styles.endBtn} onClick={handleEnd}>
              {config.timerType === 'countup' ? 'Stop — form broke' : 'End test early'}
            </button>
          </>
        ) : (
          <div className={styles.inputPhase}>
            <p className={styles.inputPhaseTitle} style={{ color }}>{config.name}</p>
            <p className={styles.inputPhaseSubtitle}>
              {config.timerType === 'manual'
                ? 'Enter your best strict max for this assessment.'
                : config.timerType === 'countup'
                ? `You held for ${fmtTime(elapsed)}`
                : 'Timer complete — enter your result'}
            </p>
            <FieldInput
              label={config.inputLabel}
              type="number"
              inputMode="numeric"
              max={getCalibrationInputMax(config.validationMode)}
              value={inputValue}
              onChange={e => {
                setInputValue(e.target.value);
                setInputError(null);
              }}
              placeholder={`e.g. 20 ${config.inputUnit}`}
              autoFocus
            />
            {inputError && (
              <p style={{ color: '#ff4466', fontSize: 11, lineHeight: 1.5, marginTop: 8 }}>
                {inputError}
              </p>
            )}
            <button
              className={styles.submitBtn}
              style={{ background: color }}
              onClick={handleSubmit}
              disabled={config.timerType !== 'countup' && inputValue === ''}
            >
              {isLast ? 'Finish assessment' : 'Save & next test'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
