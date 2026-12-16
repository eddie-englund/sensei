import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useWorkoutsStore } from '../workouts'

type Row = Record<string, unknown>

interface Call {
  table: string
  op: 'select' | 'update'
  payload?: Row
  filters: { column: string; value: unknown }[]
}

let calls: Call[] = []
let failTable: string | null = null
let currentRow: Row | null = null
let laterRows: Row[] = []

vi.mock('@/utils/supabase', () => {
  function createChain(table: string) {
    let op: Call['op'] = 'select'
    let payload: Row | undefined
    let isSingle = false
    const filters: { column: string; value: unknown }[] = []

    const chain: Record<string, unknown> = {
      select: () => chain,
      update: (p: Row) => {
        op = 'update'
        payload = p
        return chain
      },
      eq: (column: string, value: unknown) => {
        filters.push({ column, value })
        return chain
      },
      gte: (column: string, value: unknown) => {
        filters.push({ column, value })
        return chain
      },
      single: () => {
        isSingle = true
        return chain
      },
      then: (resolve: (value: { data: unknown; error: Error | null }) => void) => {
        calls.push({ table, op, payload, filters })

        if (failTable === table && op === 'update') {
          resolve({ data: null, error: new Error(`${table} failed`) })
          return
        }

        if (op === 'select' && table === 'mesocycle_workout_exercises') {
          resolve({ data: isSingle ? currentRow : laterRows, error: null })
          return
        }

        resolve({ data: null, error: null })
      },
    }
    return chain
  }

  return { supabase: { from: (table: string) => createChain(table) } }
})

/** A row of the day, as the query for the later weeks returns it. */
function dayRow(id: string, week: number, extra: Row = {}): Row {
  return {
    id,
    exercise_id: 'exercise-bench',
    order_index: 2,
    target_sets: 3,
    mesocycle_workouts: { mesocycle_weeks: { week_number: week } },
    ...extra,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  calls = []
  failTable = null
  currentRow = {
    id: 'exercise-1',
    exercise_id: 'exercise-bench',
    order_index: 2,
    mesocycle_workouts: {
      day_number: 1,
      mesocycle_weeks: { week_number: 2, mesocycle_id: 'meso-1' },
    },
  }
  laterRows = [dayRow('exercise-1', 2)]
})

describe('addSet', () => {
  it('increments target_sets on the current row when there are no later weeks', async () => {
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.addSet('exercise-1', 3)

    expect(error).toBeNull()
    expect(targetSets).toBe(4)
    const updateCalls = calls.filter((c) => c.op === 'update')
    expect(updateCalls).toEqual([
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 4 },
        filters: [{ column: 'id', value: 'exercise-1' }],
      },
    ])
  })

  it('increments target_sets on every matching-slot row in the current and later weeks', async () => {
    laterRows = [
      dayRow('exercise-1', 2),
      dayRow('exercise-2', 3),
      dayRow('exercise-3', 4, { target_sets: 2 }),
    ]

    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.addSet('exercise-1', 3)

    expect(error).toBeNull()
    expect(targetSets).toBe(4)

    const updateCalls = calls.filter((c) => c.op === 'update')
    expect(updateCalls).toEqual([
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 4 },
        filters: [{ column: 'id', value: 'exercise-1' }],
      },
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 4 },
        filters: [{ column: 'id', value: 'exercise-2' }],
      },
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 3 },
        filters: [{ column: 'id', value: 'exercise-3' }],
      },
    ])
  })

  it('finds later weeks by day_number, mesocycle_id, week_number >= current', async () => {
    const workouts = useWorkoutsStore()
    await workouts.addSet('exercise-1', 3)

    const bulkSelectCall = calls.find(
      (c) =>
        c.op === 'select' && c.filters.some((f) => f.column === 'mesocycle_workouts.day_number'),
    )
    expect(bulkSelectCall?.filters).toEqual([
      { column: 'mesocycle_workouts.day_number', value: 1 },
      { column: 'mesocycle_workouts.mesocycle_weeks.mesocycle_id', value: 'meso-1' },
      { column: 'mesocycle_workouts.mesocycle_weeks.week_number', value: 2 },
    ])
  })

  it('returns an error and does nothing else when the row is not found', async () => {
    currentRow = null
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.addSet('exercise-1', 3)

    expect(error).toBeInstanceOf(Error)
    expect(targetSets).toBeNull()
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(0)
  })

  it('returns the error and a null target count when an update fails', async () => {
    failTable = 'mesocycle_workout_exercises'
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.addSet('exercise-1', 3)

    expect(error).toBeInstanceOf(Error)
    expect(targetSets).toBeNull()
  })
})
