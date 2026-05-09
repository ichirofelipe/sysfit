import styles from './MentorBadge.module.css';

interface MentorBadgeProps {
  size?: 'sm' | 'md';
  color?: string;
}

const SIZE_MAP = {
  sm: 24,
  md: 36,
} as const;

export function MentorBadge({
  size = 'sm',
  color = '#ffc040',
}: MentorBadgeProps) {
  const px = SIZE_MAP[size];
  return (
    <span className={`${styles.root} ${styles[size]}`} style={{ color }} aria-label="Mentor badge">
      <svg
        className={styles.svg}
        width={px}
        height={px}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <polygon
          points="18,2 31,9 31,25 18,34 5,25 5,9"
          fill="#050e1a"
          stroke={color}
          strokeWidth="1.4"
          strokeOpacity="0.8"
        />
        <polygon
          points="18,6 27,11 27,23 18,29 9,23 9,11"
          fill="none"
          stroke={color}
          strokeWidth="0.8"
          strokeOpacity="0.3"
        />
        <path
          d="M11 13.5C11 12.7 11.7 12 12.5 12H18V24H12.5C11.7 24 11 23.3 11 22.5V13.5Z"
          fill={`${color}18`}
          stroke={color}
          strokeWidth="1.1"
        />
        <path
          d="M18 12H23.5C24.3 12 25 12.7 25 13.5V22.5C25 23.3 24.3 24 23.5 24H18V12Z"
          fill={`${color}12`}
          stroke={color}
          strokeWidth="1.1"
        />
        <path
          d="M14 16.5H16"
          stroke={color}
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M20 16.5H22"
          stroke={color}
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M18 7L22 11L18 15L14 11L18 7Z"
          fill={color}
          opacity="0.85"
        />
      </svg>
    </span>
  );
}
