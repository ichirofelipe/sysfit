import type { Rank } from '../../domain/types';
import styles from './RankBadge.module.css';

const rankColors: Record<Rank, string> = {
  E: 'var(--color-rank-e)',
  D: 'var(--color-rank-d)',
  C: 'var(--color-rank-c)',
  B: 'var(--color-rank-b)',
  A: 'var(--color-rank-a)',
  S: 'var(--color-rank-s)',
  SS: '#c8d0ff',
  SSS: '#c8d0ff',
  Monarch: '#000000',
};

interface RankBadgeProps {
  rank: Rank;
  size?: 'sm' | 'md' | 'lg';
}

export function RankBadge({ rank, size = 'md' }: RankBadgeProps) {
  return (
    <div
      className={`${styles.badge} ${styles[size]}`}
      style={{ color: rankColors[rank], borderColor: rankColors[rank] + '40' }}
    >
      {rank}
    </div>
  );
}
