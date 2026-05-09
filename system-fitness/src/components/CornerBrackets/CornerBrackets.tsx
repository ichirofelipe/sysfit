import { HUDCorner } from '../HUDCorner/HUDCorner';

interface CornerBracketsProps {
  color?: string;
}

export function CornerBrackets({ color = '#00b8ff' }: CornerBracketsProps) {
  return (
    <>
      <HUDCorner size={22} color={color} position="tl" />
      <HUDCorner size={22} color={color} position="tr" />
      <HUDCorner size={22} color={color} position="bl" />
      <HUDCorner size={22} color={color} position="br" />
    </>
  );
}
