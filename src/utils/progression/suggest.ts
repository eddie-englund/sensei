import { PROGRESSION_CONFIG } from './config'

export interface ReferenceSet {
  weight: number | null
  reps: number | null
  rir: number | null
}

export interface SetSuggestion {
  weightPrefill: number | null
  repsPlaceholder: number | null
  /** True when the app suggests more weight instead of one more rep. */
  weightIncreased: boolean
}

/**
 * Suggest load and reps for a set from the same set of the reference session.
 * If the reference set was well above its target RIR, suggest more weight at
 * the same reps. Otherwise suggest the same weight and one more rep.
 */
export function suggestSet(
  reference: ReferenceSet | undefined,
  referenceTargetRir: number | null,
  config: Pick<
    typeof PROGRESSION_CONFIG,
    'rirAboveTargetWeightBump' | 'weightIncrement'
  > = PROGRESSION_CONFIG,
): SetSuggestion {
  if (!reference) return { weightPrefill: null, repsPlaceholder: null, weightIncreased: false }

  const aboveTarget =
    reference.rir !== null &&
    referenceTargetRir !== null &&
    reference.rir - referenceTargetRir >= config.rirAboveTargetWeightBump

  if (aboveTarget && reference.weight !== null && reference.weight > 0) {
    return {
      weightPrefill: reference.weight + config.weightIncrement,
      repsPlaceholder: reference.reps,
      weightIncreased: true,
    }
  }

  return {
    weightPrefill: reference.weight,
    repsPlaceholder: reference.reps === null ? null : reference.reps + 1,
    weightIncreased: false,
  }
}
