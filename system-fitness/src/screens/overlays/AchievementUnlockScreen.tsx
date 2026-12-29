import { Popup } from '../../components/Popup/Popup';
import controls from '../../components/Popup/Controls.module.css';
import { Trophy } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import type { AchievementUnlock } from '../../domain/types';
import styles from './Overlays.module.css';

export function AchievementUnlockScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [achievement, setAchievement] = useState<AchievementUnlock | null>(null);

  useEffect(() => {
    services.systemOverlay.getLatestAchievement(userId).then(setAchievement);
  }, [userId]);

  if (!achievement) return null;

  const close = () => navigate('/profile', { replace: true });
  return (
    <Popup title={achievement.skillName} eyebrow="Hidden skill unlocked" icon={<Trophy color="#ffcd66" />}
      onClose={close} footer={<button className={controls.primary} onClick={() => navigate('/skills')}>View skill tree</button>}>
      <p className={controls.description}>{achievement.description}</p>
      <div className={styles.effect}>
        <span>{achievement.effect}</span>
        <strong>{achievement.effectValue}</strong>
      </div>
    </Popup>
  );
}
