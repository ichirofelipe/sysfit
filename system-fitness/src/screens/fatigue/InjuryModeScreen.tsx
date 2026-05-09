import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import type { InjuryArea } from '../../domain/types';
import styles from './InjuryModeScreen.module.css';

const AREAS: { id: InjuryArea; title: string; desc: string }[] = [
  { id: 'upper-body', title: 'Upper body', desc: 'Shoulder, arm, chest' },
  { id: 'lower-body', title: 'Lower body', desc: 'Knee, ankle, hip' },
  { id: 'core-back', title: 'Core / back', desc: 'Spine, abs' },
  { id: 'general-fatigue', title: 'General fatigue', desc: 'Overtraining' },
];

const EFFECTS = [
  { text: 'Upper body calibration — postponed', color: '#F0997B' },
  { text: 'Strength missions → cardio alternatives', color: '#F0997B' },
  { text: 'Rank exam gates remain until recovered', color: '#F0997B' },
  { text: 'Rank progress continues at reduced rate', color: '#ffc040' },
];

export function InjuryModeScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [selected, setSelected] = useState<InjuryArea>('upper-body');

  const handleConfirm = async () => {
    await services.fatigue.reportInjury(userId, selected);
    navigate('/home');
  };

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color="#2a1000" />
        <div className={styles.content}>
          <p className={styles.sysTag}>// Injury mode</p>
          <h1 className={styles.title}>Report an injury</h1>
          <p className={styles.subtitle}>The system adjusts your missions. Rank progress slows — it does not stop.</p>

          <p className={styles.areaLabel}>Select affected area</p>
          <div className={styles.areaGrid}>
            {AREAS.map(area => (
              <div
                key={area.id}
                className={`${styles.areaCard} ${selected === area.id ? styles.areaCardSelected : ''}`}
                onClick={() => setSelected(area.id)}
              >
                <svg viewBox="0 0 30 30" className={styles.areaIcon} style={{ fill: 'none', stroke: selected === area.id ? '#ff7a20' : '#0d2a46', strokeWidth: 1.2, strokeLinecap: 'round' }}>
                  <circle cx="15" cy="7" r="4" />
                  <path d="M10 28 L10 17 Q15 13 20 17 L20 28" />
                </svg>
                <p className={styles.areaTitle} style={{ color: selected === area.id ? '#F0997B' : '#091828' }}>{area.title}</p>
                <p className={styles.areaDesc}>{area.desc}</p>
              </div>
            ))}
          </div>

          <div className={styles.effectsCard}>
            <p className={styles.effectsTag}>System effects</p>
            <div className={styles.effectsList}>
              {EFFECTS.map((e, i) => (
                <p key={i} className={styles.effectItem} style={{ color: e.color }}>{e.text}</p>
              ))}
            </div>
          </div>

          <button className={styles.ctaDanger} onClick={handleConfirm}>
            Confirm injury mode
            <div className={styles.shimmer} />
          </button>
          <button className={styles.cancelBtn} onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </div>
    </AppShell>
  );
}
