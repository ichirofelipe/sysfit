import type { ReactNode } from 'react';
import styles from './SystemMessage.module.css';

interface SystemMessageProps {
  variant?: 'info' | 'alert' | 'unlock';
  tag?: string;
  children: ReactNode;
}

export function SystemMessage({ variant = 'info', tag, children }: SystemMessageProps) {
  const variantClass = variant !== 'info' ? styles[variant] : '';
  return (
    <div className={`${styles.message} ${variantClass}`}>
      {tag && <span className={styles.tag}>{tag}</span>}
      {children}
    </div>
  );
}
