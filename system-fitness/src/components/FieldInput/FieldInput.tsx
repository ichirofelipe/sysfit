import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import styles from './FieldInput.module.css';

interface FieldInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

interface FieldSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  children: React.ReactNode;
}

export function FieldInput({ label, ...rest }: FieldInputProps) {
  return (
    <div className={styles.field}>
      <label className={styles.label}>{label}</label>
      <input className={styles.input} {...rest} />
    </div>
  );
}

export function FieldSelect({ label, children, ...rest }: FieldSelectProps) {
  return (
    <div className={styles.field}>
      <label className={styles.label}>{label}</label>
      <select className={styles.select} {...rest}>
        {children}
      </select>
    </div>
  );
}
