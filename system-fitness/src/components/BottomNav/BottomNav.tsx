import { useNavigate, useLocation } from 'react-router-dom';
import styles from './BottomNav.module.css';

interface BottomNavProps {
  rankColor?: string;
  accentColor?: string;
}

const tabs = [
  {
    label: 'Home',
    path: '/home',
    icon: (color: string) => (
      <svg viewBox="0 0 18 18" fill="none">
        <rect x="2" y="2" width="6" height="6" rx="1" stroke={color} strokeWidth="1.3" />
        <rect x="10" y="2" width="6" height="6" rx="1" stroke={color} strokeWidth="1.3" />
        <rect x="2" y="10" width="6" height="6" rx="1" stroke={color} strokeWidth="1.3" />
        <rect x="10" y="10" width="6" height="6" rx="1" stroke={color} strokeWidth="1.3" />
      </svg>
    ),
  },
  {
    label: 'Missions',
    path: '/missions',
    icon: (color: string) => (
      <svg viewBox="0 0 18 18" fill="none">
        <rect x="2" y="4" width="14" height="2" rx="0.5" stroke={color} strokeWidth="1.2" />
        <rect x="2" y="8" width="10" height="2" rx="0.5" stroke={color} strokeWidth="1.2" />
        <rect x="2" y="12" width="12" height="2" rx="0.5" stroke={color} strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    label: 'Profile',
    path: '/profile',
    icon: (color: string) => (
      <svg viewBox="0 0 18 18" fill="none">
        <circle cx="9" cy="7" r="3.5" stroke={color} strokeWidth="1.3" />
        <path d="M2 17c0-3.3 3.1-6 7-6s7 2.7 7 6" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    label: 'Store',
    path: '/store',
    icon: (color: string) => (
      <svg viewBox="0 0 18 18" fill="none">
        <path d="M3 5.5h12l-1 9.5H4L3 5.5Z" stroke={color} strokeWidth="1.2" />
        <path d="M6 6V4.7C6 3.2 7.3 2 9 2s3 1.2 3 2.7V6" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    ),
  },
];

export function BottomNav({ rankColor, accentColor }: BottomNavProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const activeColor = accentColor ?? rankColor ?? 'var(--color-accent)';

  return (
    <nav className={styles.nav}>
      <div
        className={styles.topGlow}
        style={{ background: `linear-gradient(90deg, transparent, ${activeColor}40, transparent)` }}
      />
      {tabs.map((tab) => {
        const isActive = location.pathname.startsWith(tab.path);
        const color = isActive ? activeColor : 'var(--color-text-3)';
        return (
          <button
            key={tab.path}
            className={`${styles.item} ${isActive ? styles.active : ''}`}
            onClick={() => navigate(tab.path)}
          >
            {isActive && (
              <span
                className={styles.activeIndicator}
                style={{ background: activeColor, boxShadow: `0 0 8px ${activeColor}` }}
              />
            )}
            {tab.icon(color)}
            <span className={styles.label} style={{ color }}>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
