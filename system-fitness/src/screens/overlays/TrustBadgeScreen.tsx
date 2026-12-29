import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, TrustBadge } from '../../components';
import { readTrustBadge, writeTrustBadge } from '../../services/sessionPersistence';
import type { TrustBadgeTier } from '../../domain/types';
import styles from './TrustBadgeScreen.module.css';

const TIER_COLORS: Record<TrustBadgeTier, string> = {
  none:   '#91abcb',
  bronze: '#C8762A',
  silver: '#A0A0C0',
  gold:   '#DAA520',
};

const TIER_LABELS: Record<TrustBadgeTier, string> = {
  none:   'Unverified',
  bronze: 'Tracked Hunter',
  silver: 'Motion and location',
  gold:   'All sensors selected',
};

const TIER_DESCS: Record<TrustBadgeTier, string> = {
  none:   'No sensors active. Sessions are self-reported only.',
  bronze: 'Motion sensors or GPS active. Rep patterns and location tracked during sessions.',
  silver: 'Motion and location selected.',
  gold:   'Watch data depends on device support and permissions.',
};

/** Derive tier from individual permission toggles — mirrors writeTrustBadge logic */
function deriveTier(motion: boolean, gps: boolean, watch: boolean): TrustBadgeTier {
  if (watch && motion && gps) return 'gold';
  if (motion && gps) return 'silver';
  if (motion || gps) return 'bronze';
  return 'none';
}

interface ToggleCardProps {
  title: string;
  desc: string;
  reward: string;
  enabled: boolean;
  onToggle: () => void;
  accentColor: string;
}

function ToggleCard({ title, desc, reward, enabled, onToggle, accentColor }: ToggleCardProps) {
  return (
    <div
      className={`${styles.toggleCard} ${enabled ? styles.toggleCardOn : ''}`}
      style={enabled ? { borderColor: `${accentColor}60` } : undefined}
      onClick={onToggle}
    >
      <div className={styles.toggleBody}>
        <p className={styles.toggleTitle} style={enabled ? { color: accentColor } : undefined}>
          {title}
        </p>
        <p className={styles.toggleDesc}>{desc}</p>
        <p className={styles.toggleReward} style={enabled ? { color: `${accentColor}99` } : undefined}>
          {reward}
        </p>
      </div>
      <div className={`${styles.toggleSwitch} ${enabled ? styles.toggleSwitchOn : ''}`}
        style={enabled ? { background: accentColor } : undefined}>
        <div className={styles.toggleKnob} />
      </div>
    </div>
  );
}

export function TrustBadgeScreen() {
  const navigate = useNavigate();
  const initial = readTrustBadge();

  const [motion, setMotion] = useState(initial.motionSensorsEnabled);
  const [gps, setGps] = useState(initial.gpsEnabled);
  const [watch, setWatch] = useState(initial.smartwatchConnected);

  const tier = deriveTier(motion, gps, watch);
  const color = TIER_COLORS[tier];

  const toggle = (key: 'motion' | 'gps' | 'watch') => {
    const next = {
      motionSensorsEnabled: key === 'motion' ? !motion : motion,
      gpsEnabled: key === 'gps' ? !gps : gps,
      smartwatchConnected: key === 'watch' ? !watch : watch,
    };
    writeTrustBadge(next);
    if (key === 'motion') setMotion(m => !m);
    else if (key === 'gps') setGps(g => !g);
    else setWatch(w => !w);
  };

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <p className={styles.sysTag}>TRUST VERIFICATION SYSTEM</p>
          <h1 className={styles.title}>Training sensors</h1>
          <p className={styles.subtitle}>
            These preferences control optional training features. Rank exams use separate camera checks.
          </p>

          {/* Live badge visual */}
          <div className={styles.badgeWrap}>
            <TrustBadge tier={tier} size="full" />
            <p className={styles.tierLabel} style={{ color }}>{TIER_LABELS[tier]}</p>
            <p className={styles.tierDesc}>{TIER_DESCS[tier]}</p>
          </div>

          {/* Permission toggles */}
          <div className={styles.toggleList}>
            <ToggleCard
              title="Motion sensors"
              desc="Accelerometer tracks rep patterns during sessions. No camera — device motion only."
              reward="Enables: Bronze tier"
              enabled={motion}
              onToggle={() => toggle('motion')}
              accentColor={TIER_COLORS.bronze}
            />
            <ToggleCard
              title="GPS location"
              desc="Active only during cardio sessions. Verifies outdoor run/walk distance and pace."
              reward="Enables: Bronze tier · Silver (with motion sensors)"
              enabled={gps}
              onToggle={() => toggle('gps')}
              accentColor={TIER_COLORS.silver}
            />
            <ToggleCard
              title="Smartwatch"
              desc="Connects via HealthKit or Wear OS. Heart rate + automatic rep count from wrist acceleration."
              reward="Enables: Gold tier (requires motion + GPS)"
              enabled={watch}
              onToggle={() => toggle('watch')}
              accentColor={TIER_COLORS.gold}
            />
          </div>

          <button
            className={styles.doneBtn}
            style={{ background: color === TIER_COLORS.none ? '#00b8ff' : color }}
            onClick={() => navigate(-1)}
          >
            <span className={styles.shimmer} />
            Done
          </button>

          <p className={styles.note}>
            For a camera trial, the server scores joint angles and timestamps. Video stays on your device.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
