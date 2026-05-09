import styles from './FocusBadge.module.css';

interface FocusBadgeProps {
  focus: string;
  archetype: string;
  color?: string;
}

export function FocusBadge({ focus, color = '#00b8ff' }: FocusBadgeProps) {
  return (
    <span
      className={styles.badge}
      style={{ borderColor: `${color}40` }}
    >
      <span className={styles.dot} style={{ background: color }} />
      <span className={styles.label} style={{ color }}>{focus}</span>
    </span>
  );
}
