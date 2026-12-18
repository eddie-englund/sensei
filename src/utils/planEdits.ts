// The edits that a person makes to a mesocycle or a template, and that a coach
// can push to other people. The database applies them: see the functions
// edit_mesocycle and push_plan_edits in migration 036.

export type PlanEdit =
  | { op: 'add'; day: number; exercise_id: string; sets: number; after: string | null }
  | { op: 'remove'; day: number; exercise_id: string; occurrence?: number }
  | {
      op: 'swap'
      day: number
      exercise_id: string
      new_exercise_id: string
      occurrence?: number
    }
  | { op: 'sets'; day: number; exercise_id: string; delta: number; occurrence?: number }
  | { op: 'order'; day: number; exercise_ids: string[] }
  /** All supersets of the day. An exercise that is in no group is done alone. */
  | { op: 'supersets'; day: number; groups: string[][] }
  | { op: 'rep_range'; exercise_id: string; min_reps: number | null; max_reps: number | null }

/** What a push does to one day: see private.apply_edits_to_mesocycle. */
export type DayState = 'completed' | 'changed' | 'kept' | 'same'

export interface PlanDayState {
  week: number
  day: number
  state: DayState
}

export interface EditResult {
  days: PlanDayState[]
  /** Positions of the edits that changed at least one day. */
  applied: number[]
  skipped: {
    edit: number
    reason: 'exists' | 'missing' | 'logged'
    week?: number
    day?: number
  }[]
}

/** One exercise of a day, before an edit. */
export interface PlanRow {
  exerciseId: string
  sets: number
  /** Adjacent rows with the same key form a superset. */
  supersetKey?: string | null
}

/** One exercise of a day, after the edit. */
export interface EditedPlanRow extends PlanRow {
  /** The index of the row in the list before the edit. Null: a new row. */
  from: number | null
}

/** The same exercise can be on a day two times. 1 is the first one. */
function occurrenceOf(rows: PlanRow[], index: number) {
  return rows.slice(0, index + 1).filter((row) => row.exerciseId === rows[index]!.exerciseId).length
}

/** The supersets of a list: each one holds the positions of its rows. */
function supersetRuns(rows: PlanRow[]): number[][] {
  const runs: number[][] = []
  let start = 0
  while (start < rows.length) {
    const key = rows[start]!.supersetKey ?? null
    let end = start + 1
    while (key !== null && end < rows.length && rows[end]!.supersetKey === key) end++
    if (end - start > 1) runs.push(Array.from({ length: end - start }, (_, i) => start + i))
    start = end
  }
  return runs
}

/**
 * The supersets of the day after the edit, when the other edits do not make
 * them. Null: the other edits are sufficient. `source` gives the row in
 * `before` that each row in `after` continues.
 */
function supersetGroupsEdit(
  before: PlanRow[],
  after: EditedPlanRow[],
  source: (number | null)[],
): string[][] | null {
  const afterRuns = supersetRuns(after)
  // The database keeps a superset when a row leaves it: compare the rows that stay.
  const kept = new Set(source.filter((index) => index !== null))
  const signature = (runs: (number | null)[][]) =>
    runs
      .map((run) => [...run].sort().join(','))
      .sort()
      .join('|')
  const expected = supersetRuns(before)
    .map((run) => run.filter((index) => kept.has(index)))
    .filter((run) => run.length > 1)
  const actual = afterRuns.map((run) => run.map((position) => source[position] ?? null))

  const hasNewRow = actual.some((run) => run.includes(null))
  if (!hasNewRow && signature(expected) === signature(actual)) return null
  return afterRuns.map((run) => run.map((position) => after[position]!.exerciseId))
}

/** The smallest list of edits that changes the day from `before` to `after`. */
export function diffPlanDay(day: number, before: PlanRow[], after: EditedPlanRow[]): PlanEdit[] {
  // The row in `before` that each row in `after` continues.
  const source: (number | null)[] = after.map((row) =>
    row.from !== null && before[row.from]?.exerciseId === row.exerciseId ? row.from : null,
  )
  const free = new Set(before.map((_, index) => index).filter((index) => !source.includes(index)))

  // Removed and added again, or two swaps that only change places: the exercise was kept.
  after.forEach((row, index) => {
    if (source[index] !== null) return
    for (const candidate of free) {
      if (before[candidate]!.exerciseId !== row.exerciseId) continue
      source[index] = candidate
      free.delete(candidate)
      break
    }
  })
  after.forEach((row, index) => {
    if (source[index] !== null || row.from === null || !free.has(row.from)) return
    source[index] = row.from
    free.delete(row.from)
  })

  const target = (index: number) => {
    const occurrence = occurrenceOf(before, index)
    return {
      day,
      exercise_id: before[index]!.exerciseId,
      ...(occurrence > 1 ? { occurrence } : {}),
    }
  }

  const sets: PlanEdit[] = []
  const replaced: { index: number; edit: PlanEdit }[] = [...free].map((index) => ({
    index,
    edit: { op: 'remove', ...target(index) },
  }))
  const added: PlanEdit[] = []

  after.forEach((row, position) => {
    const index = source[position] ?? null
    if (index === null) {
      added.push({
        op: 'add',
        day,
        exercise_id: row.exerciseId,
        sets: row.sets,
        after: after[position - 1]?.exerciseId ?? null,
      })
      return
    }
    const delta = row.sets - before[index]!.sets
    if (delta !== 0) sets.push({ op: 'sets', ...target(index), delta })
    if (before[index]!.exerciseId !== row.exerciseId) {
      replaced.push({
        index,
        edit: { op: 'swap', ...target(index), new_exercise_id: row.exerciseId },
      })
    }
  })
  // From the last row to the first: the occurrence numbers of the other rows stay correct.
  replaced.sort((a, b) => b.index - a.index)

  const kept = source.filter((index): index is number => index !== null)
  const moved = kept.some((index, position) => position > 0 && index < kept[position - 1]!)

  const groups = supersetGroupsEdit(before, after, source)

  return [
    ...sets,
    ...replaced.map((item) => item.edit),
    ...added,
    ...(moved
      ? [{ op: 'order' as const, day, exercise_ids: after.map((row) => row.exerciseId) }]
      : []),
    // The last edit: the rows are in their new places then.
    ...(groups ? [{ op: 'supersets' as const, day, groups }] : []),
  ]
}

/** An edit with names in place of IDs. The database stores notes in this shape. */
export interface NamedChange {
  op: PlanEdit['op']
  day?: number
  day_name?: string
  exercise?: string
  new_exercise?: string
  sets?: number
  delta?: number
  min_reps?: number
  max_reps?: number
}

export function nameEdit(
  edit: PlanEdit,
  nameOf: (exerciseId: string) => string,
  dayNameOf: (day: number) => string | undefined,
): NamedChange {
  const change: NamedChange = { op: edit.op }
  if ('day' in edit) {
    change.day = edit.day
    change.day_name = dayNameOf(edit.day)
  }
  if ('exercise_id' in edit) change.exercise = nameOf(edit.exercise_id)
  if (edit.op === 'swap') change.new_exercise = nameOf(edit.new_exercise_id)
  if (edit.op === 'add') change.sets = edit.sets
  if (edit.op === 'sets') change.delta = edit.delta
  if (edit.op === 'rep_range' && edit.min_reps !== null && edit.max_reps !== null) {
    change.min_reps = edit.min_reps
    change.max_reps = edit.max_reps
  }
  return change
}

function setText(count: number) {
  return `${count} ${count === 1 ? 'set' : 'sets'}`
}

/** One line of a change list: a sign, the subject, and what happened to it. */
export function describeChange(change: NamedChange): {
  sign: string
  title: string
  detail: string
} {
  const day = change.day_name ?? (change.day ? `Day ${change.day}` : '')
  const exercise = change.exercise ?? 'Exercise'
  const withDay = (text: string) => (day ? `${text} · ${day}` : text)

  switch (change.op) {
    case 'add':
      return { sign: '+', title: exercise, detail: withDay(`Added, ${setText(change.sets ?? 0)}`) }
    case 'remove':
      return { sign: '−', title: exercise, detail: withDay('Removed') }
    case 'swap':
      return {
        sign: '⇄',
        title: change.new_exercise ?? 'Exercise',
        detail: withDay(`Replaces ${exercise}`),
      }
    case 'sets': {
      const delta = change.delta ?? 0
      return {
        sign: delta > 0 ? '+' : '−',
        title: exercise,
        detail: withDay(`${setText(Math.abs(delta))} ${delta > 0 ? 'more' : 'fewer'}`),
      }
    }
    case 'order':
      return { sign: '↕', title: day || 'Workout', detail: 'New exercise order' }
    case 'supersets':
      return { sign: '∞', title: day || 'Workout', detail: 'New supersets' }
    case 'rep_range':
      return {
        sign: '#',
        title: exercise,
        detail:
          change.min_reps !== undefined
            ? `${change.min_reps}–${change.max_reps} reps`
            : 'No own rep range',
      }
  }
}

/** "11 days change · 1 completed day stays", for one person in a push. */
export function summarizeDays(days: PlanDayState[]): string {
  const count = (state: DayState) => days.filter((day) => day.state === state).length
  const dayText = (number: number) => `${number} ${number === 1 ? 'day' : 'days'}`
  const changed = count('changed')
  const kept = count('kept')
  const completed = count('completed')

  return [
    changed > 0 ? `${dayText(changed)} ${changed === 1 ? 'changes' : 'change'}` : 'No day changes',
    ...(kept > 0 ? [`${kept} with logged sets ${kept === 1 ? 'stays' : 'stay'}`] : []),
    ...(completed > 0 ? [`${completed} completed ${completed === 1 ? 'stays' : 'stay'}`] : []),
  ].join(' · ')
}
