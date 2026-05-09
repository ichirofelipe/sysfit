import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets } from '../../components';
import { services } from '../../services';
import { readProgression, applyCalibrationUpdate, setPendingCalibration } from '../../services/sessionPersistence';
import { applySupabaseCalibrationUpdate } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import type { CalibrationInput, WorkoutType } from '../../domain/types';
import {
  getCalibrationInputMax,
  type CalibrationValidationMode,
  validateCalibrationRawValue,
} from '../../lib/calibrationValidation';
import styles from './RecalibrationScreen.module.css';

interface LocationState {
  context?: 'rank-up' | 'monthly' | 'return';
}

interface TestField {
  id: 'strength' | 'squat' | 'stamina';
  label: string;
  unit: string;
  placeholder: string;
  hint: string;
  validationMode: CalibrationValidationMode;
}

const FULL_TESTS: TestField[] = [
  { id: 'strength', label: 'Max push-ups', unit: 'reps', placeholder: '0', hint: 'Full range, no pause at top', validationMode: 'thirty-second-reps' },
  { id: 'squat', label: 'Max squats', unit: 'reps', placeholder: '0', hint: 'Bodyweight, below parallel', validationMode: 'thirty-second-reps' },
  { id: 'stamina', label: 'High knees (30s)', unit: 'reps', placeholder: '0', hint: 'Count each knee lift', validationMode: 'high-knees-30s' },
];

const RETURN_PROTOCOL_TESTS: TestField[] = [
  { id: 'strength', label: 'Push-up check', unit: 'reps', placeholder: '0', hint: 'Use a steady, controlled pace', validationMode: 'thirty-second-reps' },
  { id: 'stamina', label: 'High knees (30s)', unit: 'reps', placeholder: '0', hint: 'Count each knee lift', validationMode: 'high-knees-30s' },
];

const RETURN_TESTS_BY_PATH: Record<WorkoutType, TestField['id'][]> = {
  'upper-body': ['strength', 'stamina'],
  'lower-body': ['squat', 'stamina'],
  'full-body': ['strength', 'squat'],
  'core-stability': ['strength', 'stamina'],
  'cardio-endurance': ['stamina', 'squat'],
  'mobility-recovery': ['stamina', 'strength'],
};

const PATH_LABELS: Record<WorkoutType, string> = {
  'upper-body': 'Upper body',
  'lower-body': 'Lower body',
  'full-body': 'Full body',
  'core-stability': 'Core stability',
  'cardio-endurance': 'Cardio endurance',
  'mobility-recovery': 'Mobility and recovery',
};

const CONTEXT_COPY: Record<'rank-up' | 'monthly' | 'return', { tag: string; heading: string; sub: string }> = {
  'rank-up': {
    tag: '// RANK UPGRADE - RECALIBRATION',
    heading: 'Stat recalibration',
    sub: 'Your new rank requires updated performance data. Log your current maximums. Stats never decrease from recalibration.',
  },
  'monthly': {
    tag: '// 30-DAY ASSESSMENT',
    heading: 'Monthly check-in',
    sub: 'The system recommends a monthly stat check to keep your prescriptions accurate. This is optional.',
  },
  'return': {
    tag: '// RETURN PROTOCOL - RECALIBRATION',
    heading: 'Returning assessment',
    sub: 'Run a lightweight two-check assessment tailored to your primary training path. The system uses this to prescribe a safe return session.',
  },
};

const STAT_META = [
  { key: 'strength' as const, label: 'Strength', color: '#00b8ff' },
  { key: 'speed' as const, label: 'Speed', color: '#00ff88' },
  { key: 'stamina' as const, label: 'Stamina', color: '#ffc040' },
  { key: 'discipline' as const, label: 'Discipline', color: '#ff7a20' },
];

const TESTS_BY_CONTEXT: Record<'rank-up' | 'monthly' | 'return', TestField[]> = {
  'rank-up': FULL_TESTS,
  'monthly': FULL_TESTS,
  'return': RETURN_PROTOCOL_TESTS,
};

function derivePrimaryTrainingPath(): WorkoutType | null {
  const sessionsByType = readProgression().sessionsByType;
  const ranked = Object.entries(sessionsByType)
    .filter((entry): entry is [WorkoutType, number] => typeof entry[1] === 'number' && entry[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  return ranked[0]?.[0] ?? null;
}

function resolveReturnProtocolTests(primaryPath: WorkoutType | null): TestField[] {
  const desiredIds = primaryPath ? RETURN_TESTS_BY_PATH[primaryPath] : ['strength', 'stamina'];
  return desiredIds
    .map((id) => FULL_TESTS.find((test) => test.id === id))
    .filter((test): test is TestField => Boolean(test));
}

export function RecalibrationScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const state = (location.state as LocationState) ?? {};
  const context = state.context ?? 'monthly';
  const copy = CONTEXT_COPY[context] ?? CONTEXT_COPY.monthly;
  const primaryPath = context === 'return' ? derivePrimaryTrainingPath() : null;
  const activeTests = context === 'return'
    ? resolveReturnProtocolTests(primaryPath)
    : TESTS_BY_CONTEXT[context] ?? FULL_TESTS;

  const [values, setValues] = useState<Record<string, string>>({
    strength: '',
    squat: '',
    stamina: '',
  });
  const [phase, setPhase] = useState<'input' | 'processing' | 'results'>('input');
  const [newStats, setNewStats] = useState<{ strength: number; speed: number; stamina: number; discipline: number } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const currentStats = readProgression().stats;

  const handleSubmit = async () => {
    const now = new Date().toISOString();
    const inputs: CalibrationInput[] = [];

    for (const test of activeTests) {
      const rawValue = Math.max(0, Number(values[test.id]) || 0);
      const validationError = validateCalibrationRawValue(rawValue, test.validationMode, test.label);
      if (validationError) {
        setInputError(validationError);
        return;
      }
      inputs.push({
        testId: test.id,
        rawValue,
        completedAt: now,
      });
    }

    setInputError(null);
    setPhase('processing');

    try {
      const result = await services.assessment.runCalibration(inputs);
      if (currentUserId) {
        await applySupabaseCalibrationUpdate(currentUserId, result.stats);
      } else {
        applyCalibrationUpdate(result.stats);
      }
      setPendingCalibration(false);
      const updated = readProgression().stats;
      setNewStats(updated);
      setPhase('results');
    } catch {
      applyCalibrationUpdate(currentStats);
      navigate('/home', { replace: true });
    }
  };

  const allFilled = activeTests.every((test) => values[test.id] !== '' && Number(values[test.id]) >= 0);

  if (phase === 'results' && newStats) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <ScanLines />
          <CornerBrackets />
          <div className={styles.center}>
            <p className={styles.sysTag}>// CALIBRATION COMPLETE</p>
            <h1 className={styles.title}>Stats updated</h1>
            <p className={styles.subtitle}>
              Your stats have been recalibrated. Values never decrease. Improvements are applied immediately.
            </p>

            <div className={styles.statGrid}>
              {STAT_META.map((meta) => {
                const prev = currentStats[meta.key];
                const next = newStats[meta.key];
                const delta = next - prev;
                return (
                  <div key={meta.key} className={styles.statCard}>
                    <span className={styles.statVal} style={{ color: meta.color }}>{next}</span>
                    <span className={styles.statName}>{meta.label}</span>
                    {delta > 0 && (
                      <span className={styles.statDelta} style={{ color: '#00ff88' }}>+{delta}</span>
                    )}
                    {delta === 0 && (
                      <span className={styles.statDelta} style={{ color: '#0d2a46' }}>--</span>
                    )}
                  </div>
                );
              })}
            </div>

            <button className={styles.cta} onClick={() => navigate('/home', { replace: true })}>
              Continue
              <div className={styles.shimmer} />
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  if (phase === 'processing') {
    return (
      <AppShell>
        <div className={styles.screen}>
          <ScanLines />
          <div className={styles.center}>
            <p className={styles.processingText}>Processing results<span className={styles.dots} /></p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.center}>
          <p className={styles.sysTag}>{copy.tag}</p>
          <h1 className={styles.title}>{copy.heading}</h1>
          <p className={styles.subtitle}>{copy.sub}</p>
          {context === 'return' && primaryPath && (
            <p className={styles.subtitle} style={{ color: '#7ec8e8', marginTop: -6 }}>
              Primary path detected: {PATH_LABELS[primaryPath]}.
            </p>
          )}

          <div className={styles.fields}>
            {activeTests.map((test, index) => (
              <div key={test.id} className={styles.field}>
                <div className={styles.fieldHeader}>
                  <span className={styles.fieldNum}>{index + 1}</span>
                  <div>
                    <p className={styles.fieldLabel}>{test.label}</p>
                    <p className={styles.fieldHint}>{test.hint}</p>
                  </div>
                  <span className={styles.fieldUnit}>{test.unit}</span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={getCalibrationInputMax(test.validationMode)}
                  inputMode="numeric"
                  placeholder={test.placeholder}
                  value={values[test.id]}
                  onChange={(event) => {
                    setInputError(null);
                    setValues((current) => ({ ...current, [test.id]: event.target.value }));
                  }}
                  className={styles.fieldInput}
                />
              </div>
            ))}
          </div>

          {inputError && (
            <p style={{ color: '#ff4466', fontSize: 11, lineHeight: 1.5, marginTop: -4, marginBottom: 12 }}>
              {inputError}
            </p>
          )}

          <button
            className={styles.cta}
            onClick={handleSubmit}
            disabled={!allFilled}
            style={!allFilled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
          >
            Submit results
            <div className={styles.shimmer} />
          </button>

          {context !== 'rank-up' && (
            <button className={styles.skipBtn} onClick={() => navigate('/home', { replace: true })}>
              Skip for now
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
