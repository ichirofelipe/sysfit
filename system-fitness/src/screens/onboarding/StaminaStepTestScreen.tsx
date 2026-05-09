import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, ScanLines } from '../../components';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './CalibrationActiveScreen.module.css';

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

const RPE_OPTIONS = [
  { value: 1, label: 'Very easy' },
  { value: 2, label: 'Easy' },
  { value: 3, label: 'Moderate' },
  { value: 4, label: 'Hard' },
  { value: 5, label: 'Very hard' },
];

export function StaminaStepTestScreen() {
  const navigate = useNavigate();
  const addCalibrationInput = useOnboardingStore(s => s.addCalibrationInput);

  const MAX_TIME = 180; // 3 minutes
  const [phase, setPhase] = useState<'active' | 'input'>('active');
  const [elapsed, setElapsed] = useState(0);
  const [rpe, setRpe] = useState(3);

  useEffect(() => {
    if (phase !== 'active') return;
    const interval = setInterval(() => {
      setElapsed(prev => {
        const next = prev + 1;
        if (next >= MAX_TIME) {
          setPhase('input');
          return MAX_TIME;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [phase]);

  function handleSubmit() {
    // Convert RPE to a raw stamina value: RPE 1→80, 2→65, 3→50, 4→35, 5→20
    const rpeToRaw = { 1: 80, 2: 65, 3: 50, 4: 35, 5: 20 };
    const raw = rpeToRaw[rpe as keyof typeof rpeToRaw] ?? 50;
    addCalibrationInput({ testId: 'stamina', rawValue: raw, completedAt: new Date().toISOString() });
    navigate('/onboarding/results');
  }

  const remaining = MAX_TIME - elapsed;
  const color = '#ffc040';

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color={color} />
      <div className={styles.content}>
        <p className={styles.sysTag} style={{ color }}>// Step test</p>

        {phase === 'active' ? (
          <>
            <div className={styles.timerWrap}>
              <svg viewBox="0 0 54 54" className={styles.hexTimerSvg}>
                <polygon points="27,2 50,15 50,39 27,52 4,39 4,15"
                  fill="#0d0c22" stroke={color} strokeWidth="1.5" />
                <text x="27" y="29" fill={color}
                  fontSize="14" textAnchor="middle" dominantBaseline="central"
                  fontFamily="var(--font-mono)">
                  {fmtTime(remaining)}
                </text>
              </svg>
            </div>
            <p className={styles.instruction} style={{ color: '#7ec8e8', textAlign: 'center', marginBottom: 16 }}>
              Step up and down on a single stair at a steady pace for 3 minutes.
            </p>
            <p style={{ fontSize: 9, color, fontFamily: 'var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', textAlign: 'center', marginBottom: 8 }}>
              // Rate effort (1–5)
            </p>
            <div style={{ display: 'flex', gap: 6 }}>
              {RPE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setRpe(opt.value)}
                  style={{
                    flex: 1, padding: '10px 4px', borderRadius: 6,
                    background: rpe === opt.value ? `${color}18` : 'transparent',
                    border: `0.5px solid ${rpe === opt.value ? color : '#0d2a46'}`,
                    color: rpe === opt.value ? '#7ec8e8' : 'var(--color-text-muted)',
                    fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font-mono)',
                  }}
                >
                  {opt.value}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className={styles.inputTitle} style={{ color, marginBottom: 12 }}>Rate your effort</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {RPE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setRpe(opt.value)}
                  style={{
                    padding: '10px 14px',
                    border: `1px solid ${rpe === opt.value ? color : '#0d2a46'}`,
                    borderRadius: 6,
                    background: rpe === opt.value ? `${color}12` : '#050e1a',
                    color: rpe === opt.value ? '#7ec8e8' : '#0d2a46',
                    fontSize: 13,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {opt.value}. {opt.label}
                </button>
              ))}
            </div>
            <button className={styles.submitBtn} style={{ background: color }}
              onClick={handleSubmit}>
              Submit &amp; continue →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
