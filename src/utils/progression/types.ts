export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'abs',
  'forearms',
] as const

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

export const RECOVERY_RATINGS = [
  'never_sore',
  'recovered_early',
  'just_in_time',
  'still_sore',
] as const
export type RecoveryRating = (typeof RECOVERY_RATINGS)[number]

export const PUMP_RATINGS = ['low', 'moderate', 'amazing'] as const
export type PumpRating = (typeof PUMP_RATINGS)[number]

export const WORKLOAD_RATINGS = ['too_easy', 'appropriate', 'pushing_it', 'excessive'] as const
export type WorkloadRating = (typeof WORKLOAD_RATINGS)[number]

export const JOINT_PAIN_RATINGS = ['none', 'a_little', 'a_lot'] as const
export type JointPainRating = (typeof JOINT_PAIN_RATINGS)[number]

export interface MuscleGroupFeedback {
  recovery: RecoveryRating | null
  pump: PumpRating | null
  workload: WorkloadRating | null
}

export type Trend = 'improving' | 'stagnant' | 'decreasing' | 'unknown'

export type AdjustmentAction = 'add_set' | 'remove_set' | 'swap_recommended' | 'deload_recommended'

export type AdjustmentStatus = 'applied' | 'accepted' | 'rejected' | 'modified'

export type ReasonCode =
  | 'joint_pain_a_lot'
  | 'still_sore'
  | 'excessive_workload'
  | 'pushing_it_strained'
  | 'pushing_it_hold'
  | 'rir_above_target'
  | 'performance_improving'
  | 'progress_ready'
  | 'pump_amazing'
  | 'weekly_cap'
  | 'at_max_volume'
  | 'at_min_volume'
  | 'at_min_sets'
  | 'no_pain_free_exercise'
  | 'no_later_weeks'
  | 'repeated_decrease'
  | 'hold'
