// ──────────────────────────────────────────────
// System Fitness — Skill Icon Library
// All icons render in a 26×26 viewBox space.
// Props: color (default 'currentColor'), size (default 26).
// These are inner emblems only — wrap with SkillBadge for the hex frame.
// ──────────────────────────────────────────────

interface IconProps {
  color?: string;
  size?: number;
}

// ── Strength Path ────────────────────────────────────────────────────────────

export function IronBodyIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Bar */}
      <rect x="7" y="11" width="12" height="4" rx="1.5" stroke={color} strokeWidth="1.2" />
      {/* Left plate */}
      <rect x="4.5" y="9" width="3.5" height="8" rx="1.5" stroke={color} strokeWidth="1.2" />
      {/* Right plate */}
      <rect x="18" y="9" width="3.5" height="8" rx="1.5" stroke={color} strokeWidth="1.2" />
      {/* Left collar */}
      <rect x="3" y="10.5" width="2.5" height="5" rx="1" fill={color} />
      {/* Right collar */}
      <rect x="20.5" y="10.5" width="2.5" height="5" rx="1" fill={color} />
    </svg>
  );
}

export function SteelBodyIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M8 9 L13 7 L18 9 L18 19 Q13 22 8 19Z" stroke={color} strokeWidth="1.2" />
      <line x1="13" y1="7" x2="13" y2="22" stroke={color} strokeWidth="0.6" strokeDasharray="2 2" opacity="0.5" />
      <line x1="8" y1="14" x2="18" y2="14" stroke={color} strokeWidth="0.6" opacity="0.5" />
    </svg>
  );
}

export function TitanBodyIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M9 20 L13 8 L17 20Z" stroke={color} strokeWidth="1.2" />
      <line x1="11" y1="22" x2="15" y2="22" stroke={color} strokeWidth="0.8" />
      <polygon points="13,2 14.5,4 13,6 11.5,4" fill={color} opacity="0.8" />
      <polygon points="13,24 14.5,22 13,20 11.5,22" fill={color} opacity="0.8" />
    </svg>
  );
}

// ── Speed Path ───────────────────────────────────────────────────────────────

export function QuickStepIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M16 4 L10 14 L14 14 L8 22 L17 11 L13 11Z" fill={color} opacity="0.8" />
    </svg>
  );
}

export function VelocityBoostIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M14 4 L8 13 L12 13 L6 22 L15 11 L11 11Z" fill={color} opacity="0.5" />
      <path d="M17 4 L11 13 L15 13 L9 22 L18 11 L14 11Z" fill={color} opacity="0.85" />
    </svg>
  );
}

export function GhostStepIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <ellipse cx="9" cy="17" rx="3" ry="1.5" fill={color} opacity="0.3" />
      <ellipse cx="17" cy="13" rx="3" ry="1.5" fill={color} opacity="0.7" />
    </svg>
  );
}

// ── Stamina Path ─────────────────────────────────────────────────────────────

export function EnduranceCoreIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Left lung */}
      <path d="M7 17 Q6 10 10 9 Q12.5 8.5 13 11 L13 18 Q10 20 7 18Z" stroke={color} strokeWidth="1.2" />
      {/* Right lung */}
      <path d="M19 17 Q20 10 16 9 Q13.5 8.5 13 11 L13 18 Q16 20 19 18Z" stroke={color} strokeWidth="1.2" />
      {/* Left pulse */}
      <path d="M8.5 14 Q9.5 12 10.5 14 Q11.5 16 12.5 14" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
      {/* Right pulse */}
      <path d="M13.5 14 Q14.5 12 15.5 14 Q16.5 16 17.5 14" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

export function SecondWindIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M5 16 Q9.5 9 13 16 Q16.5 23 21 16" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7 19 Q10.5 13 13 19 Q15.5 25 19 19" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <path d="M9 21.5 Q11 17 13 21.5" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.35" />
    </svg>
  );
}

export function IronLungsIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Left lung */}
      <path d="M6 18 Q5.5 9 9.5 8 Q12 7.5 12.5 11 L12.5 20 Q9 22 6 20Z" stroke={color} strokeWidth="1.2" />
      {/* Right lung */}
      <path d="M20 18 Q20.5 9 16.5 8 Q14 7.5 13.5 11 L13.5 20 Q17 22 20 20Z" stroke={color} strokeWidth="1.2" />
      {/* Left ribs */}
      <line x1="7" y1="12" x2="12.5" y2="12" stroke={color} strokeWidth="0.6" />
      <line x1="7" y1="15" x2="12.5" y2="15" stroke={color} strokeWidth="0.6" />
      <line x1="7" y1="18" x2="12.5" y2="18" stroke={color} strokeWidth="0.6" />
      {/* Right ribs */}
      <line x1="13.5" y1="12" x2="20" y2="12" stroke={color} strokeWidth="0.6" />
      <line x1="13.5" y1="15" x2="20" y2="15" stroke={color} strokeWidth="0.6" />
      <line x1="13.5" y1="18" x2="20" y2="18" stroke={color} strokeWidth="0.6" />
      {/* Center bridges */}
      <line x1="12.5" y1="11" x2="13.5" y2="11" stroke={color} strokeWidth="1" strokeLinecap="round" />
      <line x1="12.5" y1="20" x2="13.5" y2="20" stroke={color} strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

// ── Discipline Path ───────────────────────────────────────────────────────────

export function UnbrokenWillIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path d="M6 13 L10 17 L19 8" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SystemDevotionIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <path
        d="M13 4 L14.8 9.4H20.6l-4.8 3.6 1.8 5.4-4.6-3.4-4.6 3.4 1.8-5.4-4.8-3.6h5.8Z"
        fill={color}
        opacity="0.7"
      />
    </svg>
  );
}

export function AbsoluteFocusIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      <circle cx="13" cy="13" r="8" stroke={color} strokeWidth="1" />
      <line x1="13" y1="5" x2="13" y2="8" stroke={color} strokeWidth="1.2" />
      <line x1="13" y1="18" x2="13" y2="21" stroke={color} strokeWidth="1.2" />
      <line x1="5" y1="13" x2="8" y2="13" stroke={color} strokeWidth="1.2" />
      <line x1="18" y1="13" x2="21" y2="13" stroke={color} strokeWidth="1.2" />
      <circle cx="13" cy="13" r="2" fill={color} />
    </svg>
  );
}

// ── Identity Skills ───────────────────────────────────────────────────────────

export function StealthIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Eye shape */}
      <ellipse cx="13" cy="13" rx="9" ry="6" stroke={color} strokeWidth="1" opacity="0.5" />
      <ellipse cx="13" cy="13" rx="6" ry="4" stroke={color} strokeWidth="0.7" opacity="0.4" />
      <circle cx="13" cy="13" r="2.5" stroke={color} strokeWidth="1" />
      <circle cx="13" cy="13" r="1" fill={color} opacity="0.4" />
      {/* Strike shadow (render first, behind) */}
      <line x1="5" y1="5.5" x2="21" y2="20.5" stroke="rgba(0,0,0,0.6)" strokeWidth="2.5" strokeLinecap="round" />
      {/* Strike line (foreground) */}
      <line x1="5" y1="5" x2="21" y2="20" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function AnalystIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Chart frame */}
      <rect x="4" y="8" width="18" height="12" rx="1" stroke={color} strokeWidth="0.8" opacity="0.5" />
      {/* Ascending bars */}
      <rect x="6" y="17" width="2.5" height="3" fill={color} opacity="0.3" />
      <rect x="9.5" y="15" width="2.5" height="5" fill={color} opacity="0.5" />
      <rect x="13" y="12" width="2.5" height="8" fill={color} opacity="0.8" />
      <rect x="16.5" y="10" width="2.5" height="10" fill={color} opacity="0.6" />
      {/* Axis baseline */}
      <line x1="4" y1="20" x2="22" y2="20" stroke={color} strokeWidth="0.7" />
      {/* Magnifying glass */}
      <circle cx="19" cy="9" r="3.5" stroke={color} strokeWidth="1.2" />
      <line x1="21" y1="11" x2="23.5" y2="13.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IronSpecialistIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Dumbbell (same as IronBodyIcon) */}
      <rect x="7" y="11" width="12" height="4" rx="1.5" stroke={color} strokeWidth="1.2" />
      <rect x="4.5" y="9" width="3.5" height="8" rx="1.5" stroke={color} strokeWidth="1.2" />
      <rect x="18" y="9" width="3.5" height="8" rx="1.5" stroke={color} strokeWidth="1.2" />
      <rect x="3" y="10.5" width="2.5" height="5" rx="1" fill={color} />
      <rect x="20.5" y="10.5" width="2.5" height="5" rx="1" fill={color} />
      {/* Star overlay above bar */}
      <path
        d="M13 3 L13.8 5.5 L16.5 5.5 L14.4 7 L15.2 9.5 L13 8 L10.8 9.5 L11.6 7 L9.5 5.5 L12.2 5.5Z"
        fill={color}
        opacity="0.8"
      />
    </svg>
  );
}

export function EnduranceMonkIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Simplified lungs (lighter) */}
      <path d="M7 17 Q6 10 10 9 Q12.5 8.5 13 11 L13 18 Q10 20 7 18Z" stroke={color} strokeWidth="0.9" opacity="0.7" />
      <path d="M19 17 Q20 10 16 9 Q13.5 8.5 13 11 L13 18 Q16 20 19 18Z" stroke={color} strokeWidth="0.9" opacity="0.7" />
      {/* Radiant lines (cardinal) */}
      <line x1="13" y1="2" x2="13" y2="5" stroke={color} strokeWidth="0.8" opacity="0.5" />
      <line x1="13" y1="21" x2="13" y2="24" stroke={color} strokeWidth="0.8" opacity="0.5" />
      <line x1="2" y1="13" x2="5" y2="13" stroke={color} strokeWidth="0.8" opacity="0.5" />
      <line x1="21" y1="13" x2="24" y2="13" stroke={color} strokeWidth="0.8" opacity="0.5" />
    </svg>
  );
}

export function PhantomIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Eye shape (base from StealthIcon) */}
      <ellipse cx="13" cy="13" rx="9" ry="6" stroke={color} strokeWidth="1" opacity="0.3" />
      <circle cx="13" cy="13" r="2.5" stroke={color} strokeWidth="1" opacity="0.3" />
      {/* Strike line */}
      <line x1="5" y1="5" x2="21" y2="20" stroke={color} strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
      {/* Moon overlay — crescent */}
      <path d="M16 4 A7 7 0 1 0 16 22 A5 5 0 1 1 16 4Z" fill={color} opacity="0.7" />
    </svg>
  );
}

export function WandererIcon({ color = 'currentColor', size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {/* Compass circles */}
      <circle cx="13" cy="13" r="9" stroke={color} strokeWidth="1.5" />
      <circle cx="13" cy="13" r="6" stroke={color} strokeWidth="0.6" opacity="0.5" />
      {/* Cardinal ticks */}
      <line x1="13" y1="4" x2="13" y2="7" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="13" y1="19" x2="13" y2="22" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.4" />
      <line x1="4" y1="13" x2="7" y2="13" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.4" />
      <line x1="19" y1="13" x2="22" y2="13" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.4" />
      {/* North needle (filled) */}
      <path d="M13 8 L14.5 13 L13 12 L11.5 13Z" fill={color} />
      {/* South needle (dim) */}
      <path d="M13 18 L14.5 13 L13 14 L11.5 13Z" fill={color} opacity="0.3" />
      {/* Center dot */}
      <circle cx="13" cy="13" r="1.5" fill={color} />
      {/* Trail dots */}
      <circle cx="8" cy="9" r="1" fill={color} opacity="0.5" />
      <circle cx="17" cy="10" r="0.8" fill={color} opacity="0.3" />
    </svg>
  );
}

// ── Lookup Map ────────────────────────────────────────────────────────────────

export const SKILL_ICON_MAP: Record<string, React.FC<{ color?: string; size?: number }>> = {
  // Strength path
  'iron-body':       IronBodyIcon,
  'steel-body':      SteelBodyIcon,
  'titan-body':      TitanBodyIcon,
  // Speed path
  'quick-step':      QuickStepIcon,
  'velocity-boost':  VelocityBoostIcon,
  'ghost-step':      GhostStepIcon,
  // Stamina path
  'endurance-core':  EnduranceCoreIcon,
  'second-wind':     SecondWindIcon,
  'iron-lungs':      IronLungsIcon,
  // Discipline path
  'unbroken-will':   UnbrokenWillIcon,
  'system-devotion': SystemDevotionIcon,
  'absolute-focus':  AbsoluteFocusIcon,
  // Identity skills
  'stealth':         StealthIcon,
  'analyst':         AnalystIcon,
  'iron-specialist': IronSpecialistIcon,
  'endurance-monk':  EnduranceMonkIcon,
  'wanderer':        WandererIcon,
  'phantom':         PhantomIcon,
};
