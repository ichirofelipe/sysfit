import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Health } from '@capgo/capacitor-health';
import { AppShell } from '../../components';
import { readTrustBadge,writeTrustBadge } from '../../services/sessionPersistence';
import styles from './Overlays.module.css';

const PERMISSIONS = [
  {
    title: 'Health data',
    desc: 'Sleep quality, heart rate, and external workouts from Health Connect. Powers recovery scoring and session validation.',
    borderColor: '#ff3a5c',
    iconColor: '#ff3a5c',
  },
  {
    title: 'Motion sensors',
    desc: 'Used for rep counting during strength sessions. Accelerometer only — no camera.',
    borderColor: '#00b8ff',
    iconColor: '#7ec8e8',
  },
  {
    title: 'GPS location',
    desc: 'Use location to measure distance when tracking a run.',
    borderColor: '#00ff88',
    iconColor: '#00ff88',
  },

];

export function PermissionsScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  // returnTo is set when navigating here from ProfileScreen re-grant flow.
  // Falls back to /onboarding/mission for the normal first-run onboarding path.
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo ?? '/onboarding/mission';
  const [chosen,setChosen]=useState<number[]>([]);
  const [requesting, setRequesting] = useState(false);

  async function handleGrantAccess() {
    setRequesting(true);

    const existing=readTrustBadge();
    let gpsGranted = false;
    let motionGranted = false;
    let healthGranted = false;

    try {
      // 1. Health Connect (Android) / HealthKit (iOS)
      //    healthGranted = true if at least one read type was authorized.
      //    This maps to smartwatchConnected in the TrustBadge because Health Connect
      //    data primarily comes from wearables (Garmin, Fitbit, Samsung Watch, etc.)
      if (chosen.includes(0) && Capacitor.isNativePlatform()) {
        try {
          const { available } = await Health.isAvailable();
          if (available) {
            const status = await Health.requestAuthorization({
              read: ['sleep', 'heartRate', 'workouts', 'steps', 'distance', 'calories'],
            });
            healthGranted = status.readAuthorized.length > 0;
          }
        } catch { /* Health Connect not installed or user denied */ }
      }

      // 2. Geolocation — success callback means granted, error callback means denied
      if (chosen.includes(2) && 'geolocation' in navigator) {
        await new Promise<void>(resolve => {
          navigator.geolocation.getCurrentPosition(
            () => { gpsGranted = true; resolve(); },
            () => resolve(), // denied or unavailable — gpsGranted stays false
            { timeout: 8000, maximumAge: 0 },
          );
        });
      }

      // 3. Motion sensors
      //    iOS 13+: requires DeviceMotionEvent.requestPermission(), check return value
      //    Android native: DeviceMotion works without explicit permission, treat as granted
      //    Web browser: not a native platform, stays false
      const DevMotion = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<PermissionState>;
      };
      if (chosen.includes(1) && typeof DevMotion?.requestPermission === 'function') {
        // iOS path
        try {
          const result = await DevMotion.requestPermission();
          motionGranted = result === 'granted';
        } catch { /* denied */ }
      } else if (chosen.includes(1) && Capacitor.isNativePlatform()) {
        // Android path — motion sensors are always accessible on native Android
        motionGranted = true;
      }

      // Persist the TrustBadge.
      //    writeTrustBadge() automatically derives the tier from the three booleans:
      //    none → bronze (motion OR gps) → silver (motion AND gps) → gold (+ smartwatch)
      writeTrustBadge({
        motionSensorsEnabled: chosen.includes(1)?motionGranted:existing.motionSensorsEnabled,
        gpsEnabled: chosen.includes(2)?gpsGranted:existing.gpsEnabled,
        smartwatchConnected: chosen.includes(0)?healthGranted:existing.smartwatchConnected,
      });

    } finally {
      // Navigate to the correct destination:
      // - /onboarding/mission  → first-run flow (default)
      // - /home                → re-grant from ProfileScreen
      navigate(returnTo);
    }
  }

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color: '#00b8ff' }}>Optional setup</p>
          <h1 className={styles.title}>Enable system sensors</h1>
          <p className={styles.subtitle}>
            You can train manually. Choose the features you want to connect. Arena asks for the camera separately before an exam.
          </p>

          <div className={styles.permList}>
            {PERMISSIONS.map((perm, i) => (
              <div key={i} className={styles.permCard} style={{ border: `0.5px solid ${perm.borderColor}` }}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className={styles.permIcon}
                  style={{ stroke: perm.iconColor, strokeWidth: 1.2, strokeLinecap: 'round' }}>
                  <circle cx="10" cy="10" r="7" />
                  {i === 0 && <path d="M7 10 Q10 6 13 10 Q10 14 7 10" />}
                  {i === 1 && <><line x1="10" y1="6" x2="10" y2="10" /><line x1="10" y1="10" x2="13" y2="13" /></>}
                  {i === 2 && <><circle cx="10" cy="10" r="3" /><circle cx="10" cy="10" r="7" strokeDasharray="2 2" /></>}
                </svg>
                <div>
                  <label className={styles.permTitle}><input type="checkbox" checked={chosen.includes(i)} disabled={requesting} onChange={()=>setChosen(old=>old.includes(i)?old.filter(n=>n!==i):[...old,i])}/> {perm.title}</label>
                  <p className={styles.permDesc}>{perm.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <button
            className={styles.cta}
            onClick={handleGrantAccess}
            disabled={requesting || !chosen.length}
            style={requesting ? { opacity: 0.7, cursor: 'not-allowed' } : undefined}
          >
            {requesting ? '// Requesting access...' : 'Connect selected features'}
            <div className={styles.shimmer} />
          </button>
          <button type="button" disabled={requesting} className={styles.permNote} onClick={() => navigate(returnTo)}>
            Skip for now
          </button>
          <p className={styles.permNote}>You can adjust permissions anytime in device settings.</p>
        </div>
      </div>
    </AppShell>
  );
}
