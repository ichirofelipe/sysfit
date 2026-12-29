import { useId } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import styles from './FieldInput.module.css';

interface FieldInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

interface FieldSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  children: React.ReactNode;
}

export function FieldInput({ label, id, ...rest }: FieldInputProps) {
  const generated = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id ?? generated} className={styles.label}>{label}</label>
      <input id={id ?? generated} className={styles.input} {...rest} />
    </div>
  );
}

export function FieldSelect({ label, children, id, ...rest }: FieldSelectProps) {
  const generated = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id ?? generated} className={styles.label}>{label}</label>
      <select id={id ?? generated} className={styles.select} {...rest}>
        {children}
      </select>
    </div>
  );
}
