import { useState } from 'react';
import { Dumbbell, Minus, Plus } from 'lucide-react';
import { Popup } from '../Popup/Popup';
import controls from '../Popup/Controls.module.css';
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

function buildQuickOptions(center: number) {
  const step = center >= 20 ? 5 : center >= 10 ? 2 : 1;
  const first = center > step * 2 ? center - step * 2 : center % step || step;
  return [0, ...Array.from({ length: 5 }, (_, i) => first + i * step)];
}

export function WeightLogModal({ exerciseName, setNumber, totalSets, lastWeight, onSave, onSkip }: WeightLogModalProps) {
  const initial = lastWeight?.weightKg ?? 10;
  const [selected, setSelected] = useState(initial);

  return (
    <Popup title="How heavy did you go?" icon={<Dumbbell size={24} />} onClose={onSkip} closeLabel="Skip weight log"
      footer={<div className={controls.actions}>
        {lastWeight
          ? <button className={controls.secondary} onClick={() => onSave(lastWeight.weightKg)}>Same as last time</button>
          : <button className={controls.secondary} onClick={onSkip}>Skip</button>}
        <button className={controls.primary} onClick={() => onSave(selected)}>
          {selected ? 'Log ' + selected + ' kg' : 'Log bodyweight'}
        </button>
      </div>}>
      <p className={controls.description}><strong>{exerciseName}</strong> · Set {setNumber} of {totalSets}</p>
      <p className={controls.description}>Use kg per dumbbell or total load for a bar or machine. Saved with this workout.</p>
      <div className={controls.counter}>
        <button disabled={!selected} aria-label="Decrease by 0.5 kg" onClick={() => setSelected(v => Math.max(0, v - 0.5))}>
          <Minus size={22} />
        </button>
        <div aria-live="polite">
          <strong>{selected}</strong>
          <small>{selected ? 'kg' : 'Bodyweight'}</small>
        </div>
        <button disabled={selected>=9999} aria-label="Increase by 0.5 kg" onClick={() => setSelected(v => Math.min(9999,v+0.5))}><Plus size={22} /></button>
      </div>
      <div className={controls.presets}>
        {buildQuickOptions(initial).filter(kg=>kg<=9999).map(kg => (
          <button key={kg} aria-pressed={kg === selected} onClick={() => setSelected(kg)}>
            {kg ? kg + ' kg' : 'BW'}
          </button>
        ))}
      </div>
      {lastWeight && <p className={styles.last}>Last logged · {lastWeight.weightKg} kg · Set {lastWeight.setCount}</p>}
    </Popup>
  );
}
