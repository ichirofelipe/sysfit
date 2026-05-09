import styles from './StatBar.module.css';

export interface StatBarProps {
  label: string;
  value: number;
  color?: string;
  num?: string;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function StatBar({
  label,
  value,
  color = 'var(--color-accent)',
  num,
}: StatBarProps) {
  const width = clampPercent(value);

  return (
    <div className={styles.row}>
      <span className={styles.label} style={{ color, opacity: 0.5 }}>
        {label}
      </span>

      <div className={styles.right}>
        <div className={styles.barWrap}>
          <div className={styles.barFill} style={{ width: `${width}%`, background: color }}>
            <span className={styles.barDot} style={{ background: color, boxShadow: `0 0 5px ${color}` }} />
          </div>
        </div>
        <span className={styles.num} style={{ color }}>
          {num ?? value.toString()}
        </span>
      </div>
    </div>
  );
}
