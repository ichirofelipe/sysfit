import type { Rank } from '../domain/types';

export const SKILL_CAPACITY: Record<Rank, number> = {
  E: 1, D: 2, C: 3, B: 4, A: 5, S: 5, SS: 6, SSS: 7, Monarch: 8,
};

export const MECHANICAL_SKILLS = [
  { id: 'iron-body', name: 'Iron Body', path: 'Strength', level: 1, tier: 'I', effect: '+12% Strength XP' },
  { id: 'steel-body', name: 'Steel Body', path: 'Strength', level: 5, tier: 'II', effect: '+18% Strength XP' },
  { id: 'titan-body', name: 'Titan Body', path: 'Strength', level: 12, tier: 'III', effect: '+25% Strength XP' },
  { id: 'quick-step', name: 'Quick Step', path: 'Speed', level: 1, tier: 'I', effect: '+12% Speed XP' },
  { id: 'velocity-boost', name: 'Velocity Boost', path: 'Speed', level: 6, tier: 'II', effect: '+18% Speed XP' },
  { id: 'ghost-step', name: 'Ghost Step', path: 'Speed', level: 13, tier: 'III', effect: '+25% Speed XP' },
  { id: 'endurance-core', name: 'Endurance Core', path: 'Stamina', level: 1, tier: 'I', effect: '+12% Stamina XP' },
  { id: 'second-wind', name: 'Second Wind', path: 'Stamina', level: 7, tier: 'II', effect: '+18% Stamina XP' },
  { id: 'iron-lungs', name: 'Iron Lungs', path: 'Stamina', level: 14, tier: 'III', effect: '+25% Stamina XP' },
  { id: 'streak-guard', name: 'Streak Guard', path: 'Discipline', level: 10, tier: 'I', effect: 'Keep your streak after a one-day gap' },
  { id: 'unbroken-will', name: 'Unbroken Will', path: 'Discipline', level: 20, tier: 'II', effect: '+15% XP at a 30-day streak' },
  { id: 'system-devotion', name: 'System Devotion', path: 'Discipline', level: 30, tier: 'III', effect: '+20% XP at a 60-day streak' },
] as const;
