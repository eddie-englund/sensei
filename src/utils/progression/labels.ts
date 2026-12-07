import { PROGRESSION_CONFIG } from './config'
import type {
  JointPainRating,
  MuscleGroup,
  PumpRating,
  ReasonCode,
  RecoveryRating,
  Trend,
  WorkloadRating,
} from './types'

export const RECOVERY_LABELS: Record<RecoveryRating, string> = {
  never_sore: 'Never got sore',
  recovered_early: 'Recovered early',
  just_in_time: 'Recovered just in time',
  still_sore: 'Still sore',
}

export const PUMP_LABELS: Record<PumpRating, string> = {
  low: 'Low',
  moderate: 'Moderate',
  amazing: 'Amazing',
}

export const WORKLOAD_LABELS: Record<WorkloadRating, string> = {
  too_easy: 'Too easy',
  appropriate: 'Appropriate',
  pushing_it: 'Pushing it',
  excessive: 'Excessive',
}

export const JOINT_PAIN_LABELS: Record<JointPainRating, string> = {
  none: 'None',
  a_little: 'A little',
  a_lot: 'A lot',
}

export const TREND_LABELS: Record<Trend, string> = {
  improving: 'Improving',
  stagnant: 'Not improving',
  decreasing: 'Decreasing',
  unknown: 'Not enough data',
}

export const REASON_TEXT: Record<ReasonCode, string> = {
  joint_pain_a_lot: 'You reported a lot of joint pain on this exercise.',
  still_sore: 'You were still sore from the last session.',
  excessive_workload: 'You rated the workload as excessive.',
  pushing_it_strained: 'You were pushing it, and your recovery or performance shows strain.',
  pushing_it_hold: 'You were pushing it. The volume stays the same.',
  rir_above_target:
    'Your sets were easier than the target RIR. Add weight or reps before you add sets.',
  performance_improving: 'Your performance improves. The volume stays the same.',
  progress_ready:
    'Your performance did not improve, you recovered well, and the workload was too easy.',
  pump_amazing: 'The pump was amazing, so the stimulus is sufficient. The volume stays the same.',
  weekly_cap: 'This muscle group already got one more set this week.',
  at_max_volume: 'This muscle group is at its maximum weekly volume.',
  at_min_volume: 'This muscle group is at its minimum weekly volume.',
  at_min_sets: 'Each exercise already has only one set.',
  no_pain_free_exercise: 'No exercise of this muscle group was free of joint pain.',
  no_later_weeks: 'No later training week to change.',
  repeated_decrease: `Your performance decreased in ${PROGRESSION_CONFIG.deloadDecreaseStreak} sessions in a row.`,
  hold: 'The volume stays the same.',
}

export function muscleGroupLabel(muscleGroup: MuscleGroup): string {
  return muscleGroup[0]!.toUpperCase() + muscleGroup.slice(1)
}
