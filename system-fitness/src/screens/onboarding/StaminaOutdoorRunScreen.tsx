import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, FieldInput } from '../../components';
import { getCalibrationInputMax, validateCalibrationRawValue } from '../../lib/calibrationValidation';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './CalibrationActiveScreen.module.css';

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadius * c;
}

export function StaminaOutdoorRunScreen() {
  const navigate = useNavigate();
  const addCalibrationInput = useOnboardingStore((state) => state.addCalibrationInput);

  const MAX_TIME = 180;
  const hasGps = typeof navigator !== 'undefined' && !!navigator.geolocation;
  const [phase, setPhase] = useState<'active' | 'input'>('active');
  const meters = useRef(0);
  const trackingLost = useRef(!hasGps);
  const [elapsed, setElapsed] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [gpsUnavailable, setGpsUnavailable] = useState(!hasGps);
  const [inputError, setInputError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastPositionRef = useRef<{ lat: number; lng: number } | null>(null);

  const finalizeActivePhase = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    const nextValue = trackingLost.current ? 0 : meters.current;
    setInputValue(nextValue > 0 ? String(Math.round(nextValue)) : '');
    setPhase('input');
  }, []);

  useEffect(() => {
    if (phase !== 'active') return;

    const start = Date.now();
    const interval = setInterval(() => {
      const elapsed = Math.min(MAX_TIME, Math.floor((Date.now() - start) / 1000));
      setElapsed(elapsed);
      if (elapsed >= MAX_TIME) finalizeActivePhase();
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, finalizeActivePhase]);

  useEffect(() => {
    if (phase !== 'active' || !hasGps || gpsUnavailable) return;
    let live = true;
    function manualDistance() {
      if (!live) return;
      trackingLost.current = true;
      setGpsUnavailable(true);
    }

    try {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (position) => {
          if (!live || trackingLost.current) return;
          const next = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
          const prev = lastPositionRef.current;
          if (prev) {
            meters.current += haversineMeters(prev.lat, prev.lng, next.lat, next.lng);
            setDistanceMeters(meters.current);
          }
          lastPositionRef.current = next;
        },
        manualDistance,
        {
          enableHighAccuracy: true,
          maximumAge: 1000,
          timeout: 10000,
        },
      );
    } catch { manualDistance(); }

    return () => {
      live = false;
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [phase, hasGps, gpsUnavailable]);

  function handleSubmit() {
    const raw = inputValue.trim() ? Number(inputValue) : NaN;
    const validationError = validateCalibrationRawValue(raw, 'distance-3min', 'Distance covered');
    if (validationError) {
      setInputError(validationError);
      return;
    }
    addCalibrationInput({ testId: 'stamina', staminaTest: 'distance-3min', rawValue: raw, completedAt: new Date().toISOString() });
    navigate('/onboarding/results');
  }

  const remaining = MAX_TIME - elapsed;
  const color = '#ffc040';

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <p className={styles.testTag} style={{ color }}>
            // Outdoor run / walk
          </p>

          {phase === 'active' ? (
            <>
              <div className={styles.hexWrap}>
                <svg viewBox="0 0 170 170" className={styles.hexSvg}>
                  <polygon
                    points="85,8 152,46 152,124 85,162 18,124 18,46"
                    fill="#0d0c22"
                    stroke={color}
                    strokeWidth="2"
                  />
                </svg>
                <div className={styles.hexTimer}>
                  <p className={styles.timerNumber} style={{ color }}>
                    {fmtTime(remaining)}
                  </p>
                  <p className={styles.timerLabel}>remaining</p>
                </div>
              </div>

              <div className={styles.counterBlock}>
                <p className={styles.counterValue} style={{ color }}>
                  {gpsUnavailable ? '—' : Math.round(distanceMeters)}
                </p>
                <p className={styles.counterLabel}>{gpsUnavailable ? 'MANUAL DISTANCE' : 'METERS TRACKED'}</p>
              </div>

              <div className={styles.infoPanel}>
                <p className={styles.infoPanelName} style={{ color }}>
                  Outdoor run
                </p>
                <p className={styles.infoPanelInstruction}>
                  {gpsUnavailable ? 'GPS unavailable. The timer is still running. Enter your distance when you finish.' : 'Walk or run at your own pace for 3 minutes.'}
                </p>
              </div>
              <button className={styles.submitBtn} onClick={finalizeActivePhase}>Finish and enter distance</button>
            </>
          ) : (
            <div className={styles.inputPhase}>
              <p className={styles.inputPhaseTitle} style={{ color }}>
                Test complete
              </p>
              <p className={styles.inputPhaseSubtitle}>
                {gpsUnavailable
                  ? 'GPS unavailable - enter distance manually.'
                  : 'Confirm the distance you covered.'}
              </p>
              <FieldInput
                label="Distance covered (meters)"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  setInputError(null);
                }}
                type="number"
                max={getCalibrationInputMax('distance-3min')}
                placeholder="0"
              />
              {inputError && (
                <p style={{ color: '#ff4466', fontSize: 12, lineHeight: 1.5, marginTop: 8 }}>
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
