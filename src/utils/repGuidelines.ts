import type { SetMarker } from '@/stores/workouts'

export interface RepRange {
  min: number
  max: number
}

/** The global recommendation when the user did not change it. */
export const DEFAULT_REP_RANGE: RepRange = { min: 5, max: 20 }

/** The limits a range can have. They match the database checks. */
export const REP_LIMITS = { min: 1, max: 100 }

export type RepRangeSource = 'exercise' | 'global'

export interface RepAlert {
  kind: 'below' | 'above'
  message: string
}

export function isValidRepRange(range: RepRange): boolean {
  return (
    Number.isInteger(range.min) &&
    Number.isInteger(range.max) &&
    range.min >= REP_LIMITS.min &&
    range.max <= REP_LIMITS.max &&
    range.max >= range.min
  )
}

/** The range of the exercise has priority over the global range. */
export function resolveRepRange(
  exerciseRange: RepRange | null | undefined,
  globalRange: RepRange,
): { range: RepRange; source: RepRangeSource } {
  return exerciseRange
    ? { range: exerciseRange, source: 'exercise' }
    : { range: globalRange, source: 'global' }
}

/** Myo-rep sets get many reps by design: they have no upper limit. */
export function isExemptFromMax(marker: SetMarker | null | undefined): boolean {
  return marker === 'myo_rep' || marker === 'myo_rep_match'
}

export function formatRepRange(range: RepRange): string {
  return range.min === range.max ? `${range.min}` : `${range.min}–${range.max}`
}

/** Null when the reps agree with the range, or when there is no rep count. */
export function checkReps(
  reps: number | null | undefined,
  range: RepRange,
  marker?: SetMarker | null,
): RepAlert | null {
  if (reps == null || !Number.isFinite(reps)) return null

  const label = `${formatRepRange(range)} reps`
  if (reps < range.min) {
    return { kind: 'below', message: `Below ${label}. Decrease the weight.` }
  }
  if (reps > range.max && !isExemptFromMax(marker)) {
    return { kind: 'above', message: `Above ${label}. Increase the weight.` }
  }
  return null
}
