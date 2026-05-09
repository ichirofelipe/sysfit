import { useState, useEffect } from 'react';
import styles from './WeightLogModal.module.css';

interface LastWeight {
  weightKg: number;
  setCount: number;
}

interface WeightLogModalProps {
  exerciseName: string;
  setNumber: number;
  totalSets: number;
  lastWeight: LastWeight | null;
  onSave: (kg: number) => void;
  onSkip: () => void;
}

/** Generate quick-select weight options centered on the last-logged or a default value. */
function buildQuickOptions(lastWeight: LastWeight | null): number[] {
  const center = lastWeight?.weightKg ?? 10;
  const step = center >= 20 ? 5 : center >= 10 ? 2 : 1;
  return [
    Math.max(0.5, center - step * 2),
    Math.max(0.5, center - step),
    center,
    center + step,
    center + step * 2,
  ];
}

export function WeightLogModal({ exerciseName, setNumber, totalSets, lastWeight, onSave, onSkip }: WeightLogModalProps) {
  const quickOptions = buildQuickOptions(lastWeight);
  const [selected, setSelected] = useState<number>(lastWeight?.weightKg ?? quickOptions[2]);

  // Sync selected when last weight changes (new block starts)
  useEffect(() => {
    setSelected(lastWeight?.weightKg ?? quickOptions[2]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseName, lastWeight?.weightKg]);

  function handleQuickSelect(kg: number) {
    setSelected(kg);
  }

  function handleSameAsLast() {
    if (lastWeight) {
      onSave(lastWeight.weightKg);
    }
  }

  function handleLog() {
    onSave(selected);
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.backdrop} onClick={onSkip} />
      <div className={styles.sheet}>
        {/* Top accent line */}
        <div className={styles.topAccent} />

        {/* Drag handle */}
        <div className={styles.handle} />

        {/* Header */}
        <p className={styles.sysTag}>// Set complete — log weight</p>
        <h2 className={styles.heading}>How heavy did you go?</h2>
        <p className={styles.sub}>
          {exerciseName} · Set {setNumber} of {totalSets}.{' '}
          The system uses this to calibrate your next prescription.
        </p>

        {/* Weight display */}
        <div className={styles.weightDisplay}>
          <span className={styles.weightNumber}>{selected % 1 === 0 ? selected : selected.toFixed(1)}</span>
          <span className={styles.weightUnit}>kg per dumbbell</span>
        </div>

        {/* Quick-select pills */}
        {lastWeight && (
          <p className={styles.lastLoggedLabel}>
            Last logged: {lastWeight.weightKg % 1 === 0 ? lastWeight.weightKg : lastWeight.weightKg.toFixed(1)}kg{' '}
            &times; {lastWeight.setCount} sets
          </p>
        )}
        <div className={styles.quickRow}>
          <button
            key="bw"
            className={`${styles.quickBtn} ${selected === 0 ? styles.quickBtnActive : ''}`}
            onClick={() => handleQuickSelect(0)}
          >
            <span className={styles.quickVal} style={{ color: selected === 0 ? '#7ec8e8' : '#0d2a46' }}>
              BW
            </span>
            <span className={styles.quickKg} style={{ color: selected === 0 ? '#0d2a46' : '#0d2a46' }}>
              0 kg
            </span>
          </button>
          {quickOptions.map(kg => {
            const isActive = kg === selected;
            return (
              <button
                key={kg}
                className={`${styles.quickBtn} ${isActive ? styles.quickBtnActive : ''}`}
                onClick={() => handleQuickSelect(kg)}
              >
                <span className={styles.quickVal} style={{ color: isActive ? '#7ec8e8' : '#0d2a46' }}>
                  {kg % 1 === 0 ? kg : kg.toFixed(1)}
                </span>
                <span className={styles.quickKg} style={{ color: isActive ? '#0d2a46' : '#0d2a46' }}>kg</span>
              </button>
            );
          })}
        </div>

        {/* Custom increment / decrement row */}
        <div className={styles.adjustRow}>
          <button
            className={styles.adjustBtn}
            onClick={() => setSelected(v => Math.max(0.5, parseFloat((v - 0.5).toFixed(1))))}
          >
            − 0.5
          </button>
          <span className={styles.adjustCurrent}>
            {selected % 1 === 0 ? selected : selected.toFixed(1)} kg
          </span>
          <button
            className={styles.adjustBtn}
            onClick={() => setSelected(v => parseFloat((v + 0.5).toFixed(1)))}
          >
            + 0.5
          </button>
        </div>

        {/* Action buttons */}
        <div className={styles.actions}>
          {lastWeight ? (
            <button className={styles.sameBtn} onClick={handleSameAsLast}>
              Same as last time
            </button>
          ) : (
            <button className={styles.sameBtn} onClick={onSkip}>
              Skip
            </button>
          )}
          <button className={styles.logBtn} onClick={handleLog}>
            <span className={styles.shimmer} />
            {selected === 0 ? 'Log Bodyweight' : `Log ${selected % 1 === 0 ? selected : selected.toFixed(1)} kg`}
          </button>
        </div>
      </div>
    </div>
  );
}
