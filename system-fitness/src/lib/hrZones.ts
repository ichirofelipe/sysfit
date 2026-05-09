export interface HRZone {
  label: 'Rest' | 'Warm-up' | 'Cardio' | 'Peak';
  min: number;
  max: number;
  color: string;
  desc: string;
}

export const HR_ZONES: HRZone[] = [
  { label: 'Rest', min: 0, max: 99, color: '#4488ff', desc: 'Recovery zone' },
  { label: 'Warm-up', min: 100, max: 119, color: '#00e8d0', desc: 'Light activity' },
  { label: 'Cardio', min: 120, max: 149, color: '#ffc040', desc: 'Fat burn zone' },
  { label: 'Peak', min: 150, max: 999, color: '#ff4466', desc: 'Max effort' },
];

export function getHRZone(bpm: number): HRZone {
  return HR_ZONES.find((zone) => bpm >= zone.min && bpm <= zone.max) ?? HR_ZONES[0];
}
