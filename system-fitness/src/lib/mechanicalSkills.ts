import type { Rank } from '../domain/types';
import {statLabels,type GearStats} from './dungeon';

export const SKILL_CAPACITY: Record<Rank, number> = {
  E: 1, D: 2, C: 3, B: 4, A: 5, S: 5, SS: 6, SSS: 7, Monarch: 8,
};

// Phase 86 applies these bonuses at gate entry. The database tests check
// every skill against this preview, including unlocked identities.
export const gatePerks:Record<string,Partial<GearStats>>={
  'iron-body':{attack:2},
  'steel-body':{guard:5},
  'titan-body':{attack:4},
  'quick-step':{speed:4},
  'velocity-boost':{agility:8},
  'ghost-step':{speed:8},
  'endurance-core':{hp:15},
  'second-wind':{hp:10,guard:3},
  'iron-lungs':{hp:30},
  'streak-guard':{guard:4},
  'unbroken-will':{attack:3},
  'system-devotion':{hp:20,speed:6},
  'stealth':{agility:5},
  'analyst':{agility:10},
  'iron-specialist':{attack:3,guard:2},
  'endurance-monk':{hp:20,guard:3},
  'wanderer':{hp:8,speed:3},
  'phantom':{agility:5,speed:5},
};

export function skillStats(equipped:string[]) {
  const total:GearStats={attack:0,hp:0,agility:0,speed:0,guard:0};
  for(const id of new Set(equipped)){
    for(const key of Object.keys(total) as (keyof GearStats)[])total[key]+=gatePerks[id]?.[key]??0;
  }
  return total;
}

export function describePerks(stats:Partial<GearStats>){
  return (Object.keys(statLabels) as (keyof GearStats)[]).filter(key=>stats[key])
    .map(key=>'+'+stats[key]+(key==='guard'?'% ':' ')+statLabels[key]).join(' · ');
}

const paths = [
  { id: 'iron-body', name: 'Iron Body', path: 'Strength', level: 1, tier: 'I', xp: 12 },
  { id: 'steel-body', name: 'Steel Body', path: 'Strength', level: 5, tier: 'II', xp: 18 },
  { id: 'titan-body', name: 'Titan Body', path: 'Strength', level: 12, tier: 'III', xp: 25 },
  { id: 'quick-step', name: 'Quick Step', path: 'Speed', level: 1, tier: 'I', xp: 12 },
  { id: 'velocity-boost', name: 'Velocity Boost', path: 'Speed', level: 6, tier: 'II', xp: 18 },
  { id: 'ghost-step', name: 'Ghost Step', path: 'Speed', level: 13, tier: 'III', xp: 25 },
  { id: 'endurance-core', name: 'Endurance Core', path: 'Stamina', level: 1, tier: 'I', xp: 12 },
  { id: 'second-wind', name: 'Second Wind', path: 'Stamina', level: 7, tier: 'II', xp: 18 },
  { id: 'iron-lungs', name: 'Iron Lungs', path: 'Stamina', level: 14, tier: 'III', xp: 25 },
  { id: 'streak-guard', name: 'Streak Guard', path: 'Discipline', level: 10, tier: 'I', effect: 'Protect your streak across a one-day gap' },
  { id: 'unbroken-will', name: 'Unbroken Will', path: 'Discipline', level: 20, tier: 'II', effect: '+15% XP at a 30-day streak' },
  { id: 'system-devotion', name: 'System Devotion', path: 'Discipline', level: 30, tier: 'III', effect: '+20% XP at a 60-day streak' },
] as const;

export const MECHANICAL_SKILLS=paths.map(skill=>({
  ...skill,
  effect:'xp' in skill?'+'+skill.xp+'% '+skill.path+' XP · +5% other workouts':skill.effect,
}));
