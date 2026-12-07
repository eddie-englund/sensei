import { PROGRESSION_CONFIG } from './config'

/**
 * Target reps in reserve for a training week. Ramps linearly from `startRir`
 * in week 1 to `endRir` in the last training week (the week before the
 * deload). Returns null for a deload week or when the week count is unknown.
 */
export function targetRir(
  weekNumber: number,
  trainingWeekCount: number,
  isDeload = false,
  config: { startRir: number; endRir: number } = PROGRESSION_CONFIG,
): number | null {
  if (isDeload || trainingWeekCount < 1 || weekNumber < 1) return null
  if (trainingWeekCount === 1) return config.startRir

  const position = Math.min(weekNumber, trainingWeekCount) - 1
  const fraction = position / (trainingWeekCount - 1)
  return Math.round(config.startRir + (config.endRir - config.startRir) * fraction)
}

/** Average of (recorded RIR − target) over the sets that have a recorded RIR. */
export function averageRirDelta(
  rirValues: (number | null)[],
  target: number | null,
): number | null {
  if (target === null) return null
  const known = rirValues.filter((value): value is number => value !== null)
  if (known.length === 0) return null
  return known.reduce((sum, value) => sum + (value - target), 0) / known.length
}
