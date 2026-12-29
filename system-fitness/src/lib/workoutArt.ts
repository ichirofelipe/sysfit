import type { WorkoutType } from '../domain/types';

/** Landscape illustrations for selecting workouts, separate from individual pose references. */
export function workoutArt(type: WorkoutType) {
  return `/workouts/${type}.webp`;
}
