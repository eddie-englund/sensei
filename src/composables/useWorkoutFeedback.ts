import { computed, reactive, watch, type Ref } from 'vue'
import { useFeedbackStore, type Adjustment, type EvaluationResult } from '@/stores/feedback'
import type { ExerciseDetail, WorkoutDetail } from '@/stores/workouts'
import { muscleGroupLabel, REASON_TEXT } from '@/utils/progression/labels'
import type { FeedbackStep, FeedbackSummaryItem } from '@/utils/progression/questions'
import type {
  JointPainRating,
  MuscleGroup,
  MuscleGroupFeedback,
  PumpRating,
  RecoveryRating,
  WorkloadRating,
} from '@/utils/progression/types'

const EMPTY_FEEDBACK: MuscleGroupFeedback = { recovery: null, pump: null, workload: null }

export function isExerciseResolved(exercise: ExerciseDetail): boolean {
  return (
    exercise.sets.filter((set) => set.completedAt !== null || set.skippedAt !== null).length >=
    exercise.targetSets
  )
}

function hasCompletedSet(exercise: ExerciseDetail): boolean {
  return exercise.sets.some((set) => set.completedAt !== null)
}

export interface WorkoutFeedbackHooks {
  /** Called when the user reports a lot of joint pain on an exercise. */
  onJointPainALot?: (exercise: ExerciseDetail) => Promise<void> | void
}

/**
 * Drives the feedback questions on the workout page: when to ask them, saving
 * the answers, and running the decision rules when a muscle group is done.
 */
export function useWorkoutFeedback(
  detail: Ref<WorkoutDetail | null>,
  hooks: WorkoutFeedbackHooks = {},
) {
  const store = useFeedbackStore()

  const state = reactive({
    muscleGroups: {} as Partial<Record<MuscleGroup, MuscleGroupFeedback>>,
    previousMuscleGroups: [] as MuscleGroup[],
    adjustments: [] as Adjustment[],
    pendingDeload: null as Adjustment | null,
  })

  const sheet = reactive({
    open: false,
    steps: [] as FeedbackStep[],
    summary: null as FeedbackSummaryItem[] | null,
    evaluating: false,
  })

  const pendingEvaluation = new Set<MuscleGroup>()

  const enabled = computed(() => detail.value !== null)
  /**
   * A deload week collects recovery and joint pain data only. It asks no
   * volume questions and makes no automatic changes to sets.
   */
  const collectOnly = computed(() => detail.value?.isDeload ?? false)

  async function load() {
    const current = detail.value
    sheet.open = false
    pendingEvaluation.clear()
    if (!current) return

    const result = await store.fetchWorkoutFeedback({
      mesocycleId: current.mesocycleId,
      workoutId: current.id,
      weekNumber: current.weekNumber,
      dayNumber: current.dayNumber,
      exerciseRowIds: current.exercises.map((exercise) => exercise.id),
    })
    state.muscleGroups = result.muscleGroups
    state.previousMuscleGroups = result.previousMuscleGroups
    state.adjustments = result.adjustments
    state.pendingDeload = result.pendingDeload
  }

  function feedbackFor(muscleGroup: MuscleGroup): MuscleGroupFeedback {
    return state.muscleGroups[muscleGroup] ?? EMPTY_FEEDBACK
  }

  function exercisesOf(muscleGroup: MuscleGroup): ExerciseDetail[] {
    return detail.value?.exercises.filter((exercise) => exercise.muscleGroup === muscleGroup) ?? []
  }

  function isMuscleGroupDone(muscleGroup: MuscleGroup): boolean {
    const exercises = exercisesOf(muscleGroup)
    return exercises.length > 0 && exercises.every(isExerciseResolved)
  }

  function adjustmentFor(exercise: ExerciseDetail): Adjustment | null {
    return state.adjustments.find((item) => item.targetExerciseRowId === exercise.id) ?? null
  }

  /** The exercise is done and its joint pain is not answered yet. */
  function needsRating(exercise: ExerciseDetail): boolean {
    return (
      enabled.value &&
      exercise.muscleGroup !== null &&
      isExerciseResolved(exercise) &&
      hasCompletedSet(exercise) &&
      exercise.jointPain === null
    )
  }

  function endOfGroupSteps(muscleGroup: MuscleGroup, includeAnswered: boolean): FeedbackStep[] {
    const feedback = feedbackFor(muscleGroup)
    const steps: FeedbackStep[] = []
    if (includeAnswered || feedback.pump === null) {
      steps.push({ kind: 'pump', muscleGroup, current: feedback.pump })
    }
    if (includeAnswered || feedback.workload === null) {
      steps.push({ kind: 'workload', muscleGroup, current: feedback.workload })
    }
    return steps
  }

  function jointPainStep(exercise: ExerciseDetail): FeedbackStep {
    return {
      kind: 'joint_pain',
      muscleGroup: exercise.muscleGroup!,
      exerciseRowId: exercise.id,
      exerciseName: exercise.name,
      current: exercise.jointPain,
    }
  }

  function openSheet(steps: FeedbackStep[]) {
    if (steps.length === 0) return
    sheet.steps = steps
    sheet.summary = null
    sheet.evaluating = false
    sheet.open = true
  }

  /**
   * Call after a set of `exercise` was logged or skipped. `firstLogged` is
   * true when it was the first logged set of the muscle group this session.
   */
  function onSetResolved(exercise: ExerciseDetail, firstLogged: boolean) {
    const muscleGroup = exercise.muscleGroup
    if (!enabled.value || !muscleGroup) return

    const feedback = feedbackFor(muscleGroup)
    const steps: FeedbackStep[] = []

    // Recovery is asked before the muscle group is trained: at its first set.
    if (
      firstLogged &&
      feedback.recovery === null &&
      state.previousMuscleGroups.includes(muscleGroup)
    ) {
      steps.push({ kind: 'recovery', muscleGroup, current: null })
    }

    if (isExerciseResolved(exercise) && hasCompletedSet(exercise) && exercise.jointPain === null) {
      steps.push(jointPainStep(exercise))
    }

    if (!collectOnly.value && isMuscleGroupDone(muscleGroup)) {
      steps.push(...endOfGroupSteps(muscleGroup, false))
      pendingEvaluation.add(muscleGroup)
    }

    if (steps.length > 0) {
      openSheet(steps)
    } else if (pendingEvaluation.size > 0 && !sheet.open) {
      // Every question is answered already (a set was logged again, or a set
      // was added): no sheet opens, so evaluate the new data now.
      void settle().then(evaluatePending)
    }
  }

  /** Open every question for an exercise and its muscle group, to answer or change. */
  function openFor(exercise: ExerciseDetail) {
    const muscleGroup = exercise.muscleGroup
    if (!enabled.value || !muscleGroup) return

    const steps: FeedbackStep[] = []
    if (state.previousMuscleGroups.includes(muscleGroup)) {
      steps.push({ kind: 'recovery', muscleGroup, current: feedbackFor(muscleGroup).recovery })
    }
    steps.push(jointPainStep(exercise))
    if (!collectOnly.value && isMuscleGroupDone(muscleGroup)) {
      steps.push(...endOfGroupSteps(muscleGroup, true))
      pendingEvaluation.add(muscleGroup)
    }
    openSheet(steps)
  }

  // Answers save in the background; evaluation waits for them first.
  const inflight = new Set<Promise<unknown>>()

  function track(promise: Promise<unknown>) {
    inflight.add(promise)
    void promise.finally(() => inflight.delete(promise))
    return promise
  }

  async function settle() {
    await Promise.allSettled(inflight)
  }

  /**
   * Record an answer. Local state and any new questions update at once (the
   * sheet reads them right after this call); the save runs in the background.
   */
  function answer(step: FeedbackStep, value: string): Promise<unknown> {
    const current = detail.value
    if (!current) return Promise.resolve()

    if (step.kind === 'joint_pain') {
      const exercise = current.exercises.find((item) => item.id === step.exerciseRowId)
      if (!exercise) return Promise.resolve()
      const previous = exercise.jointPain
      exercise.jointPain = value as JointPainRating

      // A lot of pain skips the remaining sets, so the exercise ends now. If
      // that finishes the muscle group, ask the end-of-group questions too.
      const othersDone = exercisesOf(step.muscleGroup).every(
        (item) => item.id === exercise.id || isExerciseResolved(item),
      )
      if (!collectOnly.value && othersDone && (value === 'a_lot' || isExerciseResolved(exercise))) {
        const asked = new Set(sheet.steps.map((item) => item.kind))
        sheet.steps.push(
          ...endOfGroupSteps(step.muscleGroup, false).filter((item) => !asked.has(item.kind)),
        )
        pendingEvaluation.add(step.muscleGroup)
      }

      return track(
        (async () => {
          const { error } = await store.saveJointPain(exercise.id, value as JointPainRating)
          if (error) {
            exercise.jointPain = previous
            return
          }
          if (value === 'a_lot') await hooks.onJointPainALot?.(exercise)
        })(),
      )
    }

    const patch: Partial<MuscleGroupFeedback> =
      step.kind === 'recovery'
        ? { recovery: value as RecoveryRating }
        : step.kind === 'pump'
          ? { pump: value as PumpRating }
          : { workload: value as WorkloadRating }

    const previous = feedbackFor(step.muscleGroup)
    state.muscleGroups[step.muscleGroup] = { ...previous, ...patch }

    return track(
      (async () => {
        const { error } = await store.saveMuscleGroupFeedback(current.id, step.muscleGroup, patch)
        if (error) state.muscleGroups[step.muscleGroup] = previous
      })(),
    )
  }

  async function evaluatePending(): Promise<
    { muscleGroup: MuscleGroup; result: EvaluationResult }[]
  > {
    const current = detail.value
    const groups = [...pendingEvaluation].filter(isMuscleGroupDone)
    pendingEvaluation.clear()
    if (!current) return []

    const results: { muscleGroup: MuscleGroup; result: EvaluationResult }[] = []
    for (const muscleGroup of groups) {
      const { result } = await store.evaluateMuscleGroup({
        mesocycleId: current.mesocycleId,
        workoutId: current.id,
        weekNumber: current.weekNumber,
        dayNumber: current.dayNumber,
        targetRir: current.targetRir,
        muscleGroup,
        feedback: feedbackFor(muscleGroup),
        exercises: exercisesOf(muscleGroup).map((exercise) => ({
          rowId: exercise.id,
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          orderIndex: exercise.orderIndex,
          jointPain: exercise.jointPain,
        })),
      })
      if (!result) continue
      results.push({ muscleGroup, result })
      const deload = result.adjustments.find(
        (item) => item.action === 'deload_recommended' && item.status === 'applied',
      )
      if (deload) state.pendingDeload = deload
    }
    return results
  }

  /** The last question was answered: evaluate the muscle group and show the result. */
  async function finish() {
    await settle()
    if (![...pendingEvaluation].some(isMuscleGroupDone)) {
      pendingEvaluation.clear()
      sheet.open = false
      return
    }
    sheet.evaluating = true
    const results = await evaluatePending()
    sheet.summary = results.flatMap(({ muscleGroup, result }) => buildSummary(muscleGroup, result))
    sheet.evaluating = false
  }

  // Closed before the last question: missing answers are unknown, but the
  // answers already given still count.
  watch(
    () => sheet.open,
    (isOpen) => {
      if (!isOpen && pendingEvaluation.size > 0) void settle().then(evaluatePending)
    },
  )

  return {
    state,
    sheet,
    enabled,
    load,
    adjustmentFor,
    needsRating,
    onSetResolved,
    openFor,
    answer,
    finish,
  }
}

export function buildSummary(
  muscleGroup: MuscleGroup,
  { decision, adjustments }: EvaluationResult,
): FeedbackSummaryItem[] {
  const group = muscleGroupLabel(muscleGroup)
  const items: FeedbackSummaryItem[] = []

  for (const adjustment of adjustments) {
    const name = adjustment.feedbackSnapshot.exerciseName ?? group
    if (adjustment.action === 'add_set' || adjustment.action === 'remove_set') {
      const userDecided = adjustment.status === 'rejected' || adjustment.status === 'modified'
      items.push({
        tone: userDecided ? 'neutral' : adjustment.action === 'add_set' ? 'up' : 'down',
        title: userDecided
          ? `${name}: your change is kept`
          : `${name}: ${adjustment.previousSets} → ${adjustment.newSets} sets`,
        detail: REASON_TEXT[adjustment.reasonCode],
      })
    } else if (adjustment.action === 'swap_recommended') {
      items.push({
        tone: 'caution',
        title: `Replace ${name}`,
        detail: 'You reported a lot of joint pain. Swap it for a different exercise.',
      })
    } else if (adjustment.status === 'applied') {
      items.push({
        tone: 'caution',
        title: 'Consider a deload',
        detail: `${REASON_TEXT.repeated_decrease} You can start the deload next week.`,
      })
    }
  }

  if (!items.some((item) => item.tone === 'up' || item.tone === 'down')) {
    items.unshift({
      tone: 'neutral',
      title: `${group}: no change to volume`,
      detail: REASON_TEXT[decision.volume.reason],
    })
  }

  if (decision.recoveryNote) {
    items.push({
      tone: 'caution',
      title: 'Take more recovery time',
      detail: `You were still sore. Rest well before the next ${group.toLowerCase()} session.`,
    })
  }

  return items
}
