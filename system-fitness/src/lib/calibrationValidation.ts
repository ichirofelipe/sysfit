export type CalibrationValidationMode =
  | 'thirty-second-reps'
  | 'max-reps'
  | 'high-knees-30s'
  | 'high-knees-3min'
  | 'distance-3min'
  | 'distance-6min'
  | 'duration-seconds';

const LIMITS: Record<CalibrationValidationMode, { min: number; max: number; unit: string }> = {
  'thirty-second-reps': { min: 0, max: 60, unit: 'reps' },
  'max-reps': { min: 0, max: 150, unit: 'reps' },
  'high-knees-30s': { min: 0, max: 120, unit: 'knee lifts' },
  'high-knees-3min': { min: 0, max: 420, unit: 'knee lifts' },
  'distance-3min': { min: 0, max: 1600, unit: 'meters' },
  'distance-6min': { min: 0, max: 2500, unit: 'meters' },
  'duration-seconds': { min: 0, max: 1800, unit: 'seconds' },
};

export function getCalibrationInputMax(mode: CalibrationValidationMode): number {
  return LIMITS[mode].max;
}

export function validateCalibrationRawValue(
  value: number,
  mode: CalibrationValidationMode,
  label = 'Result',
): string | null {
  const limit = LIMITS[mode];

  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return `${label} must be a whole number.`;
  }

  if (value < limit.min) {
    return `${label} cannot be below ${limit.min}.`;
  }

  if (value > limit.max) {
    return `${label} cannot exceed ${limit.max} ${limit.unit}.`;
  }

  return null;
}
