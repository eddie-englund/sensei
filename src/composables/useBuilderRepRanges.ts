import { computed, ref } from 'vue'
import { useExercisesStore } from '@/stores/exercises'
import { isValidRepRange, type RepRange } from '@/utils/repGuidelines'

/** A database row that can hold the rep range of an exercise. */
export interface RepRangeRow {
  exercise_id: string
  min_reps: number
  max_reps: number
}

/** Reads the range of a row. Null: the row has no valid range. */
export function repRangeOfRow(row: Record<string, unknown>): RepRange | null {
  if (row.min_reps == null || row.max_reps == null) return null
  const range = { min: Number(row.min_reps), max: Number(row.max_reps) }
  return isValidRepRange(range) ? range : null
}

/**
 * The rep ranges of a plan in a builder, and the state of the sheet that
 * changes them. A range is for one exercise in the full plan, not for one row:
 * two rows with the same exercise show the same range.
 */
export function useBuilderRepRanges() {
  const exercisesStore = useExercisesStore()

  const ranges = ref<Record<string, RepRange>>({})
  const sheetOpen = ref(false)
  const targetExerciseId = ref<string | null>(null)

  const targetName = computed(
    () =>
      exercisesStore.exercises.find((exercise) => exercise.id === targetExerciseId.value)?.name ??
      'Exercise',
  )
  const targetRange = computed(() => rangeOf(targetExerciseId.value))

  function rangeOf(exerciseId: string | null): RepRange | null {
    return exerciseId ? (ranges.value[exerciseId] ?? null) : null
  }

  function openFor(exerciseId: string | null) {
    if (!exerciseId) return
    targetExerciseId.value = exerciseId
    sheetOpen.value = true
  }

  function saveTarget(range: RepRange) {
    if (!targetExerciseId.value) return
    ranges.value = { ...ranges.value, [targetExerciseId.value]: { ...range } }
  }

  function clearTarget() {
    if (!targetExerciseId.value) return
    const next = { ...ranges.value }
    delete next[targetExerciseId.value]
    ranges.value = next
  }

  /** Loads the ranges of the source plan. The first row of an exercise decides. */
  function loadRows(rows: Record<string, unknown>[]) {
    const next: Record<string, RepRange> = {}
    for (const row of rows) {
      const exerciseId = row.exercise_id as string | null
      const range = repRangeOfRow(row)
      if (exerciseId && range && !next[exerciseId]) next[exerciseId] = range
    }
    ranges.value = next
  }

  /** One row for each of the given exercises that has a range. */
  function rowsFor(exerciseIds: Iterable<string | null>): RepRangeRow[] {
    const rows: RepRangeRow[] = []
    for (const exerciseId of new Set(exerciseIds)) {
      const range = rangeOf(exerciseId)
      if (exerciseId && range) {
        rows.push({ exercise_id: exerciseId, min_reps: range.min, max_reps: range.max })
      }
    }
    return rows
  }

  return {
    ranges,
    sheetOpen,
    targetName,
    targetRange,
    rangeOf,
    openFor,
    saveTarget,
    clearTarget,
    loadRows,
    rowsFor,
  }
}
