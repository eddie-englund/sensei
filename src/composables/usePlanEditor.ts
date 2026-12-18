import { computed, ref } from 'vue'
import { supabase } from '@/utils/supabase'
import { useExercisesStore } from '@/stores/exercises'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import {
  applyDeloadSetCounts,
  isWorkoutComplete,
  sortStructure,
  type ExerciseRow,
  type WeekRow,
} from '@/stores/workouts'
import { useBuilderRepRanges } from '@/composables/useBuilderRepRanges'
import { diffPlanDay, type PlanDayState, type PlanEdit, type PlanRow } from '@/utils/planEdits'
import type { RepRange } from '@/utils/repGuidelines'

export type PlanKind = 'mesocycle' | 'template'

export interface EditorRow {
  key: string
  /** Null: the user did not pick an exercise yet. */
  exerciseId: string | null
  sets: number
  /** The index in `before`. Null: the user added the row. */
  from: number | null
  supersetKey: string | null
}

export interface EditorDay {
  dayNumber: number
  name: string
  /** The exercises before the edit. */
  before: PlanRow[]
  rows: EditorRow[]
  /** The number of weeks in which this day is not completed. */
  openWeeks: number
}

type PlanExerciseRow = ExerciseRow & {
  exercise_id: string
  superset_group: number | null
  min_reps?: number | null
  max_reps?: number | null
}

const MESOCYCLE_SELECT = `
  id, week_number, is_deload,
  mesocycle_workouts (
    id, day_number, name,
    mesocycle_workout_exercises (
      id, exercise_id, order_index, target_sets, superset_group,
      exercises ( muscle_group ),
      workout_sets ( set_number, weight, reps, completed_at, skipped_at )
    )
  )
`

// The aliases give a template the same shape as a mesocycle.
const TEMPLATE_SELECT = `
  id, week_number, is_deload,
  mesocycle_workouts:mesocycle_template_workouts (
    id, day_number, name,
    mesocycle_workout_exercises:mesocycle_template_workout_exercises (
      id, exercise_id, order_index, target_sets, superset_group, min_reps, max_reps
    )
  )
`

/** Loads a mesocycle or a template into an editor and turns the changes into edits. */
export function usePlanEditor(kind: PlanKind, planId: string) {
  const exercisesStore = useExercisesStore()
  const repGuidelines = useRepGuidelinesStore()
  const repRanges = useBuilderRepRanges()

  const loading = ref(true)
  const name = ref('')
  /** The template that the plan belongs to. A template is its own one. */
  const templateId = ref<string | null>(null)
  const days = ref<EditorDay[]>([])
  const dayStates = ref<PlanDayState[]>([])
  const rangesBefore = ref<Record<string, RepRange>>({})

  async function loadPlan() {
    if (kind === 'template') {
      const { data } = await supabase
        .from('mesocycle_templates')
        .select('name')
        .eq('id', planId)
        .maybeSingle()
      name.value = (data?.name as string | undefined) ?? ''
      templateId.value = planId
      return
    }
    const { data } = await supabase
      .from('mesocycles')
      .select('name, template_id')
      .eq('id', planId)
      .maybeSingle()
    name.value = (data?.name as string | undefined) ?? ''
    templateId.value = (data?.template_id as string | null | undefined) ?? null
  }

  async function loadWeeks(): Promise<WeekRow[]> {
    const { data } =
      kind === 'template'
        ? await supabase
            .from('mesocycle_template_weeks')
            .select(TEMPLATE_SELECT)
            .eq('mesocycle_template_id', planId)
        : await supabase.from('mesocycle_weeks').select(MESOCYCLE_SELECT).eq('mesocycle_id', planId)
    const weeks = (data ?? []) as unknown as WeekRow[]
    sortStructure(weeks)
    return weeks
  }

  function findCompletedWorkouts(weeks: WeekRow[]): Set<string> {
    if (kind === 'template') return new Set()
    // A deload week is complete with fewer sets than the database row holds.
    const shown = structuredClone(weeks)
    applyDeloadSetCounts(shown)
    return new Set(
      shown
        .flatMap((week) => week.mesocycle_workouts)
        .filter(
          (workout) => workout.mesocycle_workout_exercises.length > 0 && isWorkoutComplete(workout),
        )
        .map((workout) => workout.id),
    )
  }

  async function loadRanges(weeks: WeekRow[]) {
    if (kind === 'template') {
      const rows = weeks.flatMap((week) =>
        week.mesocycle_workouts.flatMap((workout) => workout.mesocycle_workout_exercises),
      )
      repRanges.loadRows(rows as unknown as Record<string, unknown>[])
    } else {
      const [, { data }] = await Promise.all([
        repGuidelines.fetchGlobal(),
        supabase
          .from('exercise_rep_guidelines')
          .select('exercise_id, min_reps, max_reps')
          .eq('mesocycle_id', planId),
      ])
      repRanges.loadRows(data ?? [])
    }
    rangesBefore.value = { ...repRanges.ranges.value }
  }

  async function load() {
    loading.value = true
    await Promise.all([exercisesStore.fetchExercises(), loadPlan()])
    const weeks = await loadWeeks()
    await loadRanges(weeks)
    const completed = findCompletedWorkouts(weeks)

    dayStates.value = weeks.flatMap((week) =>
      week.mesocycle_workouts.map((workout) => ({
        week: week.week_number,
        day: workout.day_number,
        state: completed.has(workout.id) ? ('completed' as const) : ('same' as const),
      })),
    )

    const dayNumbers = [
      ...new Set(
        weeks.flatMap((week) => week.mesocycle_workouts.map((workout) => workout.day_number)),
      ),
    ].sort((a, b) => a - b)

    days.value = dayNumbers.map((dayNumber) => {
      const workouts = weeks.flatMap((week) =>
        week.mesocycle_workouts.filter((workout) => workout.day_number === dayNumber),
      )
      const open = workouts.filter((workout) => !completed.has(workout.id))
      // Show the workout that the person does next on this day.
      const shown = open[0] ?? workouts[workouts.length - 1]!
      const exercises = shown.mesocycle_workout_exercises as PlanExerciseRow[]
      const before = exercises.map((row) => ({
        exerciseId: row.exercise_id,
        sets: row.target_sets,
        supersetKey: row.superset_group == null ? null : `${dayNumber}:${row.superset_group}`,
      }))
      return {
        dayNumber,
        name: shown.name,
        before,
        openWeeks: open.length,
        rows: before.map((row, index) => ({
          key: crypto.randomUUID(),
          exerciseId: row.exerciseId,
          sets: row.sets,
          from: index,
          supersetKey: row.supersetKey,
        })),
      }
    })
    loading.value = false
  }

  function rangeEdits(): PlanEdit[] {
    const present = new Set(days.value.flatMap((day) => day.rows.map((row) => row.exerciseId)))
    const ranges = repRanges.ranges.value
    return [...present].flatMap((exerciseId) => {
      if (exerciseId === null) return []
      const before = rangesBefore.value[exerciseId]
      const after = ranges[exerciseId]
      if (before?.min === after?.min && before?.max === after?.max) return []
      return [
        {
          op: 'rep_range' as const,
          exercise_id: exerciseId,
          min_reps: after?.min ?? null,
          max_reps: after?.max ?? null,
        },
      ]
    })
  }

  const edits = computed<PlanEdit[]>(() => [
    ...days.value.flatMap((day) =>
      diffPlanDay(
        day.dayNumber,
        day.before,
        day.rows.flatMap((row) =>
          row.exerciseId === null
            ? []
            : [
                {
                  exerciseId: row.exerciseId,
                  sets: row.sets,
                  from: row.from,
                  supersetKey: row.supersetKey,
                },
              ],
        ),
      ),
    ),
    ...rangeEdits(),
  ])

  const dayNames = computed<Record<number, string>>(() =>
    Object.fromEntries(days.value.map((day) => [day.dayNumber, day.name])),
  )

  return { loading, name, templateId, days, dayStates, dayNames, edits, repRanges, load }
}
