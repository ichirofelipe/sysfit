import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ScanLines, CornerBrackets, OrnateCard } from '../../components';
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

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color="#00b8ff" />
        <div className={styles.achieveOverlay}>
          <div className={styles.achieveBackdrop}>
            <div className={`${styles.achieveSheet} ${styles.achieveSheetAnim}`}>
              <div className={styles.achieveCenter}>
                <p className={styles.sysTag} style={{ color: '#00b8ff' }}>// Hidden skill unlocked</p>
                <svg viewBox="0 0 64 64" className={styles.achieveIcon}>
                  <circle cx="32" cy="32" r="28" fill="#050e1a" stroke="#00b8ff" strokeWidth="1.5" />
                  <circle cx="32" cy="32" r="20" fill="none" stroke="#0d2a46" strokeWidth="0.5" />
                  <path d="M22 32 L27 24 L32 34 L37 24 L43 32" fill="none" stroke="#7ec8e8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="32" cy="32" r="5" fill="#00b8ff" opacity="0.4" />
                </svg>
                <p className={styles.achieveSkillName}>{achievement.skillName}</p>
                <h2 className={styles.achieveTitle}>Hidden skill unlocked</h2>
                <p className={styles.achieveDesc}>{achievement.description}</p>
              </div>

              <OrnateCard accent="#00b8ff">
                <div className={styles.achieveEffectCard} style={{ background: 'transparent', border: 'none', marginBottom: 0, padding: 0 }}>
                  <div>
                    <p className={styles.achieveEffectLabel}>Effect</p>
                    <p className={styles.achieveEffectDesc}>{achievement.effect}</p>
                  </div>
                  <span className={styles.achieveEffectValue}>{achievement.effectValue}</span>
                </div>
              </OrnateCard>

              <button className={styles.cta}>
                Equip skill
                <div className={styles.shimmer} />
              </button>
              <button className={styles.achieveSecondary} onClick={() => navigate('/skills')}>View skill tree</button>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
