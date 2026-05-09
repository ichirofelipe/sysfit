import type { ReactNode } from 'react';
import styles from './AppShell.module.css';

interface AppShellProps {
  children: ReactNode;
  bottomNav?: ReactNode;
}

export function AppShell({ children, bottomNav }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <div className={`${styles.content} ${bottomNav ? styles.contentWithNav : ''}`}>
        {children}
      </div>
      {bottomNav}
    </div>
  );
}
