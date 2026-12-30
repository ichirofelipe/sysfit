import { NavLink } from 'react-router-dom';
import { Swords, UserRound, ScanLine, Newspaper, AudioLines } from 'lucide-react';
import styles from './BottomNav.module.css';

const tabs = [
  ['News','/feed',Newspaper], ['Voice Rooms','/rooms',AudioLines],
  ['Assessment','/recalibration',ScanLine], ['Arena','/arena',Swords],
  ['Profile','/profile',UserRound],
] as const;

export function BottomNav({ inline }: { inline?: boolean; rankColor?: string; accentColor?: string }) {
  return (
    <nav className={`${styles.nav} ${inline ? styles.inline : ''}`} aria-label="Primary">
      {tabs.map(([label, path, Icon]) => (
        <NavLink key={path} to={path} className={({ isActive }) => isActive ? styles.active : ''}>
          <Icon size={21} strokeWidth={1.85} aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
