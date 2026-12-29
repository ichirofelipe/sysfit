import { useId } from 'react';
import { SKILL_ICON_MAP } from '../../lib/skillIconMap';
import styles from './SkillBadge.module.css';

interface SkillBadgeProps {
  skillId: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  locked?: boolean;
  equipped?: boolean;
}

export function SkillBadge({
  skillId,
  color = '#00b8ff',
  size = 'md',
  locked = false,
  equipped = false,
}: SkillBadgeProps) {
  // Unique pattern ID per instance — prevents SVG <defs> collisions on shared pages
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');

  const IconComponent = SKILL_ICON_MAP[skillId] ?? null;

  // Color calculations
  const iconColor = locked ? '#0d2a46' : equipped ? color : `${color}CC`;
  const strokeOpacity = locked ? 0.2 : 0.6;
  const strokeWidth  = equipped ? 2 : 1.5;

  return (
    <div className={`${styles.root} ${styles[size]}`}>
      <svg
        className={styles.svg}
        viewBox="0 0 52 60"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={`hatch-${uid}`}
            patternUnits="userSpaceOnUse"
            width="6"
            height="6"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="0.8" />
          </pattern>
        </defs>

        {/* Outer dashed ring */}
        <polygon
          points="26,1 51,14.5 51,45.5 26,59 1,45.5 1,14.5"
          stroke={color}
          strokeWidth="0.8"
          strokeDasharray="4 3"
          opacity="0.25"
        />

        {/* Main hex body */}
        <polygon
          points="26,4 49,17 49,43 26,56 3,43 3,17"
          fill="#050e1a"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeOpacity={strokeOpacity}
        />
        {/* Hatch fill overlay */}
        <polygon
          points="26,4 49,17 49,43 26,56 3,43 3,17"
          fill={`url(#hatch-${uid})`}
          opacity="0.15"
        />

        {/* Inner detail ring */}
        <polygon
          points="26,10 43,20 43,40 26,50 9,40 9,20"
          stroke={color}
          strokeWidth="0.6"
          opacity="0.2"
        />

        {/* Centered inner icon — 26×26 icon centered horizontally and vertically in the 52×60 body */}
        {IconComponent && (
          <g transform="translate(13, 17)">
            <IconComponent color={iconColor} size={26} />
          </g>
        )}

        {/* Equipped indicator dot */}
        {equipped && <circle cx="47" cy="47" r="3" fill={color} />}
      </svg>

      {/* Locked padlock overlay */}
      {locked && (
        <div className={styles.lockOverlay}>
          <svg width="14" height="16" viewBox="0 0 14 16" fill="none">
            <rect x="2" y="7" width="10" height="9" rx="1.5" stroke="#0d2a46" strokeWidth="1" />
            <path d="M4 7V5a3 3 0 0 1 6 0v2" stroke="#0d2a46" strokeWidth="1" />
          </svg>
        </div>
      )}
    </div>
  );
}
