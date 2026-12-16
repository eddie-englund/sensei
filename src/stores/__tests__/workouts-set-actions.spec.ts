import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useWorkoutsStore } from '../workouts'

type Row = Record<string, unknown>

interface Call {
  table: string
  op: 'select' | 'update' | 'upsert' | 'delete'
  payload?: Row
  onConflict?: string
  filters: { column: string; value: unknown }[]
}

let calls: Call[] = []
let failTable: string | null = null
let currentRow: Row | null = null
let laterRows: Row[] = []

vi.mock('@/utils/supabase', () => {
  function createChain(table: string) {
    let op: Call['op'] | null = null
    let payload: Row | undefined
    let onConflict: string | undefined
    let isSingle = false
    const filters: { column: string; value: unknown }[] = []

    const chain: Record<string, unknown> = {
      select: () => {
        op = op ?? 'select'
        return chain
      },
      update: (p: Row) => {
        op = 'update'
        payload = p
        return chain
      },
      upsert: (p: Row, opts?: { onConflict: string }) => {
        op = 'upsert'
        payload = p
        onConflict = opts?.onConflict
        return chain
      },
      delete: () => {
        op = 'delete'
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
        if (op) {
          calls.push({ table, op, payload, onConflict, filters })
          if (failTable === table && op !== 'select') {
            resolve({ data: null, error: new Error(`${table} failed`) })
            return
          }
          if (op === 'select' && table === 'mesocycle_workout_exercises') {
            resolve({ data: isSingle ? currentRow : laterRows, error: null })
            return
          }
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
  laterRows = []
})

describe('unlogSet', () => {
  it('clears completed_at for the given set', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.unlogSet('exercise-1', 2)

    expect(error).toBeNull()
    expect(calls).toEqual([
      {
        table: 'workout_sets',
        op: 'update',
        payload: { completed_at: null },
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-1' },
          { column: 'set_number', value: 2 },
        ],
      },
    ])
  })
})

describe('updateSetRir', () => {
  it('updates only the RIR of the given set', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.updateSetRir('exercise-1', 2, 1)

    expect(error).toBeNull()
    expect(calls).toEqual([
      {
        table: 'workout_sets',
        op: 'update',
        payload: { rir: 1 },
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-1' },
          { column: 'set_number', value: 2 },
        ],
      },
    ])
  })
})

describe('skipSet', () => {
  it('upserts a skipped row with weight/reps/completed_at cleared', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.skipSet('exercise-1', 3)

    expect(error).toBeNull()
    expect(calls).toHaveLength(1)
    expect(calls[0]!.table).toBe('workout_sets')
    expect(calls[0]!.op).toBe('upsert')
    expect(calls[0]!.onConflict).toBe('mesocycle_workout_exercise_id,set_number')
    expect(calls[0]!.payload).toMatchObject({
      mesocycle_workout_exercise_id: 'exercise-1',
      set_number: 3,
      weight: null,
      reps: null,
      completed_at: null,
    })
    expect(typeof calls[0]!.payload!.skipped_at).toBe('string')
  })
})

describe('unskipSet', () => {
  it('clears skipped_at for the given set', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.unskipSet('exercise-1', 3)

    expect(error).toBeNull()
    expect(calls).toEqual([
      {
        table: 'workout_sets',
        op: 'update',
        payload: { skipped_at: null },
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-1' },
          { column: 'set_number', value: 3 },
        ],
      },
    ])
  })
})

describe('removeSet', () => {
  it('decrements target_sets and deletes the trailing set row', async () => {
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 4)

    expect(error).toBeNull()
    expect(targetSets).toBe(3)
    expect(calls).toEqual([
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 3 },
        onConflict: undefined,
        filters: [{ column: 'id', value: 'exercise-1' }],
      },
      {
        table: 'workout_sets',
        op: 'delete',
        payload: undefined,
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-1' },
          { column: 'set_number', value: 4 },
        ],
      },
    ])
  })

  it('refuses to remove the only remaining set', async () => {
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 1)

    expect(error).toBeInstanceOf(Error)
    expect(targetSets).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('returns the error and skips the delete when the target_sets update fails', async () => {
    failTable = 'mesocycle_workout_exercises'
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 4)

    expect(error).toBeInstanceOf(Error)
    expect(targetSets).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('mesocycle scope decrements every matching-slot row and deletes each trailing set', async () => {
    laterRows = [
      dayRow('exercise-1', 2, { target_sets: 4 }),
      dayRow('exercise-2', 3, { target_sets: 4 }),
    ]

    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 4, 'mesocycle')

    expect(error).toBeNull()
    expect(targetSets).toBe(3)

    const updateCalls = calls.filter(
      (c) => c.op === 'update' && c.table === 'mesocycle_workout_exercises',
    )
    expect(updateCalls).toEqual([
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 3 },
        onConflict: undefined,
        filters: [{ column: 'id', value: 'exercise-1' }],
      },
      {
        table: 'mesocycle_workout_exercises',
        op: 'update',
        payload: { target_sets: 3 },
        onConflict: undefined,
        filters: [{ column: 'id', value: 'exercise-2' }],
      },
    ])

    const deleteCalls = calls.filter((c) => c.op === 'delete' && c.table === 'workout_sets')
    expect(deleteCalls).toEqual([
      {
        table: 'workout_sets',
        op: 'delete',
        payload: undefined,
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-1' },
          { column: 'set_number', value: 4 },
        ],
      },
      {
        table: 'workout_sets',
        op: 'delete',
        payload: undefined,
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_workout_exercise_id', value: 'exercise-2' },
          { column: 'set_number', value: 4 },
        ],
      },
    ])
  })

  it('mesocycle scope skips rows already down to their last set', async () => {
    laterRows = [
      dayRow('exercise-1', 2, { target_sets: 4 }),
      dayRow('exercise-2', 3, { target_sets: 1 }),
    ]

    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 4, 'mesocycle')

    expect(error).toBeNull()
    expect(targetSets).toBe(3)

    const updateCalls = calls.filter(
      (c) => c.op === 'update' && c.table === 'mesocycle_workout_exercises',
    )
    expect(updateCalls.map((c) => c.filters)).toEqual([[{ column: 'id', value: 'exercise-1' }]])
  })

  it('mesocycle scope returns an error when the matching-slot row is not found', async () => {
    currentRow = null
    const workouts = useWorkoutsStore()
    const { targetSets, error } = await workouts.removeSet('exercise-1', 4, 'mesocycle')

    expect(error).toBeInstanceOf(Error)
    expect(targetSets).toBeNull()
  })
})

describe('setSetMarker', () => {
  it('upserts a myo-rep marker', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.setSetMarker({
      mesocycleId: 'meso-1',
      exerciseId: 'exercise-bench',
      setNumber: 2,
      marker: 'myo_rep',
    })

    expect(error).toBeNull()
    expect(calls).toEqual([
      {
        table: 'exercise_set_markers',
        op: 'upsert',
        payload: {
          mesocycle_id: 'meso-1',
          exercise_id: 'exercise-bench',
          set_number: 2,
          marker_type: 'myo_rep',
        },
        onConflict: 'mesocycle_id,exercise_id,set_number',
        filters: [],
      },
    ])
  })

  it('upserts a myo_rep_match marker', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.setSetMarker({
      mesocycleId: 'meso-1',
      exerciseId: 'exercise-bench',
      setNumber: 2,
      marker: 'myo_rep_match',
    })

    expect(error).toBeNull()
    expect(calls[0]!.payload).toMatchObject({ marker_type: 'myo_rep_match' })
  })

  it('deletes the marker row when set to null', async () => {
    const workouts = useWorkoutsStore()
    const { error } = await workouts.setSetMarker({
      mesocycleId: 'meso-1',
      exerciseId: 'exercise-bench',
      setNumber: 2,
      marker: null,
    })

    expect(error).toBeNull()
    expect(calls).toEqual([
      {
        table: 'exercise_set_markers',
        op: 'delete',
        payload: undefined,
        onConflict: undefined,
        filters: [
          { column: 'mesocycle_id', value: 'meso-1' },
          { column: 'exercise_id', value: 'exercise-bench' },
          { column: 'set_number', value: 2 },
        ],
      },
    ])
  })
})
