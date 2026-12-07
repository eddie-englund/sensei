import { PROGRESSION_CONFIG } from './config'
import type { MuscleGroup } from './types'

export interface VolumeRow {
  targetSets: number
  muscleGroup: MuscleGroup | null
  secondaryMuscleGroups: MuscleGroup[]
}

/**
 * Weekly sets for one muscle group: direct sets, plus a fraction of each set
 * of an exercise that trains the muscle group as a secondary muscle.
 */
export function weeklyVolume(
  rows: VolumeRow[],
  muscleGroup: MuscleGroup,
  indirectSetWeight: number = PROGRESSION_CONFIG.indirectSetWeight,
): number {
  let total = 0
  for (const row of rows) {
    if (row.muscleGroup === muscleGroup) total += row.targetSets
    else if (row.secondaryMuscleGroups.includes(muscleGroup)) {
      total += row.targetSets * indirectSetWeight
    }
  }
  return total
}
