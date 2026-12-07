import { muscleGroupLabel } from './labels'
import type { MuscleGroup } from './types'

export type FeedbackStepKind = 'recovery' | 'pump' | 'workload' | 'joint_pain'

export interface FeedbackStep {
  kind: FeedbackStepKind
  muscleGroup: MuscleGroup
  /** Set for joint pain: the exercise row the answer belongs to. */
  exerciseRowId?: string
  exerciseName?: string
  /** The current answer, if the user already gave one. */
  current: string | null
}

export interface FeedbackOption {
  value: string
  label: string
  hint: string
  /** 1-based position on the scale, drawn as a meter. */
  level: number
  /** The answer reduces volume or stops an exercise. */
  caution?: boolean
}

export interface FeedbackSummaryItem {
  tone: 'up' | 'down' | 'neutral' | 'caution'
  title: string
  detail: string
}

export const STEP_LABELS: Record<FeedbackStepKind, string> = {
  recovery: 'Recovery',
  pump: 'Pump',
  workload: 'Workload',
  joint_pain: 'Joint pain',
}

export const STEP_OPTIONS: Record<FeedbackStepKind, FeedbackOption[]> = {
  recovery: [
    {
      value: 'never_sore',
      label: 'Never got sore',
      hint: 'No soreness after the last session',
      level: 1,
    },
    {
      value: 'recovered_early',
      label: 'Recovered early',
      hint: 'Healed well before today',
      level: 2,
    },
    {
      value: 'just_in_time',
      label: 'Recovered just in time',
      hint: 'Healed right before today',
      level: 3,
    },
    { value: 'still_sore', label: 'Still sore', hint: 'Still sore today', level: 4, caution: true },
  ],
  pump: [
    { value: 'low', label: 'Low', hint: 'Little or no pump', level: 1 },
    { value: 'moderate', label: 'Moderate', hint: 'A clear pump', level: 2 },
    { value: 'amazing', label: 'Amazing', hint: 'A very full pump', level: 3 },
  ],
  workload: [
    { value: 'too_easy', label: 'Too easy', hint: 'I could do much more', level: 1 },
    { value: 'appropriate', label: 'Appropriate', hint: 'About right', level: 2 },
    { value: 'pushing_it', label: 'Pushing it', hint: 'Close to my limit', level: 3 },
    {
      value: 'excessive',
      label: 'Excessive',
      hint: 'More than I can recover from',
      level: 4,
      caution: true,
    },
  ],
  joint_pain: [
    { value: 'none', label: 'None', hint: 'No joint pain', level: 1 },
    { value: 'a_little', label: 'A little', hint: 'Some discomfort', level: 2 },
    {
      value: 'a_lot',
      label: 'A lot',
      hint: 'Painful. Stop this exercise',
      level: 3,
      caution: true,
    },
  ],
}

export function stepQuestion(step: FeedbackStep): string {
  const group = muscleGroupLabel(step.muscleGroup).toLowerCase()
  switch (step.kind) {
    case 'recovery':
      return `How did your ${group} recover since the last session?`
    case 'pump':
      return `How was the ${group} pump?`
    case 'workload':
      return `How hard was the ${group} workload?`
    case 'joint_pain':
      return `Joint pain during ${step.exerciseName ?? 'this exercise'}?`
  }
}
