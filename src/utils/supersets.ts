/** An exercise row in a builder. Rows that share a key form one superset. */
export interface SupersetMember {
  supersetKey: string | null
}

function isLinkedToNext(list: SupersetMember[], index: number) {
  const key = list[index]?.supersetKey ?? null
  return key !== null && key === list[index + 1]?.supersetKey
}

/**
 * Call after a row was moved to `index`, before `normalizeSupersets`. A row
 * that now sits between two rows of one superset joins that superset.
 */
export function joinSurroundingSuperset(list: SupersetMember[], index: number) {
  const before = list[index - 1]?.supersetKey ?? null
  const row = list[index]
  if (row && before !== null && before === list[index + 1]?.supersetKey) row.supersetKey = before
}

/**
 * Repairs the superset keys after the list changed (reorder, remove, link).
 * A superset is always a run of adjacent rows:
 * - a superset that was split in two parts becomes two supersets,
 * - a superset with one row left is no superset.
 */
export function normalizeSupersets(
  list: SupersetMember[],
  newKey: () => string = () => crypto.randomUUID(),
) {
  const seen = new Set<string>()
  let start = 0
  while (start < list.length) {
    const key = list[start]!.supersetKey
    let end = start + 1
    while (end < list.length && list[end]!.supersetKey === key) end++

    if (key !== null) {
      const runKey = end - start === 1 ? null : seen.has(key) ? newKey() : key
      for (let i = start; i < end; i++) list[i]!.supersetKey = runKey
      if (runKey !== null) seen.add(runKey)
    }
    start = end
  }
}

/** Links the row at `index` with the next row, or removes that link. */
export function toggleSupersetWithNext(
  list: SupersetMember[],
  index: number,
  newKey: () => string = () => crypto.randomUUID(),
) {
  const current = list[index]
  const next = list[index + 1]
  if (!current || !next) return

  if (isLinkedToNext(list, index)) {
    // Cut the superset here: the rows after the cut get their own key.
    const oldKey = current.supersetKey
    const splitKey = newKey()
    for (let i = index + 1; i < list.length && list[i]!.supersetKey === oldKey; i++) {
      list[i]!.supersetKey = splitKey
    }
  } else if (current.supersetKey !== null && next.supersetKey !== null) {
    // Two supersets become one.
    const mergedKey = current.supersetKey
    const absorbedKey = next.supersetKey
    for (const item of list) {
      if (item.supersetKey === absorbedKey) item.supersetKey = mergedKey
    }
  } else {
    const key = current.supersetKey ?? next.supersetKey ?? newKey()
    current.supersetKey = key
    next.supersetKey = key
  }

  normalizeSupersets(list, newKey)
}

/** The `superset_group` value of each row: 1, 2, ... in list order, null for a row done alone. */
export function supersetGroupNumbers(list: SupersetMember[]): (number | null)[] {
  const numberByKey = new Map<string, number>()
  return list.map((item) => {
    if (item.supersetKey === null) return null
    if (!numberByKey.has(item.supersetKey)) {
      numberByKey.set(item.supersetKey, numberByKey.size + 1)
    }
    return numberByKey.get(item.supersetKey)!
  })
}

/** A, B, C, ... for the position of an exercise in its superset. */
export function supersetLetter(index: number) {
  return String.fromCharCode(65 + (index % 26))
}

interface BlockExercise<S> {
  id: string
  supersetGroup?: number | null
  sets: S[]
}

export interface BlockRow<E, S> {
  exercise: E
  /** Position of the exercise in its block. */
  memberIndex: number
  set: S
  /** Position of the set in its exercise. */
  setIndex: number
}

export interface ExerciseBlock<E, S> {
  key: string
  isSuperset: boolean
  exercises: E[]
  /**
   * The sets in the order the user does them. A superset has one round for
   * each set number: A1, B1, then A2, B2. An exercise done alone has one round
   * with all its sets.
   */
  rounds: { number: number; rows: BlockRow<E, S>[] }[]
}

/** Groups the exercises of a workout into blocks: supersets and exercises done alone. */
export function buildExerciseBlocks<S, E extends BlockExercise<S>>(
  exercises: E[],
): ExerciseBlock<E, S>[] {
  const blocks: ExerciseBlock<E, S>[] = []

  let start = 0
  while (start < exercises.length) {
    const group = exercises[start]!.supersetGroup ?? null
    let end = start + 1
    if (group !== null) {
      while (end < exercises.length && exercises[end]!.supersetGroup === group) end++
    }

    const members = exercises.slice(start, end)
    const isSuperset = members.length > 1
    const rounds: ExerciseBlock<E, S>['rounds'] = []

    if (isSuperset) {
      const roundCount = Math.max(...members.map((exercise) => exercise.sets.length))
      for (let setIndex = 0; setIndex < roundCount; setIndex++) {
        const rows = members.flatMap((exercise, memberIndex) => {
          const set = exercise.sets[setIndex]
          return set === undefined ? [] : [{ exercise, memberIndex, set, setIndex }]
        })
        rounds.push({ number: setIndex + 1, rows })
      }
    } else {
      const exercise = members[0]!
      rounds.push({
        number: 1,
        rows: exercise.sets.map((set, setIndex) => ({ exercise, memberIndex: 0, set, setIndex })),
      })
    }

    blocks.push({ key: members[0]!.id, isSuperset, exercises: members, rounds })
    start = end
  }

  return blocks
}
