interface PatternExercise {
  exercise_id: string
  target_sets: number
}

/**
 * The exercise list that a copy of a mesocycle starts with. An edit does not
 * change completed days, so the last week has the newest exercises. The set
 * counts come from week 1, because later weeks hold the progression.
 */
export function withStartingSets<T extends PatternExercise>(
  lastWeek: T[],
  firstWeek: PatternExercise[],
): T[] {
  return lastWeek.map((exercise) => ({
    ...exercise,
    target_sets:
      firstWeek.find((candidate) => candidate.exercise_id === exercise.exercise_id)?.target_sets ??
      exercise.target_sets,
  }))
}

export interface SlotRow {
  id: string
  exercise_id: string
  order_index: number
  week_number: number
}

/**
 * The rows of later weeks that are the same slot as `current`. `rows` holds
 * all rows of the same day, from the week of `current` on.
 *
 * Weeks are independent copies, so the exercise is the link between them. If
 * a week does not have the exercise (for example, after a swap for one week),
 * the row at the same position is the slot, unless it holds a different
 * exercise of the current workout.
 */
export function matchSlotRows<T extends SlotRow>(current: SlotRow, rows: T[]): T[] {
  const byPosition = (a: SlotRow, b: SlotRow) => a.order_index - b.order_index
  const weeks = new Map<number, T[]>()
  for (const row of rows) weeks.set(row.week_number, [...(weeks.get(row.week_number) ?? []), row])

  const currentWeek = (weeks.get(current.week_number) ?? []).sort(byPosition)
  const currentExercises = new Set(currentWeek.map((row) => row.exercise_id))
  const occurrence = Math.max(
    0,
    currentWeek
      .filter((row) => row.exercise_id === current.exercise_id)
      .findIndex((row) => row.id === current.id),
  )

  return [...weeks.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([weekNumber, weekRows]) => {
      if (weekNumber === current.week_number) return weekRows.filter((row) => row.id === current.id)
      const sameExercise = weekRows
        .filter((row) => row.exercise_id === current.exercise_id)
        .sort(byPosition)[occurrence]
      const match =
        sameExercise ??
        weekRows.find(
          (row) =>
            row.order_index === current.order_index && !currentExercises.has(row.exercise_id),
        )
      return match ? [match] : []
    })
}
