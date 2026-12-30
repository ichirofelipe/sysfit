import * as icons from './skillIcons';

export const SKILL_ICON_MAP: Record<string, React.FC<{ color?: string; size?: number }>> = {
  // Strength path
  'iron-body':       icons.IronBodyIcon,
  'steel-body':      icons.SteelBodyIcon,
  'titan-body':      icons.TitanBodyIcon,
  // Speed path
  'quick-step':      icons.QuickStepIcon,
  'velocity-boost':  icons.VelocityBoostIcon,
  'ghost-step':      icons.GhostStepIcon,
  // Stamina path
  'endurance-core':  icons.EnduranceCoreIcon,
  'second-wind':     icons.SecondWindIcon,
  'iron-lungs':      icons.IronLungsIcon,
  // Discipline path
  'unbroken-will':   icons.UnbrokenWillIcon,
  'system-devotion': icons.SystemDevotionIcon,
  'streak-guard':    icons.AbsoluteFocusIcon,
  // Identity skills
  'stealth':         icons.StealthIcon,
  'analyst':         icons.AnalystIcon,
  'iron-specialist': icons.IronSpecialistIcon,
  'endurance-monk':  icons.EnduranceMonkIcon,
  'wanderer':        icons.WandererIcon,
  'phantom':         icons.PhantomIcon,
};
