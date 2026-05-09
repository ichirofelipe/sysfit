import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, CornerBrackets, FieldInput } from '../../components';
import { getCalibrationInputMax, validateCalibrationRawValue } from '../../lib/calibrationValidation';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './CalibrationActiveScreen.module.css';

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

type DeviceMotionPermissionCapable = {
  requestPermission?: () => Promise<string>;
};

export function StaminaHighKneesScreen() {
  const navigate = useNavigate();
  const addCalibrationInput = useOnboardingStore((state) => state.addCalibrationInput);

  const MAX_TIME = 180;
  const [phase, setPhase] = useState<'active' | 'input'>('active');
  const [elapsed, setElapsed] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [repCount, setRepCount] = useState(0);
  const [inputError, setInputError] = useState<string | null>(null);
  const repCountRef = useRef(0);

  useEffect(() => {
    repCountRef.current = repCount;
  }, [repCount]);

  const finalizeActivePhase = useCallback(() => {
    setInputValue(String(repCountRef.current));
    setPhase('input');
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;

    const interval = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= MAX_TIME) {
          setTimeout(() => finalizeActivePhase(), 0);
          return MAX_TIME;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [phase, finalizeActivePhase]);

  useEffect(() => {
    if (phase !== 'active' || typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') {
      return;
    }

    let lastPeak = 0;
    const THRESHOLD = 15;

    function handleMotion(event: DeviceMotionEvent) {
      const acc = event.accelerationIncludingGravity;
      if (!acc) return;

      const z = Math.abs(acc.z ?? 0);
      const now = Date.now();

      if (z > THRESHOLD && now - lastPeak > 300) {
        lastPeak = now;
        setRepCount((prev) => prev + 1);
      }
    }

    const permissionCapable = DeviceMotionEvent as unknown as DeviceMotionPermissionCapable;

    if (typeof permissionCapable.requestPermission === 'function') {
      permissionCapable
        .requestPermission()
        .then((result) => {
          if (result === 'granted') {
            window.addEventListener('devicemotion', handleMotion);
          }
        })
        .catch(() => {
          // Fall back silently to tap counting.
        });
    } else {
      window.addEventListener('devicemotion', handleMotion);
    }

    return () => {
      window.removeEventListener('devicemotion', handleMotion);
    };
  }, [phase]);

  function handleSubmit() {
    const raw = parseInt(inputValue, 10);
    const validationError = validateCalibrationRawValue(raw, 'high-knees-3min', 'Knee lifts counted');
    if (validationError) {
      setInputError(validationError);
      return;
    }
    addCalibrationInput({ testId: 'stamina', rawValue: raw, completedAt: new Date().toISOString() });
    navigate('/onboarding/results');
  }

  const remaining = MAX_TIME - elapsed;
  const color = '#ffc040';

  return (
    <AppShell>
      <div className={styles.screen}>
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <p className={styles.testTag} style={{ color }}>
            // High knees test
          </p>

          {phase === 'active' ? (
            <>
              <div className={styles.dataGrid}>
                <div className={styles.dataCol}>
                  <p className={styles.dataLabel}>CYCLES COUNTED</p>
                  <p className={styles.dataValue} style={{ color }}>
                    {repCount}
                  </p>
                </div>
                <div className={styles.dataColDivider} />
                <div className={styles.dataCol}>
                  <p className={styles.dataLabel}>REMAINING</p>
                  <p className={styles.dataValue} style={{ color }}>
                    {fmtTime(remaining)}
                  </p>
                </div>
              </div>

              <div className={styles.trackingPanel}>
                <div className={styles.trackingDot} style={{ background: color }} />
                <div>
                  <p className={styles.trackingTitle} style={{ color }}>
                    System - tracking active
                  </p>
                  <p className={styles.trackingMode}>
                    {typeof DeviceMotionEvent !== 'undefined'
                      ? 'Motion sensing active - tap to supplement'
                      : 'Motion sensing unavailable - tap to count'}
                  </p>
                </div>
              </div>

              <button
                className={styles.tapCountBtn}
                style={{ borderColor: `${color}70`, color }}
                onClick={() => setRepCount((prev) => prev + 1)}
              >
                <span className={styles.tapGlyph}>^</span>
                <span className={styles.tapText}>TAP - KNEE UP</span>
              </button>

              <button className={styles.endBtn} onClick={finalizeActivePhase}>
                Done - submit count
              </button>
            </>
          ) : (
            <div className={styles.inputPhase}>
              <p className={styles.inputPhaseTitle} style={{ color }}>
                Test complete
              </p>
              <p className={styles.inputPhaseSubtitle}>
                Confirm your final high-knee count.
              </p>
              <FieldInput
                label="Knee lifts counted"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  setInputError(null);
                }}
                type="number"
                max={getCalibrationInputMax('high-knees-3min')}
                placeholder="0"
              />
              {inputError && (
                <p style={{ color: '#ff4466', fontSize: 11, lineHeight: 1.5, marginTop: 8 }}>
                  {inputError}
                </p>
              )}
              <button className={styles.submitBtn} style={{ background: color, marginTop: 16 }} onClick={handleSubmit}>
                Submit &amp; continue {'->'}
              </button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
