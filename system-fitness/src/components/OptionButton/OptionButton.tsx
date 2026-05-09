import type { ReactNode } from 'react';
import styles from './OptionButton.module.css';

interface OptionButtonProps {
  selected?: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function OptionButton({ selected = false, onClick, children }: OptionButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.btn} ${selected ? styles.selected : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
