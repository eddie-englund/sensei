// The deload week is calculated from the results of the week before it. The
// values here are starting points: change them in this one place.
export const DELOAD_CONFIG = {
  /** The deload weight is this fraction of the weight of the week before. */
  weightFraction: 0.7,
  /** The deload reps are never below this fraction of the reps of the week before. */
  minRepsFraction: 0.5,
  /**
   * Reps kept in reserve in the deload week. This is a minimum: RIR estimates
   * are less accurate far from failure, so more reps in reserve is correct too.
   */
  minRir: 8,
  /** Sets for each muscle group in one deload workout. */
  setsPerMuscleGroup: 2,
} as const

/**
 * Weight steps that equipment usually has. A weight at or above `from` is
 * rounded down to a multiple of `step`. Sorted from heavy to light.
 */
const WEIGHT_STEPS = [
  { from: 10, step: 2.5 },
  { from: 1, step: 1 },
  { from: 0, step: 0.5 },
] as const

/**
 * Round a weight down to a weight that equipment usually has: 15.5 becomes 15.
 * A weight too small to round down stays as it is, so it never becomes 0.
 */
export function roundDownToAvailableWeight(weight: number): number {
  if (weight <= 0) return weight
  const { step } = WEIGHT_STEPS.find((item) => weight >= item.from)!
  // The small offset corrects floating-point results such as 17.499999.
  const rounded = Math.floor(weight / step + 1e-9) * step
  return rounded > 0 ? rounded : weight
}

export interface DeloadSlot {
  /** Null: the exercise has no muscle group and is its own group. */
  muscleGroup: string | null
  /** Sets the exercise has in a training week. The deload never adds sets. */
  targetSets: number
}

/**
 * Deload sets for the exercises of one workout, in workout order. Each muscle
 * group gets `setsPerMuscleGroup` sets, shared one at a time between its
 * exercises. Three exercises of one muscle group get 1, 1 and 0 sets.
 */
export function deloadSetCounts(
  slots: DeloadSlot[],
  setsPerMuscleGroup: number = DELOAD_CONFIG.setsPerMuscleGroup,
): number[] {
  const counts = slots.map(() => 0)
  const groups = new Map<string, number[]>()
  slots.forEach((slot, index) => {
    const key = slot.muscleGroup ?? `none:${index}`
    groups.set(key, [...(groups.get(key) ?? []), index])
  })

  for (const indexes of groups.values()) {
    let remaining = setsPerMuscleGroup
    let assigned = true
    while (remaining > 0 && assigned) {
      assigned = false
      for (const index of indexes) {
        if (remaining === 0) break
        if (counts[index]! >= slots[index]!.targetSets) continue
        counts[index]!++
        remaining--
        assigned = true
      }
    }
  }
  return counts
}

export interface DeloadReferenceSet {
  weight: number | null
  reps: number | null
  rir: number | null
}

export interface DeloadSet {
  weight: number | null
  reps: number | null
}

/**
 * The deload weight and reps for one set, from the same set of the week before.
 *
 * 1. Decrease the weight to `weightFraction` and round it down.
 * 2. Estimate the maximum reps at that weight (Epley, the formula the
 *    performance score uses) from the earlier weight, reps and RIR.
 * 3. Subtract `minRir` reps.
 * 4. Keep the result between `minRepsFraction` and 100% of the earlier reps,
 *    so the deload never adds volume.
 *
 * `fallbackRir` is used when the earlier set has no recorded RIR.
 */
export function deloadSet(
  reference: DeloadReferenceSet | undefined,
  fallbackRir: number | null = null,
  config: { weightFraction: number; minRepsFraction: number; minRir: number } = DELOAD_CONFIG,
): DeloadSet {
  if (!reference) return { weight: null, reps: null }

  const previousWeight = reference.weight
  // A bodyweight set (weight 0) has no weight to decrease: only the reps change.
  const weight =
    previousWeight === null || previousWeight <= 0
      ? previousWeight
      : roundDownToAvailableWeight(previousWeight * config.weightFraction)

  const previousReps = reference.reps
  if (previousReps === null || previousReps < 1) return { weight, reps: null }

  const previousMaxReps = previousReps + (reference.rir ?? fallbackRir ?? 0)
  let maxReps = previousMaxReps
  if (previousWeight !== null && previousWeight > 0 && weight !== null && weight > 0) {
    const estimatedMax = previousWeight * (1 + previousMaxReps / 30)
    maxReps = 30 * (estimatedMax / weight - 1)
  }

  const floor = Math.ceil(previousReps * config.minRepsFraction)
  const target = Math.floor(maxReps - config.minRir + 1e-9)
  return { weight, reps: Math.min(previousReps, Math.max(floor, target, 1)) }
}

/**
 * The set of the week before that a deload set is calculated from: the same
 * set number, or the nearest completed set before it, or the first one.
 */
export function pickDeloadReference<T extends { weight: number | null; reps: number | null }>(
  setsByNumber: Map<number, T> | undefined,
  setNumber: number,
): T | undefined {
  if (!setsByNumber) return undefined
  const usable = [...setsByNumber.entries()]
    .filter(([, set]) => set.weight !== null && set.reps !== null)
    .sort(([a], [b]) => a - b)
  const before = usable.filter(([number]) => number <= setNumber)
  return (before[before.length - 1] ?? usable[0])?.[1]
}
