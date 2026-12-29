import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import styles from './Popup.module.css';

type PopupProps = {
  title: string;
  eyebrow?: string;
  artwork?: string;
  icon?: ReactNode;
  closeLabel?: string;
  bodyClassName?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

export function Popup({ title, eyebrow, artwork, icon, closeLabel = 'Close dialog', bodyClassName = '', onClose, children, footer }: PopupProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
    // Mobile keyboards can shrink the visible area without resizing the layout viewport.
    const viewport = window.visualViewport;
    function fitViewport() {
      const height = viewport?.scale === 1 ? viewport.height : window.innerHeight;
      dialog.toggleAttribute('data-short', height <= 420);
      if (!viewport || viewport.scale !== 1) return;
      dialog.style.setProperty('--visible-height', viewport.height + 'px');
      dialog.style.setProperty('--visible-top', viewport.offsetTop + 'px');
    }
    fitViewport();
    window.addEventListener('resize', fitViewport);
    viewport?.addEventListener('resize', fitViewport);
    viewport?.addEventListener('scroll', fitViewport);
    return () => {
      window.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('scroll', fitViewport);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      className={styles.popup}
      ref={ref}
      aria-labelledby={heading}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className={styles.frame}>
        <header className={artwork ? styles.illustrated : styles.header}>
          {artwork && <img src={artwork} alt="" />}
          {icon && <span aria-hidden className={styles.icon}>{icon}</span>}
          <div className={styles.heading}>
            {eyebrow && <span>{eyebrow}</span>}
            <h2 id={heading}>{title}</h2>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label={closeLabel}>
            <X size={20} aria-hidden />
          </button>
        </header>
        <div className={styles.body + ' ' + bodyClassName}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </dialog>
  );
}
