import { Capacitor } from '@capacitor/core';
import { Health } from '@capgo/capacitor-health';
import type {
  ConnectedDevice,
  ExternalWorkout,
  HeartRateReading,
  SleepSession,
} from '../domain/types';

export interface SensorRepository {
  getLastNightSleep(): Promise<SleepSession | null>;
  getLatestHeartRate(): Promise<HeartRateReading | null>;
  getRecentExternalWorkouts(days: number): Promise<ExternalWorkout[]>;
  getConnectedDevices(): Promise<ConnectedDevice[]>;
}

// ─── Mock (development / web) ──────────────────────────────────────────────

export const mockSensorRepository: SensorRepository = {
  getLastNightSleep: async () => null,
  getLatestHeartRate: async () => null,
  getRecentExternalWorkouts: async () => [],
  getConnectedDevices: async () => [],
};

// ─── Helpers ───────────────────────────────────────────────────────────────

function mapWorkoutType(wt: string): ExternalWorkout['type'] {
  if (['running', 'runningTreadmill'].includes(wt)) return 'run';
  if (['walking', 'hiking'].includes(wt)) return 'walk';
  if (['cycling', 'distanceCycling'].includes(wt)) return 'cycle';
  if (['swimming', 'swimmingPool', 'swimmingOpenWater'].includes(wt)) return 'swim';
  return 'other';
}

function mapWorkoutSource(sourceName?: string): ExternalWorkout['source'] {
  const s = (sourceName ?? '').toLowerCase();
  if (s.includes('strava')) return 'strava';
  if (s.includes('garmin')) return 'garmin';
  if (s.includes('fitbit')) return 'fitbit';
  if (s.includes('apple') || s.includes('healthkit')) return 'apple-health';
  if (s.includes('google') || s.includes('fitness')) return 'google-fit';
  return 'manual';
}

function healthSource(): SleepSession['source'] {
  return Capacitor.getPlatform() === 'ios' ? 'healthkit' : 'health-connect';
}

function hrSource(): HeartRateReading['source'] {
  return Capacitor.getPlatform() === 'ios' ? 'healthkit' : 'health-connect';
}

// ─── Real implementation (Android Health Connect / iOS HealthKit) ──────────

export const healthSensorRepository: SensorRepository = {
  async getLastNightSleep(): Promise<SleepSession | null> {
    try {
      const { available } = await Health.isAvailable();
      if (!available) return null;

      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      const { samples } = await Health.readSamples({
        dataType: 'sleep',
        startDate: yesterday.toISOString(),
        endDate: now.toISOString(),
        limit: 30,
        ascending: true,
      });

      if (samples.length === 0) return null;

      // Sum actual sleep time (exclude 'inBed' and 'awake' states)
      const actualSleep = samples.filter(
        s => !s.sleepState || ['asleep', 'deep', 'rem', 'light'].includes(s.sleepState),
      );

      const target = actualSleep.length > 0 ? actualSleep : samples;
      const totalMinutes = target.reduce((sum, s) => {
        const ms = new Date(s.endDate).getTime() - new Date(s.startDate).getTime();
        return sum + Math.round(ms / 60_000);
      }, 0);

      return {
        startedAt: target[0].startDate,
        endedAt: target[target.length - 1].endDate,
        durationMinutes: totalMinutes,
        source: healthSource(),
      };
    } catch {
      return null;
    }
  },

  async getLatestHeartRate(): Promise<HeartRateReading | null> {
    try {
      const { available } = await Health.isAvailable();
      if (!available) return null;

      const now = new Date();
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      const { samples } = await Health.readSamples({
        dataType: 'heartRate',
        startDate: dayAgo.toISOString(),
        endDate: now.toISOString(),
        limit: 1,
        ascending: false,
      });

      if (samples.length === 0) return null;

      return {
        bpm: Math.round(samples[0].value),
        recordedAt: samples[0].startDate,
        source: hrSource(),
      };
    } catch {
      return null;
    }
  },

  async getRecentExternalWorkouts(days: number): Promise<ExternalWorkout[]> {
    try {
      const { available } = await Health.isAvailable();
      if (!available) return [];

      const now = new Date();
      const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

      const { workouts } = await Health.queryWorkouts({
        startDate: start.toISOString(),
        endDate: now.toISOString(),
        limit: 50,
        ascending: false,
      });

      return workouts.map(w => ({
        type: mapWorkoutType(w.workoutType),
        durationMinutes: Math.round(w.duration / 60),
        distanceMeters: w.totalDistance ?? undefined,
        caloriesBurned: w.totalEnergyBurned ?? undefined,
        source: mapWorkoutSource(w.sourceName),
        completedAt: w.endDate,
      }));
    } catch {
      return [];
    }
  },

  async getConnectedDevices(): Promise<ConnectedDevice[]> {
    // Health Connect does not expose connected devices directly.
    // We infer from recent workout source names.
    try {
      const { available } = await Health.isAvailable();
      if (!available) return [];

      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const { workouts } = await Health.queryWorkouts({
        startDate: weekAgo.toISOString(),
        endDate: now.toISOString(),
        limit: 20,
      });

      const seen = new Map<string, ConnectedDevice>();
      for (const w of workouts) {
        const sourceId = w.sourceId ?? w.sourceName ?? 'unknown';
        if (seen.has(sourceId)) continue;
        const name = w.sourceName ?? 'Unknown device';
        const nameLower = name.toLowerCase();
        const type: ConnectedDevice['type'] =
          nameLower.includes('garmin') ? 'garmin' :
          nameLower.includes('fitbit') ? 'fitbit' :
          nameLower.includes('polar') ? 'polar' :
          nameLower.includes('whoop') ? 'whoop' :
          nameLower.includes('apple') ? 'apple-watch' :
          nameLower.includes('wear') ? 'wear-os' : 'other';
        seen.set(sourceId, {
          id: sourceId,
          name,
          type,
          connectedAt: w.startDate,
          lastSyncAt: w.endDate,
        });
      }

      return Array.from(seen.values());
    } catch {
      return [];
    }
  },
};

// ─── Active repository ─────────────────────────────────────────────────────
// Uses real Health Connect / HealthKit on device; falls back to mock in browser.

export const activeSensorRepository: SensorRepository =
  Capacitor.isNativePlatform() ? healthSensorRepository : mockSensorRepository;
