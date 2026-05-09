import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets, OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import type { RestType } from '../../domain/types';
import styles from './LogRestDayScreen.module.css';

const REST_OPTIONS: { type: RestType; title: string; desc: string; reward: string; rewardColor: string }[] = [
  { type: 'active-recovery', title: 'Active recovery', desc: 'Light stretching, walking, or mobility work. Faster fatigue drain + small XP.', reward: '+20 XP · Recovery speed ↑↑', rewardColor: '#7ec8e8' },
  { type: 'passive-rest', title: 'Passive rest', desc: 'No activity. Streak maintained. Normal fatigue drain.', reward: 'No XP · Recovery speed ↑', rewardColor: '#0d2a46' },
  { type: 'full-rest', title: 'Full rest day', desc: 'Intentional recovery. Fastest drain. Performance bonus on next session.', reward: 'No XP · Recovery speed ↑↑↑ · Bonus next session', rewardColor: '#0d2a46' },
];

export function LogRestDayScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [selected, setSelected] = useState<RestType>('active-recovery');
  const color = getRankTheme(readProgression().rank).c;

  const handleLog = async () => {
    await services.fatigue.logRestDay(userId, selected);
    navigate('/home');
  };

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.center}>
          <p className={styles.sysTag} style={{ color }}>// Log rest day</p>
          <h1 className={styles.title}>Log today's rest</h1>
          <p className={styles.subtitle}>Rest days are part of progression. The system rewards intentional recovery.</p>

          <div className={styles.options}>
            {REST_OPTIONS.map(opt => (
              <OrnateCard key={opt.type} accent={selected === opt.type ? opt.rewardColor : color}>
                <div
                  className={`${styles.option} ${selected === opt.type ? styles.optionSelected : ''}`}
                  style={{ background: 'transparent', border: 'none', padding: 0 }}
                  onClick={() => setSelected(opt.type)}
                >
                  <p className={styles.optionTitle}>{opt.title}</p>
                  <p className={styles.optionDesc}>{opt.desc}</p>
                  <p className={styles.optionReward} style={{ color: opt.rewardColor }}>{opt.reward}</p>
                </div>
              </OrnateCard>
            ))}
          </div>

          <button className={styles.cta} onClick={handleLog} style={{ borderColor: color, color }}>
            Log rest day
            <div className={styles.shimmer} />
          </button>
        </div>
      </div>
    </AppShell>
  );
}
