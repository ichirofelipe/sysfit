import type { ReactNode, CSSProperties } from 'react';
import styles from './OrnateCard.module.css';

interface OrnateCardProps {
  children: ReactNode;
  accent?: string;
  style?: CSSProperties;
  className?: string;
  innerStyle?: CSSProperties;
}

export function OrnateCard({
  children,
  accent = '#00b8ff',
  style,
  className,
  innerStyle,
}: OrnateCardProps) {
  return (
    <div className={`${styles.card} ${className ?? ''}`} style={style}>
      <div className={styles.glowBorder} style={{ '--tone': accent } as CSSProperties} />
      <div className={styles.content} style={innerStyle}>{children}</div>
    </div>
  );
}
