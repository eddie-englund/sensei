/** The fields of a set that the match rule reads. */
export interface MatchSourceSet {
  setNumber: number
  reps: number | null
  completedAt: string | null
  skippedAt: string | null
  marker: string | null
}

/**
 * The reps that a myo-rep match set copies: the reps of the nearest set before
 * it in this workout. Skipped sets and other match sets do not count.
 * Null when there is no such set, or when that set is not logged.
 */
export function matchTargetReps(sets: MatchSourceSet[], setNumber: number): number | null {
  const source = sets
    .filter(
      (set) =>
        set.setNumber < setNumber && set.marker !== 'myo_rep_match' && set.skippedAt === null,
    )
    .sort((a, b) => b.setNumber - a.setNumber)[0]
  if (!source || source.completedAt === null) return null
  return source.reps
}
