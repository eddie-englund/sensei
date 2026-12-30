import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import { suggestSet } from '@/utils/progression/suggest'
import { targetRir } from '@/utils/progression/rir'
import { PROGRESSION_CONFIG } from '@/utils/progression/config'
import {
  DELOAD_CONFIG,
  deloadSet,
  deloadSetCounts,
  pickDeloadReference,
} from '@/utils/progression/deload'
import { matchSlotRows, withStartingSets, type SlotRow } from '@/utils/planStructure'
import { matchTargetReps } from '@/utils/myoRepMatch'
import type { JointPainRating, MuscleGroup } from '@/utils/progression/types'

type Row = Record<string, unknown>

interface SetRow {
  set_number: number
  weight: number | null
  reps: number | null
  rir?: number | null
  completed_at: string | null
  skipped_at: string | null
}

interface WeekNoteRow {
  content: string
}

export interface ExerciseRow {
  id: string
  order_index: number
  target_sets: number
  workout_sets: SetRow[]
  exercises?: { muscle_group: string | null } | null
}

export interface WorkoutRow {
  id: string
  day_number: number
  name: string
  mesocycle_workout_exercises: ExerciseRow[]
}

export interface WeekRow {
  id: string
  week_number: number
  is_deload: boolean
  mesocycle_workouts: WorkoutRow[]
}

interface ActiveMesocycle {
  id: string
  name: string
  clonedFromId: string | null
}

export type WorkoutStatus = 'complete' | 'current' | 'upcoming'

export interface WorkoutSummary {
  id: string
  dayNumber: number
  name: string
  status: WorkoutStatus
}

export interface WeekSummary {
  weekNumber: number
  isDeload: boolean
  workouts: WorkoutSummary[]
}

export type SetMarker = 'myo_rep' | 'myo_rep_match'

export interface SetViewModel {
  setNumber: number
  weight: number | null
  reps: number | null
  completedAt: string | null
  skippedAt: string | null
  weightPrefill: number | null
  repsPlaceholder: number | null
  repsPrefill: number | null
  marker: SetMarker | null
  /** Reps in reserve recorded for the set. */
  rir: number | null
  /** The weight prefill is the reference weight plus one increment. */
  weightIncreased: boolean
}

export interface ExerciseNote {
  content: string
  pinned: boolean
}

export interface ExerciseDetail {
  id: string
  exerciseId: string
  name: string
  orderIndex: number
  targetSets: number
  /** Adjacent exercises with the same number form a superset. Null: done alone. */
  supersetGroup?: number | null
  sets: SetViewModel[]
  note: ExerciseNote | null
  muscleGroup: MuscleGroup | null
  secondaryMuscleGroups: MuscleGroup[]
  jointPain: JointPainRating | null
}

export interface WorkoutDetail {
  id: string
  mesocycleId: string
  mesocycleName: string
  /** False: the user ended or replaced the mesocycle. Its workouts are read-only. */
  mesocycleActive: boolean
  /** The template that the mesocycle belongs to. */
  templateId?: string | null
  dayNumber: number
  name: string
  weekNumber: number
  isDeload: boolean
  /** Target reps in reserve for this week, null when unknown. A minimum in a deload week. */
  targetRir: number | null
  complete: boolean
  exercises: ExerciseDetail[]
}

export interface ExerciseHistorySet {
  setNumber: number
  weight: number
  reps: number
}

export interface ExerciseHistoryEntry {
  mesocycleWorkoutExerciseId: string
  mesocycleName: string
  weekNumber: number
  isDeload: boolean
  workoutName: string
  loggedAt: string
  sets: ExerciseHistorySet[]
}

function isSetResolved(set: SetRow): boolean {
  return set.completed_at !== null || set.skipped_at !== null
}

function isExerciseComplete(exercise: ExerciseRow): boolean {
  const loggedCount = exercise.workout_sets.filter(isSetResolved).length
  return loggedCount >= exercise.target_sets
}

export function isWorkoutComplete(workout: WorkoutRow): boolean {
  return workout.mesocycle_workout_exercises.every(isExerciseComplete)
}

export function sortStructure(weeks: WeekRow[]) {
  weeks.sort((a, b) => a.week_number - b.week_number)
  for (const week of weeks) {
    week.mesocycle_workouts.sort((a, b) => a.day_number - b.day_number)
    for (const workout of week.mesocycle_workouts) {
      workout.mesocycle_workout_exercises.sort((a, b) => a.order_index - b.order_index)
    }
  }
}

/**
 * A deload week keeps its normal set counts in the database. The app shows and
 * completes it with the decreased counts, so the week can stop being a deload
 * (the mesocycle gets longer) with no data to restore.
 */
export function applyDeloadSetCounts(weeks: WeekRow[]) {
  for (const week of weeks) {
    if (!week.is_deload) continue
    for (const workout of week.mesocycle_workouts) {
      const counts = deloadSetCounts(
        workout.mesocycle_workout_exercises.map((exercise) => ({
          muscleGroup: exercise.exercises?.muscle_group ?? null,
          targetSets: exercise.target_sets,
        })),
      )
      workout.mesocycle_workout_exercises.forEach((exercise, index) => {
        exercise.target_sets = counts[index]!
      })
    }
  }
}

function findCurrentWorkout(weeks: WeekRow[]): {
  workoutId: string | null
  mesocycleComplete: boolean
} {
  for (const week of weeks) {
    for (const workout of week.mesocycle_workouts) {
      if (!isWorkoutComplete(workout)) {
        return { workoutId: workout.id, mesocycleComplete: false }
      }
    }
  }
  return { workoutId: null, mesocycleComplete: weeks.length > 0 }
}

function buildWeekSummaries(weeks: WeekRow[]): WeekSummary[] {
  const current = findCurrentWorkout(weeks)

  return weeks.map((week) => ({
    weekNumber: week.week_number,
    isDeload: week.is_deload,
    workouts: week.mesocycle_workouts.map((workout) => ({
      id: workout.id,
      dayNumber: workout.day_number,
      name: workout.name,
      status: isWorkoutComplete(workout)
        ? 'complete'
        : workout.id === current.workoutId
          ? 'current'
          : 'upcoming',
    })),
  }))
}

interface TemplateExercise {
  exercise_id: string
  order_index: number
  target_sets: number
  superset_group: number | null
}

interface TemplateWorkout {
  day_number: number
  name: string
  mesocycle_workout_exercises: TemplateExercise[]
}

/** The workouts that a new week starts with: see withStartingSets. */
async function fetchNewestPattern(currentWeeks: WeekRow[]): Promise<TemplateWorkout[]> {
  const firstWeekId = currentWeeks[0]?.id
  const lastWeekId = currentWeeks[currentWeeks.length - 1]?.id
  if (!firstWeekId || !lastWeekId) return []

  const { data } = await supabase
    .from('mesocycle_workouts')
    .select(
      'mesocycle_week_id, day_number, name, mesocycle_workout_exercises ( exercise_id, order_index, target_sets, superset_group )',
    )
    .in('mesocycle_week_id', [...new Set([firstWeekId, lastWeekId])])
    .order('day_number')

  const rows = (data ?? []) as unknown as (TemplateWorkout & { mesocycle_week_id: string })[]
  return rows
    .filter((workout) => workout.mesocycle_week_id === lastWeekId)
    .map((workout) => ({
      ...workout,
      mesocycle_workout_exercises: withStartingSets(
        workout.mesocycle_workout_exercises,
        rows.find(
          (candidate) =>
            candidate.mesocycle_week_id === firstWeekId &&
            candidate.day_number === workout.day_number,
        )?.mesocycle_workout_exercises ?? [],
      ),
    }))
}

async function lengthenMesocycle(
  mesocycleId: string,
  currentWeeks: WeekRow[],
  currentCount: number,
  newWeekCount: number,
) {
  const template = await fetchNewestPattern(currentWeeks)
  if (template.length === 0) return

  const oldLastWeek = currentWeeks.find((week) => week.week_number === currentCount)
  if (oldLastWeek?.is_deload) {
    await supabase.from('mesocycle_weeks').update({ is_deload: false }).eq('id', oldLastWeek.id)
  }

  const weekNumbers = Array.from(
    { length: newWeekCount - currentCount },
    (_, i) => currentCount + 1 + i,
  )

  const { data: insertedWeeks, error: weeksError } = await supabase
    .from('mesocycle_weeks')
    .insert(
      weekNumbers.map((weekNumber) => ({
        mesocycle_id: mesocycleId,
        week_number: weekNumber,
        is_deload: weekNumber === newWeekCount,
      })),
    )
    .select('id,week_number')

  if (weeksError || !insertedWeeks) throw weeksError ?? new Error('Could not add weeks.')

  const workoutRows = insertedWeeks.flatMap((week) =>
    template.map((workout) => ({
      mesocycle_week_id: week.id,
      day_number: workout.day_number,
      name: workout.name,
    })),
  )

  const { data: insertedWorkouts, error: workoutsError } = await supabase
    .from('mesocycle_workouts')
    .insert(workoutRows)
    .select('id,mesocycle_week_id,day_number')

  if (workoutsError || !insertedWorkouts)
    throw workoutsError ?? new Error('Could not add workouts.')

  const templateByDayNumber = new Map(template.map((workout) => [workout.day_number, workout]))

  const exerciseRows = insertedWorkouts.flatMap((workout) => {
    const templateWorkout = templateByDayNumber.get(workout.day_number)
    return (templateWorkout?.mesocycle_workout_exercises ?? []).map((exercise) => ({
      mesocycle_workout_id: workout.id,
      exercise_id: exercise.exercise_id,
      order_index: exercise.order_index,
      target_sets: exercise.target_sets,
      superset_group: exercise.superset_group ?? null,
    }))
  })

  if (exerciseRows.length > 0) {
    const { error: exercisesError } = await supabase
      .from('mesocycle_workout_exercises')
      .insert(exerciseRows)
    if (exercisesError) throw exercisesError
  }
}

async function shortenMesocycle(
  mesocycleId: string,
  currentWeeks: WeekRow[],
  newWeekCount: number,
) {
  const { error: deleteError } = await supabase
    .from('mesocycle_weeks')
    .delete()
    .eq('mesocycle_id', mesocycleId)
    .gt('week_number', newWeekCount)

  if (deleteError) throw deleteError

  const newLastWeek = currentWeeks.find((week) => week.week_number === newWeekCount)
  if (newLastWeek && !newLastWeek.is_deload) {
    const { error: updateError } = await supabase
      .from('mesocycle_weeks')
      .update({ is_deload: true })
      .eq('id', newLastWeek.id)
    if (updateError) throw updateError
  }
}

async function resolveReferenceWeekId(
  mesocycleId: string,
  weekNumber: number,
  clonedFromId: string | null,
): Promise<string | null> {
  if (weekNumber > 1) {
    const { data } = await supabase
      .from('mesocycle_weeks')
      .select('id')
      .eq('mesocycle_id', mesocycleId)
      .eq('week_number', weekNumber - 1)
      .maybeSingle()
    return (data?.id as string | undefined) ?? null
  }

  if (clonedFromId) {
    const { data } = await supabase
      .from('mesocycle_weeks')
      .select('id')
      .eq('mesocycle_id', clonedFromId)
      .eq('is_deload', false)
      .order('week_number', { ascending: false })
      .limit(1)
      .maybeSingle()
    return (data?.id as string | undefined) ?? null
  }

  return null
}

function deloadReferenceFor(sets: Map<number, SetRow> | undefined, setNumber: number) {
  const reference = pickDeloadReference(sets, setNumber)
  return reference
    ? { weight: reference.weight, reps: reference.reps, rir: reference.rir ?? null }
    : undefined
}

export const useWorkoutsStore = defineStore('workouts', () => {
  const activeMesocycle = ref<ActiveMesocycle | null>(null)
  const structure = ref<WeekRow[]>([])
  const loading = ref(false)

  const currentWorkout = computed(() => findCurrentWorkout(structure.value))
  const weekSummaries = computed(() => buildWeekSummaries(structure.value))

  async function fetchActiveMesocycle() {
    const auth = useAuthStore()
    if (!auth.user) return

    const { data } = await supabase
      .from('mesocycles')
      .select('id,name,cloned_from_id')
      .eq('created_by', auth.user.id)
      .eq('is_active', true)
      .maybeSingle()

    activeMesocycle.value = data
      ? { id: data.id, name: data.name, clonedFromId: data.cloned_from_id }
      : null
  }

  /** Null: the answer is not known, for example because there is no connection. */
  async function isMesocycleActive(mesocycleId: string): Promise<boolean | null> {
    const { data, error } = await supabase
      .from('mesocycles')
      .select('is_active')
      .eq('id', mesocycleId)
      .maybeSingle()

    return error || !data ? null : (data.is_active as boolean)
  }

  async function fetchActiveMesocycleStructure() {
    if (!activeMesocycle.value) {
      structure.value = []
      return
    }

    loading.value = true

    const { data } = await supabase
      .from('mesocycle_weeks')
      .select(
        `
        id,
        week_number,
        is_deload,
        mesocycle_workouts (
          id,
          day_number,
          name,
          mesocycle_workout_exercises (
            id,
            order_index,
            target_sets,
            exercises ( muscle_group ),
            workout_sets ( id, set_number, completed_at, skipped_at )
          )
        )
      `,
      )
      .eq('mesocycle_id', activeMesocycle.value.id)

    const weeks = (data ?? []) as unknown as WeekRow[]
    sortStructure(weeks)
    applyDeloadSetCounts(weeks)
    structure.value = weeks

    loading.value = false
  }

  async function fetchWorkoutDetail(workoutId: string): Promise<WorkoutDetail | null> {
    const { data: workoutRow } = await supabase
      .from('mesocycle_workouts')
      .select(
        `
        id, day_number, name,
        mesocycle_weeks (
          id, week_number, is_deload, mesocycle_id,
          mesocycles ( id, name, cloned_from_id, template_id, is_active )
        )
      `,
      )
      .eq('id', workoutId)
      .single()

    if (!workoutRow) return null

    const week = workoutRow.mesocycle_weeks as unknown as Row
    const mesocycle = week.mesocycles as unknown as Row
    const weekNumber = week.week_number as number
    const isDeload = week.is_deload as boolean
    const mesocycleId = mesocycle.id as string
    const clonedFromId = (mesocycle.cloned_from_id as string | null) ?? null

    const { data: exerciseRows } = await supabase
      .from('mesocycle_workout_exercises')
      .select(
        `
        id, exercise_id, order_index, target_sets, superset_group,
        exercises ( name, muscle_group, secondary_muscle_groups ),
        workout_sets ( set_number, weight, reps, rir, completed_at, skipped_at ),
        exercise_week_notes ( content ),
        exercise_feedback ( joint_pain )
      `,
      )
      .eq('mesocycle_workout_id', workoutId)
      .order('order_index', { ascending: true })

    const exercises = (exerciseRows ?? []) as unknown as (Row & {
      exercises: Row
      workout_sets: SetRow[]
      exercise_week_notes: WeekNoteRow | null
      exercise_feedback?: { joint_pain: JointPainRating } | null
    })[]

    const { data: weekRows } = await supabase
      .from('mesocycle_weeks')
      .select('week_number, is_deload')
      .eq('mesocycle_id', mesocycleId)
    const trainingWeekCount = Array.isArray(weekRows)
      ? weekRows.filter((row) => !row.is_deload).length
      : 0
    const currentTargetRir = isDeload
      ? DELOAD_CONFIG.minRir
      : targetRir(weekNumber, trainingWeekCount, isDeload)
    // Week 1 of a cloned mesocycle refers to the last training week of the source,
    // which ran at the end of its RIR ramp.
    const referenceTargetRir =
      weekNumber > 1 ? targetRir(weekNumber - 1, trainingWeekCount) : PROGRESSION_CONFIG.endRir

    const exerciseIds = [...new Set(exercises.map((exercise) => exercise.exercise_id as string))]

    const { data: pinnedNoteRows } =
      exerciseIds.length > 0
        ? await supabase
            .from('exercise_pinned_notes')
            .select('exercise_id, content')
            .eq('mesocycle_id', mesocycleId)
            .in('exercise_id', exerciseIds)
        : { data: [] }

    const pinnedByExerciseId = new Map(
      (pinnedNoteRows ?? []).map((row) => [row.exercise_id as string, row.content as string]),
    )

    const { data: markerRows } =
      exerciseIds.length > 0
        ? await supabase
            .from('exercise_set_markers')
            .select('exercise_id, set_number, marker_type')
            .eq('mesocycle_id', mesocycleId)
            .in('exercise_id', exerciseIds)
        : { data: [] }

    const markerByExerciseAndSet = new Map<string, SetMarker>()
    for (const row of markerRows ?? []) {
      markerByExerciseAndSet.set(
        `${row.exercise_id as string}:${row.set_number as number}`,
        row.marker_type as SetMarker,
      )
    }

    const refWeekId = await resolveReferenceWeekId(mesocycleId, weekNumber, clonedFromId)

    // Matched by exercise, not by position: the weeks of a mesocycle can have a
    // different order. The same exercise can be in a workout two times.
    const referencesByExerciseId = new Map<string, Map<number, SetRow>[]>()

    if (refWeekId) {
      const { data: refWorkout } = await supabase
        .from('mesocycle_workouts')
        .select('id')
        .eq('mesocycle_week_id', refWeekId)
        .eq('day_number', workoutRow.day_number)
        .maybeSingle()

      if (refWorkout) {
        const { data: refExerciseRows } = await supabase
          .from('mesocycle_workout_exercises')
          .select(
            'order_index, exercise_id, workout_sets ( set_number, weight, reps, rir, completed_at )',
          )
          .eq('mesocycle_workout_id', refWorkout.id)

        const refExercises = (refExerciseRows ?? []) as unknown as (Row & {
          workout_sets: SetRow[]
        })[]
        refExercises.sort((a, b) => (a.order_index as number) - (b.order_index as number))
        for (const refExercise of refExercises) {
          const setsByNumber = new Map<number, SetRow>()
          for (const set of refExercise.workout_sets) {
            if (set.completed_at !== null) {
              setsByNumber.set(set.set_number, set)
            }
          }
          const refExerciseId = refExercise.exercise_id as string
          referencesByExerciseId.set(refExerciseId, [
            ...(referencesByExerciseId.get(refExerciseId) ?? []),
            setsByNumber,
          ])
        }
      }
    }

    // The deload week has fewer sets than the database row: see applyDeloadSetCounts.
    const deloadCounts = isDeload
      ? deloadSetCounts(
          exercises.map((exercise) => ({
            muscleGroup: (exercise.exercises.muscle_group as string | undefined) ?? null,
            targetSets: exercise.target_sets as number,
          })),
        )
      : null

    const exerciseDetails: ExerciseDetail[] = exercises.map((exercise, exerciseIndex) => {
      const exerciseId = exercise.exercise_id as string
      const orderIndex = exercise.order_index as number
      const targetSets = deloadCounts?.[exerciseIndex] ?? (exercise.target_sets as number)
      const loggedByNumber = new Map<number, SetRow>()
      for (const set of exercise.workout_sets) {
        loggedByNumber.set(set.set_number, set)
      }
      const occurrence = exercises
        .slice(0, exerciseIndex)
        .filter((candidate) => candidate.exercise_id === exerciseId).length
      const referenceSets = referencesByExerciseId.get(exerciseId)?.[occurrence]

      const setNumbers = new Set<number>()
      for (let n = 1; n <= targetSets; n++) setNumbers.add(n)
      for (const n of loggedByNumber.keys()) setNumbers.add(n)

      const builtSets: SetViewModel[] = Array.from(setNumbers)
        .sort((a, b) => a - b)
        .map((setNumber) => {
          const logged = loggedByNumber.get(setNumber)
          const reference = referenceSets?.get(setNumber)
          const marker = markerByExerciseAndSet.get(`${exerciseId}:${setNumber}`) ?? null
          // The deload week has no automatic increases: it decreases the
          // results of the week before.
          const deload =
            isDeload && !logged
              ? deloadSet(deloadReferenceFor(referenceSets, setNumber), referenceTargetRir)
              : null
          const suggestion =
            logged || isDeload
              ? null
              : suggestSet(
                  reference
                    ? { weight: reference.weight, reps: reference.reps, rir: reference.rir ?? null }
                    : undefined,
                  referenceTargetRir,
                )
          return {
            setNumber,
            weight: logged?.weight ?? null,
            reps: logged?.reps ?? null,
            completedAt: logged?.completed_at ?? null,
            skippedAt: logged?.skipped_at ?? null,
            weightPrefill: deload?.weight ?? suggestion?.weightPrefill ?? null,
            repsPlaceholder: deload?.reps ?? suggestion?.repsPlaceholder ?? null,
            weightIncreased: suggestion?.weightIncreased ?? false,
            rir: logged?.rir ?? null,
            repsPrefill: isDeload
              ? (deload?.reps ?? null)
              : marker === 'myo_rep_match' && !logged && reference?.reps != null
                ? reference.reps
                : null,
            marker,
          }
        })

      // A match set copies the nearest set before it in this workout. Last
      // week's reps are only the estimate until that set is logged.
      const sets = isDeload
        ? builtSets
        : builtSets.map((set) =>
            set.marker === 'myo_rep_match' && set.completedAt === null && set.skippedAt === null
              ? {
                  ...set,
                  repsPrefill: matchTargetReps(builtSets, set.setNumber) ?? set.repsPrefill,
                }
              : set,
          )

      const pinnedContent = pinnedByExerciseId.get(exerciseId)
      const weekContent = exercise.exercise_week_notes?.content
      const note: ExerciseNote | null =
        pinnedContent !== undefined
          ? { content: pinnedContent, pinned: true }
          : weekContent !== undefined
            ? { content: weekContent, pinned: false }
            : null

      return {
        id: exercise.id as string,
        exerciseId,
        name: exercise.exercises.name as string,
        orderIndex,
        targetSets,
        supersetGroup: (exercise.superset_group as number | null | undefined) ?? null,
        sets,
        note,
        muscleGroup: (exercise.exercises.muscle_group as MuscleGroup | undefined) ?? null,
        secondaryMuscleGroups:
          (exercise.exercises.secondary_muscle_groups as MuscleGroup[] | undefined) ?? [],
        jointPain: exercise.exercise_feedback?.joint_pain ?? null,
      }
    })

    return {
      id: workoutRow.id,
      mesocycleId,
      mesocycleName: mesocycle.name as string,
      mesocycleActive: mesocycle.is_active !== false,
      templateId: (mesocycle.template_id as string | null | undefined) ?? null,
      dayNumber: workoutRow.day_number,
      name: workoutRow.name,
      weekNumber,
      isDeload,
      targetRir: currentTargetRir,
      complete: exercises.every((exercise, exerciseIndex) =>
        isExerciseComplete({
          id: exercise.id as string,
          order_index: exercise.order_index as number,
          target_sets: deloadCounts?.[exerciseIndex] ?? (exercise.target_sets as number),
          workout_sets: exercise.workout_sets,
        }),
      ),
      exercises: exerciseDetails,
    }
  }

  async function fetchExerciseHistory(exerciseId: string): Promise<ExerciseHistoryEntry[]> {
    const auth = useAuthStore()
    if (!auth.user) return []

    const { data } = await supabase
      .from('mesocycle_workout_exercises')
      .select(
        `
        id,
        mesocycle_workouts!inner (
          name,
          mesocycle_weeks!inner (
            week_number, is_deload,
            mesocycles!inner ( name, created_by )
          )
        ),
        workout_sets ( set_number, weight, reps, completed_at )
      `,
      )
      .eq('exercise_id', exerciseId)
      .eq('mesocycle_workouts.mesocycle_weeks.mesocycles.created_by', auth.user.id)

    interface HistoryRow {
      id: string
      mesocycle_workouts: {
        name: string
        mesocycle_weeks: {
          week_number: number
          is_deload: boolean
          mesocycles: { name: string }
        }
      }
      workout_sets: SetRow[]
    }

    const rows = (data ?? []) as unknown as HistoryRow[]

    const entries: ExerciseHistoryEntry[] = []
    for (const row of rows) {
      const loggedSets = row.workout_sets
        .filter((set) => set.completed_at !== null)
        .sort((a, b) => a.set_number - b.set_number)
      if (loggedSets.length === 0) continue

      const loggedAt = loggedSets.reduce(
        (latest, set) => (set.completed_at! > latest ? set.completed_at! : latest),
        loggedSets[0]!.completed_at!,
      )

      const week = row.mesocycle_workouts.mesocycle_weeks
      entries.push({
        mesocycleWorkoutExerciseId: row.id,
        mesocycleName: week.mesocycles.name,
        weekNumber: week.week_number,
        isDeload: week.is_deload,
        workoutName: row.mesocycle_workouts.name,
        loggedAt,
        sets: loggedSets.map((set) => ({
          setNumber: set.set_number,
          weight: set.weight as number,
          reps: set.reps as number,
        })),
      })
    }

    entries.sort((a, b) => (a.loggedAt < b.loggedAt ? 1 : a.loggedAt > b.loggedAt ? -1 : 0))
    return entries
  }

  async function updateMesocycleLength(newWeekCount: number) {
    if (!activeMesocycle.value) return { error: new Error('No active mesocycle.') }
    if (newWeekCount < 1) return { error: null }

    const mesocycleId = activeMesocycle.value.id
    const currentWeeks = structure.value
    const currentCount = currentWeeks.length
    if (newWeekCount === currentCount) return { error: null }

    try {
      if (newWeekCount > currentCount) {
        await lengthenMesocycle(mesocycleId, currentWeeks, currentCount, newWeekCount)
      } else {
        await shortenMesocycle(mesocycleId, currentWeeks, newWeekCount)
      }
      await fetchActiveMesocycleStructure()
      return { error: null }
    } catch (error) {
      return {
        error: error instanceof Error ? error : new Error('Could not update mesocycle length.'),
      }
    }
  }

  async function endMesocycle() {
    if (!activeMesocycle.value) return { error: new Error('No active mesocycle.') }

    const { error } = await supabase
      .from('mesocycles')
      .update({ is_active: false })
      .eq('id', activeMesocycle.value.id)

    if (error) return { error }

    activeMesocycle.value = null
    structure.value = []
    return { error: null }
  }

  async function logSet(input: {
    mesocycleWorkoutExerciseId: string
    setNumber: number
    weight: number
    reps: number
    rir?: number | null
  }) {
    const { error } = await supabase.from('workout_sets').upsert(
      {
        mesocycle_workout_exercise_id: input.mesocycleWorkoutExerciseId,
        set_number: input.setNumber,
        weight: input.weight,
        reps: input.reps,
        rir: input.rir ?? null,
        completed_at: new Date().toISOString(),
      },
      { onConflict: 'mesocycle_workout_exercise_id,set_number' },
    )

    return { error }
  }

  /** The row itself and the rows of the same slot in the later weeks: see matchSlotRows. */
  async function findMatchingSlotRows(mesocycleWorkoutExerciseId: string) {
    const { data: current, error: currentError } = await supabase
      .from('mesocycle_workout_exercises')
      .select(
        `
        id, exercise_id, order_index,
        mesocycle_workouts!inner (
          day_number,
          mesocycle_weeks!inner ( week_number, mesocycle_id )
        )
      `,
      )
      .eq('id', mesocycleWorkoutExerciseId)
      .single()

    if (currentError || !current) {
      return { rows: null, error: currentError ?? new Error('Exercise not found') }
    }

    const workout = current.mesocycle_workouts as unknown as Row
    const week = workout.mesocycle_weeks as unknown as Row

    const { data: dayRows, error: dayError } = await supabase
      .from('mesocycle_workout_exercises')
      .select(
        `
        id, exercise_id, order_index, target_sets,
        mesocycle_workouts!inner (
          day_number,
          mesocycle_weeks!inner ( week_number, mesocycle_id )
        )
      `,
      )
      .eq('mesocycle_workouts.day_number', workout.day_number as number)
      .eq('mesocycle_workouts.mesocycle_weeks.mesocycle_id', week.mesocycle_id as string)
      .gte('mesocycle_workouts.mesocycle_weeks.week_number', week.week_number as number)

    if (dayError || !dayRows) {
      return {
        rows: null,
        error: dayError ?? new Error('Could not load following weeks.'),
      }
    }

    const toSlotRow = (row: Row): SlotRow & { target_sets: number } => ({
      id: row.id as string,
      exercise_id: row.exercise_id as string,
      order_index: row.order_index as number,
      target_sets: row.target_sets as number,
      week_number: ((row.mesocycle_workouts as Row).mesocycle_weeks as Row).week_number as number,
    })

    return {
      rows: matchSlotRows(
        toSlotRow(current as unknown as Row),
        (dayRows as unknown as Row[]).map(toSlotRow),
      ),
      error: null,
    }
  }

  async function addSet(mesocycleWorkoutExerciseId: string, currentTargetSets: number) {
    const { rows, error: rowsError } = await findMatchingSlotRows(mesocycleWorkoutExerciseId)
    if (rowsError || !rows) return { targetSets: null, error: rowsError }

    const results = await Promise.all(
      rows.map((row) =>
        supabase
          .from('mesocycle_workout_exercises')
          .update({ target_sets: row.target_sets + 1 })
          .eq('id', row.id),
      ),
    )

    const error = results.find((result) => result.error)?.error ?? null
    return { targetSets: error ? null : currentTargetSets + 1, error }
  }

  async function removeSet(
    mesocycleWorkoutExerciseId: string,
    currentTargetSets: number,
    scope: 'week' | 'mesocycle' = 'week',
  ) {
    if (currentTargetSets <= 1) {
      return { targetSets: null, error: new Error('Cannot remove the only set.') }
    }

    if (scope === 'week') {
      const targetSets = currentTargetSets - 1
      const { error } = await supabase
        .from('mesocycle_workout_exercises')
        .update({ target_sets: targetSets })
        .eq('id', mesocycleWorkoutExerciseId)
      if (error) return { targetSets: null, error }

      const { error: deleteError } = await supabase
        .from('workout_sets')
        .delete()
        .eq('mesocycle_workout_exercise_id', mesocycleWorkoutExerciseId)
        .eq('set_number', currentTargetSets)

      return { targetSets, error: deleteError }
    }

    const { rows, error: rowsError } = await findMatchingSlotRows(mesocycleWorkoutExerciseId)
    if (rowsError || !rows) return { targetSets: null, error: rowsError }

    const affectedRows = rows.filter((row) => row.target_sets > 1)

    const updateResults = await Promise.all(
      affectedRows.map((row) =>
        supabase
          .from('mesocycle_workout_exercises')
          .update({ target_sets: row.target_sets - 1 })
          .eq('id', row.id),
      ),
    )
    const updateError = updateResults.find((result) => result.error)?.error ?? null
    if (updateError) return { targetSets: null, error: updateError }

    const deleteResults = await Promise.all(
      affectedRows.map((row) =>
        supabase
          .from('workout_sets')
          .delete()
          .eq('mesocycle_workout_exercise_id', row.id)
          .eq('set_number', row.target_sets),
      ),
    )
    const deleteError = deleteResults.find((result) => result.error)?.error ?? null

    return { targetSets: currentTargetSets - 1, error: deleteError }
  }

  async function unlogSet(mesocycleWorkoutExerciseId: string, setNumber: number) {
    const { error } = await supabase
      .from('workout_sets')
      .update({ completed_at: null })
      .eq('mesocycle_workout_exercise_id', mesocycleWorkoutExerciseId)
      .eq('set_number', setNumber)

    return { error }
  }

  /** Changes the RIR of a set that is logged already. */
  async function updateSetRir(
    mesocycleWorkoutExerciseId: string,
    setNumber: number,
    rir: number | null,
  ) {
    const { error } = await supabase
      .from('workout_sets')
      .update({ rir })
      .eq('mesocycle_workout_exercise_id', mesocycleWorkoutExerciseId)
      .eq('set_number', setNumber)

    return { error }
  }

  async function skipSet(mesocycleWorkoutExerciseId: string, setNumber: number) {
    const { error } = await supabase.from('workout_sets').upsert(
      {
        mesocycle_workout_exercise_id: mesocycleWorkoutExerciseId,
        set_number: setNumber,
        weight: null,
        reps: null,
        completed_at: null,
        skipped_at: new Date().toISOString(),
      },
      { onConflict: 'mesocycle_workout_exercise_id,set_number' },
    )

    return { error }
  }

  async function unskipSet(mesocycleWorkoutExerciseId: string, setNumber: number) {
    const { error } = await supabase
      .from('workout_sets')
      .update({ skipped_at: null })
      .eq('mesocycle_workout_exercise_id', mesocycleWorkoutExerciseId)
      .eq('set_number', setNumber)

    return { error }
  }

  async function setSetMarker(input: {
    mesocycleId: string
    exerciseId: string
    setNumber: number
    marker: SetMarker | null
  }) {
    if (input.marker === null) {
      const { error } = await supabase
        .from('exercise_set_markers')
        .delete()
        .eq('mesocycle_id', input.mesocycleId)
        .eq('exercise_id', input.exerciseId)
        .eq('set_number', input.setNumber)
      return { error }
    }

    const { error } = await supabase.from('exercise_set_markers').upsert(
      {
        mesocycle_id: input.mesocycleId,
        exercise_id: input.exerciseId,
        set_number: input.setNumber,
        marker_type: input.marker,
      },
      { onConflict: 'mesocycle_id,exercise_id,set_number' },
    )
    return { error }
  }

  interface ExerciseNoteInput {
    mesocycleWorkoutExerciseId: string
    mesocycleId: string
    exerciseId: string
    content: string
  }

  async function deleteExerciseNote(input: ExerciseNoteInput) {
    const { error: weekError } = await supabase
      .from('exercise_week_notes')
      .delete()
      .eq('mesocycle_workout_exercise_id', input.mesocycleWorkoutExerciseId)
    if (weekError) return { error: weekError }

    const { error: pinnedError } = await supabase
      .from('exercise_pinned_notes')
      .delete()
      .eq('mesocycle_id', input.mesocycleId)
      .eq('exercise_id', input.exerciseId)

    return { error: pinnedError }
  }

  async function saveExerciseNote(input: ExerciseNoteInput & { pinned: boolean }) {
    const content = input.content.trim()
    if (!content) return deleteExerciseNote(input)

    if (input.pinned) {
      const { error } = await supabase
        .from('exercise_pinned_notes')
        .upsert(
          { mesocycle_id: input.mesocycleId, exercise_id: input.exerciseId, content },
          { onConflict: 'mesocycle_id,exercise_id' },
        )
      if (error) return { error }

      const { error: cleanupError } = await supabase
        .from('exercise_week_notes')
        .delete()
        .eq('mesocycle_workout_exercise_id', input.mesocycleWorkoutExerciseId)
      return { error: cleanupError }
    }

    const { error } = await supabase
      .from('exercise_week_notes')
      .upsert(
        { mesocycle_workout_exercise_id: input.mesocycleWorkoutExerciseId, content },
        { onConflict: 'mesocycle_workout_exercise_id' },
      )
    if (error) return { error }

    const { error: cleanupError } = await supabase
      .from('exercise_pinned_notes')
      .delete()
      .eq('mesocycle_id', input.mesocycleId)
      .eq('exercise_id', input.exerciseId)
    return { error: cleanupError }
  }

  async function swapExercise(input: {
    mesocycleWorkoutExerciseId: string
    newExerciseId: string
    /** week: this week only. mesocycle: this week and later. later: later weeks only. */
    scope: 'week' | 'mesocycle' | 'later'
  }) {
    let targetIds = [input.mesocycleWorkoutExerciseId]

    if (input.scope !== 'week') {
      const { rows, error: rowsError } = await findMatchingSlotRows(
        input.mesocycleWorkoutExerciseId,
      )
      if (rowsError || !rows) return { error: rowsError }

      targetIds = rows
        .map((row) => row.id)
        .filter((id) => input.scope === 'mesocycle' || id !== input.mesocycleWorkoutExerciseId)
      if (targetIds.length === 0) return { error: null }
    }

    const { error: deleteError } = await supabase
      .from('workout_sets')
      .delete()
      .in('mesocycle_workout_exercise_id', targetIds)
    if (deleteError) return { error: deleteError }

    // Joint pain was reported for the old exercise, not the new one.
    const { error: feedbackError } = await supabase
      .from('exercise_feedback')
      .delete()
      .in('mesocycle_workout_exercise_id', targetIds)
    if (feedbackError) return { error: feedbackError }

    const { error } = await supabase
      .from('mesocycle_workout_exercises')
      .update({ exercise_id: input.newExerciseId })
      .in('id', targetIds)

    return { error, swappedRowIds: error ? [] : targetIds }
  }

  return {
    activeMesocycle,
    structure,
    loading,
    currentWorkout,
    weekSummaries,
    fetchActiveMesocycle,
    isMesocycleActive,
    fetchActiveMesocycleStructure,
    fetchWorkoutDetail,
    fetchExerciseHistory,
    logSet,
    unlogSet,
    updateSetRir,
    addSet,
    removeSet,
    skipSet,
    unskipSet,
    setSetMarker,
    saveExerciseNote,
    deleteExerciseNote,
    swapExercise,
    updateMesocycleLength,
    endMesocycle,
  }
})
