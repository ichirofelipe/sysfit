import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import styles from './PopupContent.module.css';

interface TabsProps<T extends string> {
  label: string;
  options: readonly { id: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
}

export function PopupTabs<T extends string>({ label, options, value, onChange }: TabsProps<T>) {
  return <div role="group" aria-label={label} className={styles.tabs}>
    {options.map(({ id, label, icon: Icon }) => (
      <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
        {Icon && <Icon size={16} aria-hidden />}{label}
      </button>
    ))}
  </div>;
}

export function PopupEmpty({ icon: Icon, title, children, action }: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return <div className={styles.empty}>
    <div className={styles.emblem} aria-hidden>
      <svg width="210" height="94" viewBox="0 0 210 94" fill="none">
        <circle cx="105" cy="47" r="44" stroke="#6aaaff" strokeOpacity=".28" strokeDasharray="3 6"/>
        <path d="M56 47H13m141 0h43M67 23l-8 9H38m105 39 8-9h21" stroke="#357cc8" strokeOpacity=".55"/>
        <path d="M105 7l35 20v40l-35 20-35-20V27z" fill="#174695" stroke="#479dfb"/>
        <path d="M105 12l30 18v34l-30 18-30-18V30z" fill="#0c2148" stroke="#3778db"/>
        <path d="M70 38V27l10-6m50 52 10-6V56" stroke="#88f4ff" strokeWidth="2"/>
        <path d="M158 12l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM51 59l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5z" fill="#70e3ff"/>
        <path d="M42 14h5v5h-5zm126 60h4v4h-4z" fill="#438aff" />
      </svg>
      <Icon size={36} strokeWidth={1.8} />
    </div>
    <h3>{title}</h3>
    <p>{children}</p>
    {action && <div className={styles.action}>{action}</div>}
  </div>;
}
