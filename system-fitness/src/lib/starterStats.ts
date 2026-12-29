// Only the three legacy physical stats live in the local progression cache.
// Agility and Endurance come from the assessment service. Discipline tracks activity.
export const STARTER_RATING = 5;

export function starterProgressionStats() {
  return { strength: STARTER_RATING, speed: STARTER_RATING, stamina: STARTER_RATING, discipline: 0 };
}
