import { PROGRESSION_CONFIG, WEEKLY_VOLUME_LIMITS, type VolumeLimits } from './config'
import { combineTrends } from './performance'
import type { JointPainRating, MuscleGroup, MuscleGroupFeedback, ReasonCode, Trend } from './types'

export interface ExerciseState {
  /** The exercise row in the session that was just trained. */
  rowId: string
  orderIndex: number
  /** Target sets of this slot in the next training week, null if there is none. */
  nextSets: number | null
  jointPain: JointPainRating | null
  trend: Trend
  decreaseStreak: number
  /** Average of (recorded RIR − target RIR) this session, null if unknown. */
  rirDelta: number | null
}

export interface MuscleGroupState extends MuscleGroupFeedback {
  muscleGroup: MuscleGroup
  exercises: ExerciseState[]
  /** Weekly volume of the next training week, null if there is no later training week. */
  nextWeekVolume: number | null
  /** The session is in the first training week, which sets the baseline. */
  firstWeek: boolean
}

export interface ExerciseDecision {
  rowId: string
  action: 'remove_set' | 'swap_recommended'
  reason: ReasonCode
}

export interface VolumeDecision {
  action: 'add_set' | 'remove_set' | 'none'
  rowId: string | null
  reason: ReasonCode
}

export interface Decision {
  exerciseActions: ExerciseDecision[]
  volume: VolumeDecision
  /** Show the note to take more recovery time. */
  recoveryNote: boolean
  deloadRecommended: boolean
  groupTrend: Trend
}

interface DecideConfig {
  deloadDecreaseStreak: number
  limits?: VolumeLimits
}

const GOOD_RECOVERY = new Set(['never_sore', 'recovered_early'])
const MANAGEABLE_WORKLOAD = new Set(['too_easy', 'appropriate'])

function none(reason: ReasonCode): VolumeDecision {
  return { action: 'none', rowId: null, reason }
}

function pickForAdd(exercises: ExerciseState[]): ExerciseState | null {
  const candidates = exercises.filter(
    (exercise) => exercise.jointPain === 'none' && exercise.nextSets !== null,
  )
  candidates.sort((a, b) => a.nextSets! - b.nextSets! || a.orderIndex - b.orderIndex)
  return candidates[0] ?? null
}

function pickForRemove(exercises: ExerciseState[]): ExerciseState | null {
  const candidates = exercises.filter(
    (exercise) => exercise.nextSets !== null && exercise.nextSets > 1,
  )
  candidates.sort((a, b) => b.nextSets! - a.nextSets! || b.orderIndex - a.orderIndex)
  return candidates[0] ?? null
}

/**
 * Decide the volume change for one muscle group after a session. Rules are
 * evaluated in order: safety rules (joint pain, soreness, workload) first,
 * then the progression rule. Volume goes up each week while the feedback
 * shows that the user can manage it: performance is not a condition. A rule
 * that needs an unknown value does not match.
 */
export function decideMuscleGroup(
  state: MuscleGroupState,
  config: DecideConfig = PROGRESSION_CONFIG,
): Decision {
  const limits = config.limits ?? WEEKLY_VOLUME_LIMITS[state.muscleGroup]
  const groupTrend = combineTrends(state.exercises.map((exercise) => exercise.trend))

  // Exercise rule: a lot of joint pain stops the exercise and removes a set.
  const exerciseActions: ExerciseDecision[] = []
  for (const exercise of state.exercises) {
    if (exercise.jointPain !== 'a_lot') continue
    exerciseActions.push({
      rowId: exercise.rowId,
      action: 'swap_recommended',
      reason: 'joint_pain_a_lot',
    })
    if (exercise.nextSets !== null && exercise.nextSets > 1) {
      exerciseActions.push({
        rowId: exercise.rowId,
        action: 'remove_set',
        reason: 'joint_pain_a_lot',
      })
    }
  }
  const painRemovedSet = exerciseActions.some((action) => action.action === 'remove_set')

  const known = state.exercises.filter((exercise) => exercise.trend !== 'unknown')
  const decreasing = known.filter(
    (exercise) => exercise.decreaseStreak >= config.deloadDecreaseStreak,
  )
  const deloadRecommended = known.length > 0 && decreasing.length > known.length / 2
  const recoveryNote = state.recovery === 'still_sore'

  const result = (volume: VolumeDecision): Decision => ({
    exerciseActions,
    volume,
    recoveryNote,
    deloadRecommended,
    groupTrend,
  })

  if (state.nextWeekVolume === null) return result(none('no_later_weeks'))

  const remove = (reason: ReasonCode, respectMinimum: boolean): VolumeDecision => {
    // A set already removed for joint pain is the reduction for this session.
    if (painRemovedSet) return none(reason)
    if (respectMinimum && state.nextWeekVolume! - 1 < limits.min) return none('at_min_volume')
    const target = pickForRemove(state.exercises)
    if (!target) return none('at_min_sets')
    return { action: 'remove_set', rowId: target.rowId, reason }
  }

  // 1. Still sore: reduce volume. Safety rule, ignores the minimum.
  if (state.recovery === 'still_sore') return result(remove('still_sore', false))

  // 2. Excessive workload: reduce volume. Safety rule, ignores the minimum.
  if (state.workload === 'excessive') return result(remove('excessive_workload', false))

  // 3–4. Pushing it: reduce if strained, otherwise maintain.
  if (state.workload === 'pushing_it') {
    const strained = groupTrend === 'decreasing' || state.recovery === 'just_in_time'
    return result(strained ? remove('pushing_it_strained', true) : none('pushing_it_hold'))
  }

  // 5. Good recovery and a manageable workload: add one set to a pain-free exercise.
  if (
    state.recovery !== null &&
    GOOD_RECOVERY.has(state.recovery) &&
    state.workload !== null &&
    MANAGEABLE_WORKLOAD.has(state.workload)
  ) {
    // No compensation: a set removed for joint pain is not added back elsewhere.
    if (painRemovedSet) return result(none('joint_pain_a_lot'))
    // The first week sets the baseline: the second week has the same volume.
    if (state.firstWeek) return result(none('first_week'))
    // Pump is secondary: an amazing pump says the stimulus is already there.
    if (state.pump === 'amazing') return result(none('pump_amazing'))
    if (state.nextWeekVolume + 1 > limits.max) return result(none('at_max_volume'))
    const target = pickForAdd(state.exercises)
    if (!target) return result(none('no_pain_free_exercise'))
    return result({ action: 'add_set', rowId: target.rowId, reason: 'progress_ready' })
  }

  // 6. All other cases, unknown values included: maintain.
  return result(none('hold'))
}
