import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets, TrustBadge } from '../../components';
import { readTrustBadge, writeTrustBadge } from '../../services/sessionPersistence';
import type { TrustBadgeTier } from '../../domain/types';
import styles from './TrustBadgeScreen.module.css';

const TIER_COLORS: Record<TrustBadgeTier, string> = {
  none:   '#0d2a46',
  bronze: '#C8762A',
  silver: '#A0A0C0',
  gold:   '#DAA520',
};

const TIER_LABELS: Record<TrustBadgeTier, string> = {
  none:   'Unverified',
  bronze: 'Tracked Hunter',
  silver: 'Verified Hunter',
  gold:   'Elite Verified',
};

const TIER_DESCS: Record<TrustBadgeTier, string> = {
  none:   'No sensors active. Sessions are self-reported only.',
  bronze: 'Motion sensors or GPS active. Rep patterns and location tracked during sessions.',
  silver: 'GPS + motion sensors active. Full movement verification enabled.',
  gold:   'Smartwatch connected. Real-time biometric and rep-count verification active.',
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
        <ScanLines />
        <CornerBrackets color={color} />

        <div className={styles.content}>
          <p className={styles.sysTag}>// TRUST VERIFICATION SYSTEM</p>
          <h1 className={styles.title}>Data trust badge</h1>
          <p className={styles.subtitle}>
            Enable sensors to verify your training data. Higher trust tiers unlock rank exams
            and reduce false-positive flags on logged weight and rep data.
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

          {/* Tier requirement table */}
          <div className={styles.tierTable}>
            <p className={styles.tierTableLabel}>// Rank exam requirements</p>
            {(
              [
                { tier: 'none'   as TrustBadgeTier, req: 'No sensors needed', gates: 'E→D · D→C' },
                { tier: 'bronze' as TrustBadgeTier, req: 'Motion sensors OR GPS', gates: 'C→B' },
                { tier: 'silver' as TrustBadgeTier, req: 'Motion sensors AND GPS', gates: 'B→A · A→S' },
                { tier: 'gold'   as TrustBadgeTier, req: 'All three sensors', gates: 'S→SS' },
              ] as const
            ).map(row => (
              <div
                key={row.tier}
                className={`${styles.tierRow} ${tier === row.tier ? styles.tierRowActive : ''}`}
                style={tier === row.tier ? { borderColor: `${TIER_COLORS[row.tier]}50` } : undefined}
              >
                <span className={styles.tierRowName} style={{ color: TIER_COLORS[row.tier] }}>
                  {TIER_LABELS[row.tier]}
                </span>
                <span className={styles.tierRowReq}>{row.req}</span>
                <span className={styles.tierRowGates}>{row.gates}</span>
              </div>
            ))}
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
            Sensor data is processed on-device only. No biometric data leaves your phone.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
