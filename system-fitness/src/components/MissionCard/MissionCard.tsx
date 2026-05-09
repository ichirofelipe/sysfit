import type { MissionSummary } from '../../domain/types';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import styles from './MissionCard.module.css';

interface MissionCardProps {
  mission: MissionSummary;
}

export function MissionCard({ mission }: MissionCardProps) {
  return (
    <div className={styles.card}>
      <div className={styles.tag}>{mission.type}</div>
      <div className={styles.title}>{mission.title}</div>
      <ProgressBar value={mission.progress} height={2} />
      <div className={styles.footer}>
        <span>{Math.round(mission.progress * 100)}%</span>
        <span>+{mission.xpReward} XP</span>
      </div>
    </div>
  );
}
