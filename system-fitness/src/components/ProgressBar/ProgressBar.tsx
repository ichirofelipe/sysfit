import styles from './ProgressBar.module.css';

interface ProgressBarProps {
  value: number; // 0 to 1
  color?: string;
  height?: number;
  shimmer?: boolean;
}

export function ProgressBar({
  value,
  color = 'var(--color-accent)',
  height = 4,
  shimmer = false,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div
      className={`${styles.track} ${shimmer ? styles.shimmer : ''}`}
      style={{ height }}
    >
      <div
        className={styles.fill}
        style={{
          width: `${clamped * 100}%`,
          background: color,
        }}
      />
    </div>
  );
}
