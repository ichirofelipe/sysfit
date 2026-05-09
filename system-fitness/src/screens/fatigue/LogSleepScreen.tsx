import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets, OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { computeSleepModifier, readProgression } from '../../services/sessionPersistence';
import { activeSensorRepository } from '../../services/sensorRepository';
import { logSupabaseSleepSession } from '../../services/supabaseFatigue';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './LogSleepScreen.module.css';

interface SleepOption {
  label: string;
  sublabel: string;
  hours: number;
  modifier: number;
  note: string;
  accentColor: string;
}

const SLEEP_OPTIONS: SleepOption[] = [
  {
    label: 'Under 5 hours',
    sublabel: 'Poor sleep',
    hours: 4,
    modifier: 0.5,
    note: 'Recovery speed halved. Fatigue drains significantly slower.',
    accentColor: '#ff7a20',
  },
  {
    label: '5 – 6 hours',
    sublabel: 'Below optimal',
    hours: 5.5,
    modifier: 1.0,
    note: 'Normal recovery rate. No penalty, no bonus.',
    accentColor: '#ffc040',
  },
  {
    label: '7 – 9 hours',
    sublabel: 'Optimal sleep',
    hours: 8,
    modifier: 1.3,
    note: 'Best recovery modifier. Fatigue drains 30% faster today.',
    accentColor: '#00ff88',
  },
  {
    label: 'Over 9 hours',
    sublabel: 'Extra rest',
    hours: 10,
    modifier: 1.0,
    note: 'Normal recovery rate. Irregular schedule — consider a consistent routine.',
    accentColor: '#0d2a46',
  },
];

function modifierLabel(mod: number): string {
  if (mod > 1) return `+${Math.round((mod - 1) * 100)}% faster recovery`;
  if (mod < 1) return `${Math.round((1 - mod) * 100)}% slower recovery`;
  return 'Normal recovery speed';
}

export function LogSleepScreen() {
  const userId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [selected, setSelected] = useState<SleepOption>(SLEEP_OPTIONS[2]); // default: optimal
  const [deviceSleepDetected, setDeviceSleepDetected] = useState(false);
  const [saving, setSaving] = useState(false);
  const color = getRankTheme(readProgression().rank).c;

  useEffect(() => {
    let cancelled = false;

    activeSensorRepository.getLastNightSleep().then((session) => {
      if (cancelled || !session) return;
      const hours = session.durationMinutes / 60;
      const matched =
        SLEEP_OPTIONS.find((opt) => {
          if (opt.hours < 5) return hours < 5;
          if (opt.hours <= 6) return hours >= 5 && hours < 7;
          if (opt.hours <= 8) return hours >= 7 && hours <= 9;
          return hours > 9;
        }) ?? SLEEP_OPTIONS[2];
      setSelected(matched);
      setDeviceSleepDetected(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Re-derive modifier using the canonical function for consistency
  const effectiveMod = computeSleepModifier({ hoursSlept: selected.hours, loggedAt: new Date().toISOString() });

  const handleLog = async () => {
    setSaving(true);
    try {
      await logSupabaseSleepSession(userId, selected.hours);
      navigate('/fatigue');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color }}>// Fatigue system</p>
          <h1 className={styles.title}>Log last night's sleep</h1>
          <p className={styles.subtitle}>
            Sleep quality directly affects how fast your fatigue recovers. The system applies
            a recovery modifier based on tonight's rest.
          </p>

          {deviceSleepDetected && (
            <p className={styles.subtitle} style={{ color: '#00ff88', marginTop: -6, marginBottom: 16 }}>
              // Data from connected device - tap to override
            </p>
          )}

          <div className={styles.options}>
            {SLEEP_OPTIONS.map((opt) => {
              const isSelected = selected.label === opt.label;
              return (
                <OrnateCard key={opt.label} accent={isSelected ? opt.accentColor : color}>
                  <div
                    className={`${styles.option} ${isSelected ? styles.optionSelected : ''}`}
                    style={{ background: 'transparent', border: 'none', padding: 0 }}
                    onClick={() => setSelected(opt)}
                  >
                    <div className={styles.optionTop}>
                      <div>
                        <p className={styles.optionTitle} style={isSelected ? { color: opt.accentColor } : undefined}>
                          {opt.label}
                        </p>
                        <p className={styles.optionSublabel}>{opt.sublabel}</p>
                      </div>
                      {isSelected && (
                        <span className={styles.modBadge} style={{ color: opt.accentColor, borderColor: `${opt.accentColor}40` }}>
                          {modifierLabel(opt.modifier)}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <p className={styles.optionNote} style={{ color: `${opt.accentColor}cc` }}>
                        {opt.note}
                      </p>
                    )}
                  </div>
                </OrnateCard>
              );
            })}
          </div>

          {/* Preview row */}
          <div className={styles.previewRow}>
            <span className={styles.previewLabel}>Today's recovery modifier</span>
            <span
              className={styles.previewValue}
              style={{ color: effectiveMod >= 1.3 ? '#00ff88' : effectiveMod >= 1.0 ? '#ffc040' : '#ff7a20' }}
            >
              ×{effectiveMod.toFixed(1)}
            </span>
          </div>

          <button className={styles.cta} onClick={() => void handleLog()} style={{ borderColor: color, color }} disabled={saving}>
            {saving ? 'Logging...' : 'Log sleep'}
            <div className={styles.shimmer} />
          </button>

          <button className={styles.skipBtn} onClick={() => navigate('/fatigue')} style={{ borderColor: `${color}35`, color }}>
            Skip
          </button>
        </div>
      </div>
    </AppShell>
  );
}
