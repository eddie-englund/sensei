import type { MuscleGroup } from './types'

// Initial defaults for the feedback loop. They are starting points, not
// scientifically validated limits: change them here, in one place.
export const PROGRESSION_CONFIG = {
  /** Target reps in reserve in week 1. */
  startRir: 3,
  /** Target reps in reserve in the last week before the deload. */
  endRir: 1,
  /** Average RIR this far above target holds volume (progress load or reps instead). */
  rirAboveTargetHold: 1,
  /** RIR this far above target on the reference set suggests more weight. */
  rirAboveTargetWeightBump: 2,
  /** Weight added when the app suggests more weight. */
  weightIncrement: 2.5,
  /** A score change smaller than this fraction counts as "no change". */
  performanceTolerance: 0.02,
  /** Two sessions are comparable when their top-set weights are within this fraction. */
  comparableLoadRange: 0.1,
  /** Comparable sessions in a row with no improvement before performance is "stagnant". */
  stagnantSessions: 3,
  /** Decreases in a row (per exercise) before a deload is recommended. */
  deloadDecreaseStreak: 2,
  /** Each set of an exercise counts this much for its secondary muscle groups. */
  indirectSetWeight: 0.5,
  /** Maximum sets added by feedback, per muscle group, per week. */
  maxAddedSetsPerWeek: 1,
} as const

export interface VolumeLimits {
  min: number
  max: number
}

const DEFAULT_LIMITS: VolumeLimits = { min: 6, max: 20 }
const SMALL_MUSCLE_LIMITS: VolumeLimits = { min: 4, max: 16 }

export const WEEKLY_VOLUME_LIMITS: Record<MuscleGroup, VolumeLimits> = {
  chest: DEFAULT_LIMITS,
  back: DEFAULT_LIMITS,
  shoulders: DEFAULT_LIMITS,
  biceps: DEFAULT_LIMITS,
  triceps: DEFAULT_LIMITS,
  quads: DEFAULT_LIMITS,
  hamstrings: DEFAULT_LIMITS,
  glutes: DEFAULT_LIMITS,
  calves: SMALL_MUSCLE_LIMITS,
  abs: SMALL_MUSCLE_LIMITS,
  forearms: SMALL_MUSCLE_LIMITS,
}
