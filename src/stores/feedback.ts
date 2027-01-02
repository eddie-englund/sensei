import { defineStore } from 'pinia'
import { useStorage } from '@vueuse/core'
import { supabase } from '@/utils/supabase'
import { decideMuscleGroup, type Decision } from '@/utils/progression/decide'
import { performanceTrend, scoreSession } from '@/utils/progression/performance'
import { averageRirDelta, targetRir } from '@/utils/progression/rir'
import { weeklyVolume } from '@/utils/progression/volume'
import type {
  AdjustmentAction,
  AdjustmentStatus,
  JointPainRating,
  MuscleGroup,
  MuscleGroupFeedback,
  ReasonCode,
  Trend,
} from '@/utils/progression/types'

type Row = Record<string, unknown>

export interface FeedbackSnapshot extends MuscleGroupFeedback {
  jointPain: JointPainRating | null
  trend: Trend
  rirDelta: number | null
  exerciseName: string | null
}

export interface Adjustment {
  id: string
  mesocycleId: string
  sourceWorkoutId: string
  dedupeKey: string
  muscleGroup: MuscleGroup
  action: AdjustmentAction
  sourceExerciseRowId: string | null
  targetExerciseRowId: string | null
  targetWeekNumber: number | null
  previousSets: number | null
  newSets: number | null
  reasonCode: ReasonCode
  feedbackSnapshot: FeedbackSnapshot
  status: AdjustmentStatus
}

export interface WorkoutFeedback {
  muscleGroups: Partial<Record<MuscleGroup, MuscleGroupFeedback>>
  /** Muscle groups with a logged set in an earlier session of this mesocycle. */
  previousMuscleGroups: MuscleGroup[]
  /** Adjustments in effect on this workout's exercise rows. */
  adjustments: Adjustment[]
  pendingDeload: Adjustment | null
}

export interface EvaluateInput {
  mesocycleId: string
  workoutId: string
  weekNumber: number
  dayNumber: number
  targetRir: number | null
  muscleGroup: MuscleGroup
  feedback: MuscleGroupFeedback
  exercises: {
    rowId: string
    exerciseId: string
    name: string
    orderIndex: number
    jointPain: JointPainRating | null
  }[]
}

export interface EvaluationResult {
  decision: Decision
  /** Adjustments from this workout for this muscle group, after the evaluation. */
  adjustments: Adjustment[]
}

interface MesocycleSet {
  setNumber: number
  weight: number | null
  reps: number | null
  rir: number | null
  completedAt: string | null
  skippedAt: string | null
}

interface MesocycleRow {
  id: string
  workoutId: string
  exerciseId: string
  name: string
  orderIndex: number
  targetSets: number
  dayNumber: number
  weekNumber: number
  isDeload: boolean
  muscleGroup: MuscleGroup | null
  secondaryMuscleGroups: MuscleGroup[]
  sets: MesocycleSet[]
}

const UNIQUE_VIOLATION = '23505'

/**
 * Version of the decision rules. Increase it when the rules change, so each
 * mesocycle in progress is evaluated again one time (see `reevaluateOnce`).
 */
const RULES_VERSION = 2

export function mapAdjustment(row: Row): Adjustment {
  return {
    id: row.id as string,
    mesocycleId: row.mesocycle_id as string,
    sourceWorkoutId: row.source_workout_id as string,
    dedupeKey: row.dedupe_key as string,
    muscleGroup: row.muscle_group as MuscleGroup,
    action: row.action as AdjustmentAction,
    sourceExerciseRowId: (row.source_exercise_row_id as string | null) ?? null,
    targetExerciseRowId: (row.target_exercise_row_id as string | null) ?? null,
    targetWeekNumber: (row.target_week_number as number | null) ?? null,
    previousSets: (row.previous_sets as number | null) ?? null,
    newSets: (row.new_sets as number | null) ?? null,
    reasonCode: row.reason_code as ReasonCode,
    feedbackSnapshot: row.feedback_snapshot as FeedbackSnapshot,
    status: row.status as AdjustmentStatus,
  }
}

function isStarted(row: MesocycleRow): boolean {
  return row.sets.some((set) => set.completedAt !== null || set.skippedAt !== null)
}

/** Each target set of the row is completed or skipped. */
function isResolved(row: MesocycleRow): boolean {
  return (
    row.sets.filter((set) => set.completedAt !== null || set.skippedAt !== null).length >=
    row.targetSets
  )
}

function byPosition(a: MesocycleRow, b: MesocycleRow): number {
  return a.weekNumber - b.weekNumber || a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex
}

async function fetchMesocycleRows(mesocycleId: string): Promise<MesocycleRow[]> {
  const { data, error } = await supabase
    .from('mesocycle_workout_exercises')
    .select(
      `
      id, exercise_id, order_index, target_sets,
      exercises ( name, muscle_group, secondary_muscle_groups ),
      mesocycle_workouts!inner (
        id, day_number,
        mesocycle_weeks!inner ( week_number, is_deload, mesocycle_id )
      ),
      workout_sets ( set_number, weight, reps, rir, completed_at, skipped_at )
    `,
    )
    .eq('mesocycle_workouts.mesocycle_weeks.mesocycle_id', mesocycleId)

  if (error) throw error

  return ((data ?? []) as unknown as Row[]).map((row) => {
    const workout = row.mesocycle_workouts as Row
    const week = workout.mesocycle_weeks as Row
    const exercise = (row.exercises as Row | null) ?? {}
    return {
      id: row.id as string,
      workoutId: workout.id as string,
      exerciseId: row.exercise_id as string,
      name: (exercise.name as string | undefined) ?? '',
      orderIndex: row.order_index as number,
      targetSets: row.target_sets as number,
      dayNumber: workout.day_number as number,
      weekNumber: week.week_number as number,
      isDeload: week.is_deload as boolean,
      muscleGroup: (exercise.muscle_group as MuscleGroup | undefined) ?? null,
      secondaryMuscleGroups: (exercise.secondary_muscle_groups as MuscleGroup[] | undefined) ?? [],
      sets: ((row.workout_sets as Row[] | null) ?? []).map((set) => ({
        setNumber: set.set_number as number,
        weight: (set.weight as number | null) ?? null,
        reps: (set.reps as number | null) ?? null,
        rir: (set.rir as number | null) ?? null,
        completedAt: (set.completed_at as string | null) ?? null,
        skippedAt: (set.skipped_at as string | null) ?? null,
      })),
    }
  })
}

/** The same exercise can be on a day two times. 0 is the first one. */
function occurrenceOf(rows: MesocycleRow[], row: MesocycleRow) {
  return rows.filter(
    (candidate) =>
      candidate.weekNumber === row.weekNumber &&
      candidate.dayNumber === row.dayNumber &&
      candidate.exerciseId === row.exerciseId &&
      candidate.orderIndex < row.orderIndex,
  ).length
}

/**
 * Rows of the same slot (day + exercise) in training weeks from `fromWeek` on.
 * The position can be different: an edit changes only the open days. A swapped
 * week is not changed by feedback about a different exercise.
 */
function slotRowsFrom(rows: MesocycleRow[], slot: MesocycleRow, fromWeek: number) {
  const occurrence = occurrenceOf(rows, slot)
  return rows
    .filter(
      (row) =>
        !row.isDeload &&
        row.weekNumber >= fromWeek &&
        row.dayNumber === slot.dayNumber &&
        row.exerciseId === slot.exerciseId &&
        occurrenceOf(rows, row) === occurrence,
    )
    .sort(byPosition)
}

/**
 * Change the set count of each row by `delta` (minimum 1 set). Updates `rows`
 * in place. A reduction never goes below the highest completed set of a row,
 * so logged sets are never deleted.
 */
async function applySetDelta(rows: MesocycleRow[], delta: number) {
  for (const row of rows) {
    let newCount = Math.max(1, row.targetSets + delta)
    if (delta < 0) {
      const highestCompleted = row.sets
        .filter((set) => set.completedAt !== null)
        .reduce((max, set) => Math.max(max, set.setNumber), 0)
      newCount = Math.min(row.targetSets, Math.max(newCount, highestCompleted))
    }
    if (newCount === row.targetSets) continue

    const { error } = await supabase
      .from('mesocycle_workout_exercises')
      .update({ target_sets: newCount })
      .eq('id', row.id)
    if (error) throw error

    if (newCount < row.targetSets) {
      const { error: deleteError } = await supabase
        .from('workout_sets')
        .delete()
        .eq('mesocycle_workout_exercise_id', row.id)
        .gt('set_number', newCount)
      if (deleteError) throw deleteError
    }

    row.targetSets = newCount
  }
}

function toError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error
  if (error && typeof error === 'object' && 'message' in error) {
    return new Error(String((error as { message: unknown }).message))
  }
  return new Error(fallback)
}

export const useFeedbackStore = defineStore('feedback', () => {
  async function fetchWorkoutFeedback(input: {
    mesocycleId: string
    workoutId: string
    weekNumber: number
    dayNumber: number
    exerciseRowIds: string[]
  }): Promise<WorkoutFeedback> {
    const result: WorkoutFeedback = {
      muscleGroups: {},
      previousMuscleGroups: [],
      adjustments: [],
      pendingDeload: null,
    }

    const { data: groupRows } = await supabase
      .from('muscle_group_feedback')
      .select('muscle_group, recovery, pump, workload')
      .eq('mesocycle_workout_id', input.workoutId)

    for (const row of Array.isArray(groupRows) ? (groupRows as Row[]) : []) {
      result.muscleGroups[row.muscle_group as MuscleGroup] = {
        recovery: (row.recovery as MuscleGroupFeedback['recovery']) ?? null,
        pump: (row.pump as MuscleGroupFeedback['pump']) ?? null,
        workload: (row.workload as MuscleGroupFeedback['workload']) ?? null,
      }
    }

    try {
      const rows = await fetchMesocycleRows(input.mesocycleId)
      const previous = new Set<MuscleGroup>()
      for (const row of rows) {
        const earlier =
          row.weekNumber < input.weekNumber ||
          (row.weekNumber === input.weekNumber && row.dayNumber < input.dayNumber)
        if (earlier && row.muscleGroup && row.sets.some((set) => set.completedAt !== null)) {
          previous.add(row.muscleGroup)
        }
      }
      result.previousMuscleGroups = [...previous]
    } catch {
      // Unknown history: the recovery question is not asked.
    }

    if (input.exerciseRowIds.length > 0) {
      const { data: adjustmentRows } = await supabase
        .from('volume_adjustments')
        .select('*')
        .in('target_exercise_row_id', input.exerciseRowIds)
        .in('status', ['applied', 'modified'])
      result.adjustments = (Array.isArray(adjustmentRows) ? (adjustmentRows as Row[]) : []).map(
        mapAdjustment,
      )
    }

    const { data: deloadRows } = await supabase
      .from('volume_adjustments')
      .select('*')
      .eq('mesocycle_id', input.mesocycleId)
      .eq('action', 'deload_recommended')
      .eq('status', 'applied')
      .limit(1)
    const deloadRow = Array.isArray(deloadRows) ? (deloadRows as Row[])[0] : undefined
    result.pendingDeload = deloadRow ? mapAdjustment(deloadRow) : null

    return result
  }

  async function saveMuscleGroupFeedback(
    workoutId: string,
    muscleGroup: MuscleGroup,
    patch: Partial<MuscleGroupFeedback>,
  ) {
    const { error } = await supabase.from('muscle_group_feedback').upsert(
      {
        mesocycle_workout_id: workoutId,
        muscle_group: muscleGroup,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'mesocycle_workout_id,muscle_group' },
    )
    return { error }
  }

  async function saveJointPain(mesocycleWorkoutExerciseId: string, jointPain: JointPainRating) {
    const { error } = await supabase.from('exercise_feedback').upsert(
      {
        mesocycle_workout_exercise_id: mesocycleWorkoutExerciseId,
        joint_pain: jointPain,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'mesocycle_workout_exercise_id' },
    )
    return { error }
  }

  /**
   * Run the decision rules for one muscle group of a finished session and
   * bring the adjustment log in line with the result. Safe to call more than
   * once: an unchanged decision changes nothing, a changed decision reverts
   * the old adjustment (if the next session has not started) and applies the
   * new one. Adjustments the user rejected or modified are never touched.
   */
  async function evaluateMuscleGroup(
    input: EvaluateInput,
  ): Promise<{ result: EvaluationResult | null; error: Error | null }> {
    try {
      const rows = await fetchMesocycleRows(input.mesocycleId)

      const { data: markerRows } = await supabase
        .from('exercise_set_markers')
        .select('exercise_id, set_number')
        .eq('mesocycle_id', input.mesocycleId)
      const myoRepSets = new Set(
        (Array.isArray(markerRows) ? (markerRows as Row[]) : []).map(
          (row) => `${row.exercise_id as string}:${row.set_number as number}`,
        ),
      )

      const { data: existingRows, error: existingError } = await supabase
        .from('volume_adjustments')
        .select('*')
        .eq('source_workout_id', input.workoutId)
        .eq('muscle_group', input.muscleGroup)
      if (existingError) throw existingError
      const existingAdjustments = ((existingRows ?? []) as Row[]).map(mapAdjustment)

      // Decide from the state before this session's own applied adjustments,
      // so a second evaluation sees the same input as the first one.
      const ownDelta = new Map<string, number>()
      for (const existing of existingAdjustments) {
        if (
          existing.status === 'applied' &&
          existing.targetExerciseRowId &&
          existing.previousSets !== null &&
          existing.newSets !== null
        ) {
          ownDelta.set(
            existing.targetExerciseRowId,
            (ownDelta.get(existing.targetExerciseRowId) ?? 0) +
              existing.newSets -
              existing.previousSets,
          )
        }
      }

      const later = rows.filter((row) => row.weekNumber > input.weekNumber && !row.isDeload)
      const nextWeekNumber = later.length ? Math.min(...later.map((row) => row.weekNumber)) : null

      const exerciseStates = input.exercises.map((exercise) => {
        const history = rows
          .filter(
            (row) =>
              row.exerciseId === exercise.exerciseId &&
              !row.isDeload &&
              (row.weekNumber < input.weekNumber ||
                (row.weekNumber === input.weekNumber && row.dayNumber <= input.dayNumber)),
          )
          .sort(byPosition)
        const { trend, decreaseStreak } = performanceTrend(
          history.map((row) =>
            scoreSession(
              row.sets.filter(
                (set) =>
                  set.completedAt !== null &&
                  !myoRepSets.has(`${exercise.exerciseId}:${set.setNumber}`),
              ),
            ),
          ),
        )

        const current = rows.find((row) => row.id === exercise.rowId)
        const rirDelta = current
          ? averageRirDelta(
              current.sets.filter((set) => set.completedAt !== null).map((set) => set.rir),
              input.targetRir,
            )
          : null
        const next = current ? slotRowsFrom(rows, current, input.weekNumber + 1)[0] : undefined

        return {
          rowId: exercise.rowId,
          orderIndex: exercise.orderIndex,
          nextSets: next ? next.targetSets - (ownDelta.get(next.id) ?? 0) : null,
          jointPain: exercise.jointPain,
          trend,
          decreaseStreak,
          rirDelta,
        }
      })

      const nextWeekVolume =
        nextWeekNumber === null
          ? null
          : weeklyVolume(
              rows
                .filter((row) => row.weekNumber === nextWeekNumber)
                .map((row) => ({
                  ...row,
                  targetSets: row.targetSets - (ownDelta.get(row.id) ?? 0),
                })),
              input.muscleGroup,
            )

      const firstWeek = !rows.some((row) => !row.isDeload && row.weekNumber < input.weekNumber)

      const decision = decideMuscleGroup({
        muscleGroup: input.muscleGroup,
        ...input.feedback,
        exercises: exerciseStates,
        nextWeekVolume,
        firstWeek,
      })

      interface Desired {
        key: string
        action: AdjustmentAction
        sourceRowId: string | null
        delta: number
        reason: ReasonCode
      }

      const desired: Desired[] = decision.exerciseActions.map((action) => ({
        key: `exercise:${action.rowId}:${action.action}`,
        action: action.action,
        sourceRowId: action.rowId,
        delta: action.action === 'remove_set' ? -1 : 0,
        reason: action.reason,
      }))
      if (decision.volume.action !== 'none') {
        desired.push({
          key: `group:${input.muscleGroup}:${decision.volume.action}`,
          action: decision.volume.action,
          sourceRowId: decision.volume.rowId,
          delta: decision.volume.action === 'add_set' ? 1 : -1,
          reason: decision.volume.reason,
        })
      }
      if (decision.deloadRecommended) {
        desired.push({
          key: `group:${input.muscleGroup}:deload_recommended`,
          action: 'deload_recommended',
          sourceRowId: null,
          delta: 0,
          reason: 'repeated_decrease',
        })
      }

      const kept: Adjustment[] = []
      for (const existing of existingAdjustments) {
        const match = desired.find((item) => item.key === existing.dedupeKey)
        const unchanged = match && match.sourceRowId === existing.sourceExerciseRowId
        // The user decided on it, or nothing changed: leave it alone.
        if (existing.status !== 'applied' || unchanged) {
          kept.push(existing)
          continue
        }

        const target = rows.find((row) => row.id === existing.targetExerciseRowId)
        if (target && isStarted(target)) {
          // The next session has started: too late to revert.
          kept.push(existing)
          continue
        }
        if (target && existing.previousSets !== null && existing.newSets !== null) {
          await applySetDelta(
            slotRowsFrom(rows, target, target.weekNumber),
            existing.previousSets - existing.newSets,
          )
        }
        const { error: deleteError } = await supabase
          .from('volume_adjustments')
          .delete()
          .eq('id', existing.id)
        if (deleteError) throw deleteError
      }

      const exerciseById = new Map(input.exercises.map((exercise) => [exercise.rowId, exercise]))
      const stateById = new Map(exerciseStates.map((state) => [state.rowId, state]))

      // Once the user rejected or modified this session's volume change for the
      // muscle group, the session's volume decision is theirs: do not add another.
      const userDecidedVolume = kept.some(
        (existing) =>
          existing.status !== 'applied' &&
          existing.status !== 'accepted' &&
          (existing.action === 'add_set' || existing.action === 'remove_set') &&
          existing.dedupeKey.startsWith('group:'),
      )

      // One deload recommendation per mesocycle: do not ask again while one is
      // open, or after the user accepted or dismissed one.
      let deloadAlreadyRecommended = false
      if (desired.some((item) => item.action === 'deload_recommended')) {
        const { data: deloadRows } = await supabase
          .from('volume_adjustments')
          .select('id')
          .eq('mesocycle_id', input.mesocycleId)
          .eq('action', 'deload_recommended')
        deloadAlreadyRecommended = Array.isArray(deloadRows) && deloadRows.length > 0
      }

      for (const item of desired) {
        if (kept.some((existing) => existing.dedupeKey === item.key)) continue
        if (userDecidedVolume && item.key.startsWith('group:') && item.delta !== 0) continue
        if (item.action === 'deload_recommended' && deloadAlreadyRecommended) continue

        const source = item.sourceRowId
          ? rows.find((row) => row.id === item.sourceRowId)
          : undefined
        const targets =
          source && item.delta !== 0 ? slotRowsFrom(rows, source, input.weekNumber + 1) : []
        if (item.delta !== 0 && targets.length === 0) continue
        const first = targets[0]

        const exercise = item.sourceRowId ? exerciseById.get(item.sourceRowId) : undefined
        const state = item.sourceRowId ? stateById.get(item.sourceRowId) : undefined
        const snapshot: FeedbackSnapshot = {
          ...input.feedback,
          jointPain: exercise?.jointPain ?? null,
          trend: state?.trend ?? decision.groupTrend,
          rirDelta: state?.rirDelta ?? null,
          exerciseName: exercise?.name ?? null,
        }

        // Write the log row first: the unique key claims the adjustment, so a
        // second submit of the same feedback cannot apply it twice.
        const { data: inserted, error: insertError } = await supabase
          .from('volume_adjustments')
          .insert({
            mesocycle_id: input.mesocycleId,
            source_workout_id: input.workoutId,
            dedupe_key: item.key,
            muscle_group: input.muscleGroup,
            action: item.action,
            source_exercise_row_id: item.sourceRowId,
            target_exercise_row_id: first?.id ?? null,
            target_week_number: first?.weekNumber ?? null,
            previous_sets: first?.targetSets ?? null,
            new_sets: first ? Math.max(1, first.targetSets + item.delta) : null,
            reason_code: item.reason,
            feedback_snapshot: snapshot,
          })
          .select('*')
          .single()

        if (insertError) {
          if ((insertError as { code?: string }).code === UNIQUE_VIOLATION) continue
          throw insertError
        }

        const adjustment = mapAdjustment(inserted as Row)
        try {
          await applySetDelta(targets, item.delta)
        } catch (applyError) {
          await supabase.from('volume_adjustments').delete().eq('id', adjustment.id)
          throw applyError
        }
        kept.push(adjustment)
      }

      return { result: { decision, adjustments: kept }, error: null }
    } catch (error) {
      return { result: null, error: toError(error, 'Could not evaluate feedback.') }
    }
  }

  async function updateStatus(id: string, patch: Row) {
    const { error } = await supabase
      .from('volume_adjustments')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) throw error
  }

  async function changeSlotTo(adjustment: Adjustment, deltaFor: (current: number) => number) {
    if (!adjustment.targetExerciseRowId) return
    const rows = await fetchMesocycleRows(adjustment.mesocycleId)
    const target = rows.find((row) => row.id === adjustment.targetExerciseRowId)
    if (!target) return
    await applySetDelta(slotRowsFrom(rows, target, target.weekNumber), deltaFor(target.targetSets))
  }

  /** Undo an adjustment: restore the previous set count in every later week. */
  async function undoAdjustment(adjustment: Adjustment) {
    try {
      if (adjustment.previousSets !== null) {
        const previous = adjustment.previousSets
        await changeSlotTo(adjustment, (current) => previous - current)
      }
      await updateStatus(adjustment.id, { status: 'rejected' })
      return { error: null }
    } catch (error) {
      return { error: toError(error, 'Could not undo the adjustment.') }
    }
  }

  /** Replace an adjustment's result with a set count the user chose. */
  async function modifyAdjustment(adjustment: Adjustment, newSets: number) {
    const sets = Math.max(1, Math.round(newSets))
    try {
      await changeSlotTo(adjustment, (current) => sets - current)
      await updateStatus(adjustment.id, { status: 'modified', new_sets: sets })
      return { error: null }
    } catch (error) {
      return { error: toError(error, 'Could not change the adjustment.') }
    }
  }

  /** Answer every open deload recommendation of the mesocycle at once. */
  async function resolveDeload(mesocycleId: string, status: 'accepted' | 'rejected') {
    const { error } = await supabase
      .from('volume_adjustments')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('mesocycle_id', mesocycleId)
      .eq('action', 'deload_recommended')
      .eq('status', 'applied')
    return { error: error ? toError(error, 'Could not save the answer.') : null }
  }

  /**
   * Call after the exercise in `rowIds` was swapped for the remaining weeks.
   * Automatic set changes on those rows were about the old exercise: restore
   * the set counts and close the adjustments, so the new exercise starts clean.
   */
  async function releaseAdjustments(rowIds: string[]) {
    if (rowIds.length === 0) return { error: null }
    const { data } = await supabase
      .from('volume_adjustments')
      .select('*')
      .in('target_exercise_row_id', rowIds)
      .eq('status', 'applied')
      .in('action', ['add_set', 'remove_set'])

    for (const adjustment of (Array.isArray(data) ? (data as Row[]) : []).map(mapAdjustment)) {
      const { error } = await undoAdjustment(adjustment)
      if (error) return { error }
    }
    return { error: null }
  }

  /**
   * Evaluate again, with the current rules, the sessions that can still change
   * the next training week: sessions of the last week that has results, when
   * no session of the week after it has started. The first training week is
   * not included, because it never adds volume. Returns true if a session was
   * evaluated.
   */
  async function reevaluateCurrentWeek(
    mesocycleId: string,
  ): Promise<{ evaluated: boolean; error: Error | null }> {
    try {
      const rows = (await fetchMesocycleRows(mesocycleId)).filter((row) => !row.isDeload)
      const weeks = [...new Set(rows.map((row) => row.weekNumber))].sort((a, b) => a - b)
      const startedWeeks = weeks.filter((week) =>
        rows.some((row) => row.weekNumber === week && isStarted(row)),
      )
      const currentWeek = startedWeeks[startedWeeks.length - 1]
      if (currentWeek === undefined || currentWeek === weeks[0]) {
        return { evaluated: false, error: null }
      }
      if (currentWeek === weeks[weeks.length - 1]) return { evaluated: false, error: null }

      const weekRows = rows.filter((row) => row.weekNumber === currentWeek)
      const workoutIds = [...new Set(weekRows.map((row) => row.workoutId))]

      const { data: groupRows, error: groupError } = await supabase
        .from('muscle_group_feedback')
        .select('mesocycle_workout_id, muscle_group, recovery, pump, workload')
        .in('mesocycle_workout_id', workoutIds)
      if (groupError) throw groupError

      const { data: painRows, error: painError } = await supabase
        .from('exercise_feedback')
        .select('mesocycle_workout_exercise_id, joint_pain')
        .in(
          'mesocycle_workout_exercise_id',
          weekRows.map((row) => row.id),
        )
      if (painError) throw painError
      const jointPainByRowId = new Map(
        (Array.isArray(painRows) ? (painRows as Row[]) : []).map((row) => [
          row.mesocycle_workout_exercise_id as string,
          row.joint_pain as JointPainRating,
        ]),
      )

      let evaluated = false
      for (const group of Array.isArray(groupRows) ? (groupRows as Row[]) : []) {
        const muscleGroup = group.muscle_group as MuscleGroup
        const exercises = weekRows
          .filter(
            (row) =>
              row.workoutId === group.mesocycle_workout_id && row.muscleGroup === muscleGroup,
          )
          .sort(byPosition)
        // The session must be finished for this muscle group, as in the feedback sheet.
        if (exercises.length === 0 || !exercises.every(isResolved)) continue

        const { error } = await evaluateMuscleGroup({
          mesocycleId,
          workoutId: group.mesocycle_workout_id as string,
          weekNumber: currentWeek,
          dayNumber: exercises[0]!.dayNumber,
          targetRir: targetRir(currentWeek, weeks.length),
          muscleGroup,
          feedback: {
            recovery: (group.recovery as MuscleGroupFeedback['recovery']) ?? null,
            pump: (group.pump as MuscleGroupFeedback['pump']) ?? null,
            workload: (group.workload as MuscleGroupFeedback['workload']) ?? null,
          },
          exercises: exercises.map((row) => ({
            rowId: row.id,
            exerciseId: row.exerciseId,
            name: row.name,
            orderIndex: row.orderIndex,
            jointPain: jointPainByRowId.get(row.id) ?? null,
          })),
        })
        if (error) throw error
        evaluated = true
      }
      return { evaluated, error: null }
    } catch (error) {
      return { evaluated: false, error: toError(error, 'Could not evaluate feedback again.') }
    }
  }

  /** Rules version that each mesocycle was last evaluated with, on this device. */
  const evaluatedRules = useStorage<Record<string, number>>('sensei:progression-rules', {})

  /**
   * Run `reevaluateCurrentWeek` one time for each mesocycle and rules version.
   * A failed run is not recorded, so the next call tries again. Returns true
   * if set counts can be different after the call.
   */
  async function reevaluateOnce(mesocycleId: string): Promise<boolean> {
    if (evaluatedRules.value[mesocycleId] === RULES_VERSION) return false
    const { evaluated, error } = await reevaluateCurrentWeek(mesocycleId)
    if (error) return false
    evaluatedRules.value = { ...evaluatedRules.value, [mesocycleId]: RULES_VERSION }
    return evaluated
  }

  return {
    reevaluateCurrentWeek,
    reevaluateOnce,
    fetchWorkoutFeedback,
    saveMuscleGroupFeedback,
    saveJointPain,
    evaluateMuscleGroup,
    undoAdjustment,
    modifyAdjustment,
    resolveDeload,
    releaseAdjustments,
  }
})
