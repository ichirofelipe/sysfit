import { Capacitor } from '@capacitor/core';
import type { RepTrackingExercise, RepTrackingSample } from '../domain/types';

export interface RepTrackingRepository {
  isAvailable(): Promise<boolean>;
  startTracking(exercise: RepTrackingExercise): Promise<void>;
  stopTracking(): Promise<void>;
  subscribe(listener: (sample: RepTrackingSample) => void): () => void;
}

type RepTrackingListener = (sample: RepTrackingSample) => void;

const listeners = new Set<RepTrackingListener>();
let activeExercise: RepTrackingExercise | null = null;

function emit(sample: RepTrackingSample): void {
  listeners.forEach((listener) => listener(sample));
}

export const REP_TRACKING_CONFIDENCE_THRESHOLD = 0.9;

const TRACKABLE_EXERCISE_MAP: Record<string, RepTrackingExercise> = {
  'Push-ups': 'push-ups',
  'Bodyweight squats': 'bodyweight-squats',
  'Dumbbell curls': 'dumbbell-curls',
  'Hammer curls': 'dumbbell-curls',
  'Overhead press': 'overhead-press',
  'Resistance band rows': 'band-rows',
  'Band bicep curls': 'band-curls',
};

export function resolveRepTrackingExercise(exerciseName: string): RepTrackingExercise | null {
  return TRACKABLE_EXERCISE_MAP[exerciseName] ?? null;
}

export function canAutoCountExercise(exerciseName: string): boolean {
  return resolveRepTrackingExercise(exerciseName) !== null;
}

export const mockRepTrackingRepository: RepTrackingRepository = {
  async isAvailable() {
    return false;
  },
  async startTracking() {
    activeExercise = null;
  },
  async stopTracking() {
    activeExercise = null;
  },
  subscribe() {
    return () => {};
  },
};

const nativeWearOsRepTrackingRepository: RepTrackingRepository = {
  async isAvailable() {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  },
  async startTracking(exercise) {
    activeExercise = exercise;
    emit({
      exercise,
      count: 0,
      confidence: 0,
      source: 'wear-os',
      recordedAt: new Date().toISOString(),
    });
  },
  async stopTracking() {
    activeExercise = null;
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const activeRepTrackingRepository: RepTrackingRepository =
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
    ? nativeWearOsRepTrackingRepository
    : mockRepTrackingRepository;

export function readActiveRepTrackingExercise(): RepTrackingExercise | null {
  return activeExercise;
}
