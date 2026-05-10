import { useEffect, useState } from 'react';
import type { Rank } from '../../domain/types';
import { RankSigil } from '../RankSigil/RankSigil';
import styles from './HunterIdentityBadge.module.css';

export interface HunterIdentityBadgeProps {
  rank: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  size?: number;
  animated?: boolean;
  alt?: string;
}

export function HunterIdentityBadge({
  rank,
  avatarUrl,
  displayMode = 'rank',
  size = 34,
  animated = false,
  alt = 'Hunter avatar',
}: HunterIdentityBadgeProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const shouldShowAvatar = displayMode === 'avatar' && Boolean(avatarUrl) && !imageFailed;

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  if (!shouldShowAvatar) {
    return <RankSigil rank={rank} size={size} animated={animated} />;
  }

  return (
    <span className={styles.wrap} style={{ width: size, height: size }}>
      <img
        className={styles.avatar}
        src={avatarUrl}
        alt={alt}
        onError={() => setImageFailed(true)}
      />
    </span>
  );
}
