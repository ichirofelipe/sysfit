// Only the three legacy physical stats live in the local progression cache.
// Agility and Endurance come from the assessment service. Discipline tracks activity.
export const STARTER_RATING = 5;
export const HUNTER_RATING_CAP = 300;

export function ratingPercent(value:number,cap=HUNTER_RATING_CAP){
  return Math.min(100,Math.max(0,100*value/cap));
}

export function starterProgressionStats() {
  return { strength: STARTER_RATING, speed: STARTER_RATING, stamina: STARTER_RATING, discipline: 0 };
}
