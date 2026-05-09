import type { CSSProperties } from 'react';

interface HUDCornerProps {
  size?: number;
  color?: string;
  position?: 'tl' | 'tr' | 'bl' | 'br';
}

export function HUDCorner({ size = 28, color = '#00b8ff', position = 'tl' }: HUDCornerProps) {
  const isRight = position === 'tr' || position === 'br';
  const isBottom = position === 'bl' || position === 'br';
  const sx = isRight ? -1 : 1;
  const sy = isBottom ? -1 : 1;
  const posStyle: CSSProperties = {
    position: 'fixed',
    width: size,
    height: size,
    pointerEvents: 'none',
    zIndex: 20,
    ...(isRight ? { right: 0 } : { left: 0 }),
    ...(isBottom ? { bottom: 0 } : { top: 0 }),
  };
  return (
    <svg style={posStyle} viewBox="0 0 28 28">
      <g transform={`translate(${isRight ? 28 : 0},${isBottom ? 28 : 0}) scale(${sx},${sy})`}>
        {/* outer L */}
        <path d="M2 26 L2 5 Q2 2 5 2 L26 2" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="square" />
        {/* inner L */}
        <path d="M6 22 L6 8 Q6 6 8 6 L22 6" fill="none" stroke={color} strokeWidth="0.7" opacity="0.4" strokeLinecap="square" />
        {/* corner dot */}
        <rect x="1" y="1" width="3" height="3" fill={color} opacity="0.9" />
        {/* end tick horizontal */}
        <rect x="24" y="1" width="3" height="2" fill={color} opacity="0.5" />
        {/* end tick vertical */}
        <rect x="1" y="24" width="2" height="3" fill={color} opacity="0.5" />
      </g>
    </svg>
  );
}
