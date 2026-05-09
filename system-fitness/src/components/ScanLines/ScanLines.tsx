interface ScanLinesProps {
  color?: string;
  opacity?: number;
}

export function ScanLines({ color = '0,184,255', opacity = 0.015 }: ScanLinesProps) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 1,
        background: `repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(${color},${opacity}) 3px, rgba(${color},${opacity}) 4px)`,
      }}
    />
  );
}
