import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createFakeClient, createFakeDb, type FakeDb } from './fakeSupabase'
import { useFeedbackStore, type EvaluateInput } from '../feedback'

type Row = Record<string, unknown>

const fake = vi.hoisted(() => ({ db: null as unknown as FakeDb }))

vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => createFakeClient(fake.db).from(table) },
}))

// Mesocycle: four training weeks and a deload week 5. Day 1 has two biceps
// exercises: a curl (3 sets) and a hammer curl (2 sets).
function seed(db: FakeDb, options: { loggedWeeks?: number[] } = {}) {
  const loggedWeeks = options.loggedWeeks ?? [1, 2, 3]
  const exercises: Row[] = []
  const sets: Row[] = []
  for (let week = 1; week <= 5; week++) {
    for (const [orderIndex, name, targetSets] of [
      [0, 'curl', 3],
      [1, 'hammer', 2],
    ] as const) {
      const id = `w${week}-${name}`
      exercises.push({
        id,
        exercise_id: `ex-${name}`,
        order_index: orderIndex,
        target_sets: targetSets,
        week_number: week,
        is_deload: week === 5,
        day_number: 1,
        muscle_group: 'biceps',
        secondary_muscle_groups: [],
      })
      if (loggedWeeks.includes(week)) {
        for (let setNumber = 1; setNumber <= targetSets; setNumber++) {
          sets.push({
            mesocycle_workout_exercise_id: id,
            set_number: setNumber,
            weight: 20,
            reps: 10,
            rir: 2,
            completed_at: '2026-01-01T00:00:00Z',
            skipped_at: null,
          })
        }
      }
    }
  }
  db.tables.mesocycle_workout_exercises = exercises
  db.tables.workout_sets = sets
  db.tables.volume_adjustments = []
  db.tables.exercise_set_markers = []
  db.unique.volume_adjustments = [['source_workout_id', 'dedupe_key']]

  db.selectOverride.mesocycle_workout_exercises = () =>
    db.tables.mesocycle_workout_exercises!.map((row) => ({
      id: row.id,
      exercise_id: row.exercise_id,
      order_index: row.order_index,
      target_sets: row.target_sets,
      exercises: {
        name: row.exercise_id,
        muscle_group: row.muscle_group,
        secondary_muscle_groups: row.secondary_muscle_groups,
      },
      mesocycle_workouts: {
        id: `workout-w${row.week_number}d${row.day_number}`,
        day_number: row.day_number,
        mesocycle_weeks: {
          week_number: row.week_number,
          is_deload: row.is_deload,
          mesocycle_id: 'meso-1',
        },
      },
      workout_sets: db.tables.workout_sets!.filter(
        (set) => set.mesocycle_workout_exercise_id === row.id,
      ),
    }))
}

function targetSets(id: string) {
  return fake.db.tables.mesocycle_workout_exercises!.find((row) => row.id === id)!.target_sets
}

function input(overrides: Partial<EvaluateInput> = {}): EvaluateInput {
  return {
    mesocycleId: 'meso-1',
    workoutId: 'workout-w3d1',
    weekNumber: 3,
    dayNumber: 1,
    targetRir: 2,
    muscleGroup: 'biceps',
    feedback: { recovery: 'recovered_early', pump: 'moderate', workload: 'too_easy' },
    exercises: [
      { rowId: 'w3-curl', exerciseId: 'ex-curl', name: 'Curl', orderIndex: 0, jointPain: 'none' },
      {
        rowId: 'w3-hammer',
        exerciseId: 'ex-hammer',
        name: 'Hammer Curl',
        orderIndex: 1,
        jointPain: 'none',
      },
    ],
    ...overrides,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  fake.db = createFakeDb()
  seed(fake.db)
})

describe('evaluateMuscleGroup', () => {
  it('adds one set to the pain-free exercise with the fewest sets in later training weeks', async () => {
    const store = useFeedbackStore()
    const { result, error } = await store.evaluateMuscleGroup(input())

    expect(error).toBeNull()
    expect(result?.decision.volume).toMatchObject({ action: 'add_set', rowId: 'w3-hammer' })
    expect(targetSets('w4-hammer')).toBe(3)
    expect(targetSets('w5-hammer')).toBe(2) // deload week unchanged
    expect(targetSets('w3-hammer')).toBe(2) // current week unchanged

    expect(fake.db.tables.volume_adjustments).toHaveLength(1)
    expect(fake.db.tables.volume_adjustments![0]).toMatchObject({
      action: 'add_set',
      target_exercise_row_id: 'w4-hammer',
      target_week_number: 4,
      previous_sets: 2,
      new_sets: 3,
      reason_code: 'progress_ready',
    })
    expect(fake.db.tables.volume_adjustments![0]!.feedback_snapshot).toMatchObject({
      recovery: 'recovered_early',
      workload: 'too_easy',
      jointPain: 'none',
      trend: 'stagnant',
    })
  })

  it('does not apply the same adjustment twice when feedback is submitted again', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())
    await store.evaluateMuscleGroup(input())

    expect(fake.db.tables.volume_adjustments).toHaveLength(1)
    expect(targetSets('w4-hammer')).toBe(3)
  })

  it('reverts the adjustment when changed feedback no longer supports it', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())
    await store.evaluateMuscleGroup(
      input({
        feedback: { recovery: 'just_in_time', pump: 'moderate', workload: 'too_easy' },
      }),
    )

    expect(fake.db.tables.volume_adjustments).toHaveLength(0)
    expect(targetSets('w4-hammer')).toBe(2)
  })

  it('keeps the adjustment when the next session has already started', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())
    fake.db.tables.workout_sets!.push({
      mesocycle_workout_exercise_id: 'w4-hammer',
      set_number: 1,
      weight: 20,
      reps: 10,
      rir: 2,
      completed_at: '2026-01-08T00:00:00Z',
      skipped_at: null,
    })
    await store.evaluateMuscleGroup(
      input({
        feedback: { recovery: 'recovered_early', pump: 'moderate', workload: 'appropriate' },
      }),
    )

    expect(fake.db.tables.volume_adjustments).toHaveLength(1)
    expect(targetSets('w4-hammer')).toBe(3)
  })

  it('never applies a rejected adjustment again', async () => {
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())
    await store.undoAdjustment(result!.adjustments[0]!)

    expect(targetSets('w4-hammer')).toBe(2)
    expect(fake.db.tables.volume_adjustments![0]!.status).toBe('rejected')

    await store.evaluateMuscleGroup(input())
    expect(fake.db.tables.volume_adjustments).toHaveLength(1)
    expect(targetSets('w4-hammer')).toBe(2)
  })

  it('lets the user modify the set count of an adjustment', async () => {
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())
    await store.modifyAdjustment(result!.adjustments[0]!, 5)

    expect(targetSets('w4-hammer')).toBe(5)
    expect(fake.db.tables.volume_adjustments![0]).toMatchObject({ status: 'modified', new_sets: 5 })

    // A modified adjustment is never recalculated.
    await store.evaluateMuscleGroup(
      input({ feedback: { recovery: 'still_sore', pump: 'low', workload: 'appropriate' } }),
    )
    expect(targetSets('w4-hammer')).toBe(5)
  })

  it('removes a set and recommends a swap for an exercise with a lot of joint pain', async () => {
    const store = useFeedbackStore()
    const exercises = input().exercises.map((exercise) =>
      exercise.rowId === 'w3-curl' ? { ...exercise, jointPain: 'a_lot' as const } : exercise,
    )
    await store.evaluateMuscleGroup(input({ exercises }))

    const actions = fake.db.tables.volume_adjustments!.map((row) => row.action).sort()
    expect(actions).toEqual(['remove_set', 'swap_recommended'])
    expect(targetSets('w4-curl')).toBe(2)
    expect(targetSets('w4-hammer')).toBe(2) // no second reduction, no compensation
  })

  it('adds a set even when another session already added one for the same week', async () => {
    fake.db.tables.volume_adjustments!.push({
      id: 'other',
      mesocycle_id: 'meso-1',
      source_workout_id: 'workout-w3d2',
      dedupe_key: 'group:biceps:add_set',
      muscle_group: 'biceps',
      action: 'add_set',
      target_week_number: 4,
      status: 'applied',
    })
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())

    expect(result?.decision.volume).toMatchObject({ action: 'add_set', reason: 'progress_ready' })
    expect(targetSets('w4-hammer')).toBe(3)
  })

  it('adds no set from a session in the first week', async () => {
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(
      input({
        workoutId: 'workout-w1d1',
        weekNumber: 1,
        exercises: input().exercises.map((exercise) => ({
          ...exercise,
          rowId: exercise.rowId.replace('w3', 'w1'),
        })),
      }),
    )

    expect(result?.decision.volume).toMatchObject({ action: 'none', reason: 'first_week' })
    expect(targetSets('w2-hammer')).toBe(2)
  })

  it('changes nothing when recovery is unknown', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(
      input({ feedback: { recovery: null, pump: 'low', workload: 'too_easy' } }),
    )
    expect(fake.db.tables.volume_adjustments).toHaveLength(0)
  })

  it('treats sets without RIR as not comparable: performance is unknown, the set is still added', async () => {
    for (const set of fake.db.tables.workout_sets!) set.rir = null
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())
    expect(result?.decision.groupTrend).toBe('unknown')
    expect(result?.decision.volume.action).toBe('add_set')
  })

  it('returns an error and leaves the set counts when writing the log fails', async () => {
    fake.db.failOn = { table: 'volume_adjustments', op: 'insert' }
    const store = useFeedbackStore()
    const { result, error } = await store.evaluateMuscleGroup(input())

    expect(result).toBeNull()
    expect(error).toBeInstanceOf(Error)
    expect(targetSets('w4-hammer')).toBe(2)
  })
})

describe('review fixes', () => {
  function logSets(rowId: string, count: number) {
    for (let setNumber = 1; setNumber <= count; setNumber++) {
      fake.db.tables.workout_sets!.push({
        mesocycle_workout_exercise_id: rowId,
        set_number: setNumber,
        weight: 20,
        reps: 10,
        rir: 2,
        completed_at: '2026-01-08T00:00:00Z',
        skipped_at: null,
      })
    }
  }

  function makePerformanceDecrease() {
    for (const set of fake.db.tables.workout_sets!) {
      const week = Number(String(set.mesocycle_workout_exercise_id).slice(1, 2))
      set.reps = 14 - week * 2
    }
  }

  it('applies the volume change of a second muscle group of the same workout', async () => {
    fake.db.tables.volume_adjustments!.push({
      id: 'chest',
      mesocycle_id: 'meso-1',
      source_workout_id: 'workout-w3d1',
      dedupe_key: 'group:chest:add_set',
      muscle_group: 'chest',
      action: 'add_set',
      target_week_number: 4,
      status: 'applied',
    })
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())

    expect(targetSets('w4-hammer')).toBe(3)
    expect(fake.db.tables.volume_adjustments!.map((row) => row.dedupe_key).sort()).toEqual([
      'group:biceps:add_set',
      'group:chest:add_set',
    ])
  })

  it('does not change a later week that holds a different exercise', async () => {
    fake.db.tables.mesocycle_workout_exercises!.find((row) => row.id === 'w4-hammer')!.exercise_id =
      'ex-other'
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())

    expect(targetSets('w4-hammer')).toBe(2)
  })

  it('keeps logged sets when the user undoes an adjustment after the session', async () => {
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())
    logSets('w4-hammer', 3)

    await store.undoAdjustment(result!.adjustments[0]!)

    const logged = fake.db.tables.workout_sets!.filter(
      (set) => set.mesocycle_workout_exercise_id === 'w4-hammer',
    )
    expect(logged).toHaveLength(3)
    expect(targetSets('w4-hammer')).toBe(3)
    expect(fake.db.tables.volume_adjustments![0]!.status).toBe('rejected')
  })

  it('keeps logged sets when the user lowers the set count', async () => {
    const store = useFeedbackStore()
    const { result } = await store.evaluateMuscleGroup(input())
    logSets('w4-hammer', 2)

    await store.modifyAdjustment(result!.adjustments[0]!, 1)

    expect(targetSets('w4-hammer')).toBe(2)
    expect(
      fake.db.tables.workout_sets!.filter(
        (set) => set.mesocycle_workout_exercise_id === 'w4-hammer',
      ),
    ).toHaveLength(2)
  })

  it('resolves every open deload recommendation of the mesocycle', async () => {
    for (const id of ['a', 'b']) {
      fake.db.tables.volume_adjustments!.push({
        id,
        mesocycle_id: 'meso-1',
        source_workout_id: `workout-${id}`,
        dedupe_key: 'group:biceps:deload_recommended',
        action: 'deload_recommended',
        status: 'applied',
      })
    }
    const store = useFeedbackStore()
    await store.resolveDeload('meso-1', 'rejected')

    expect(fake.db.tables.volume_adjustments!.map((row) => row.status)).toEqual([
      'rejected',
      'rejected',
    ])
  })

  it('recommends a deload one time for each mesocycle', async () => {
    makePerformanceDecrease()
    const store = useFeedbackStore()
    const feedback = {
      recovery: 'just_in_time',
      pump: 'moderate',
      workload: 'appropriate',
    } as const

    const first = await store.evaluateMuscleGroup(input({ feedback }))
    expect(first.result?.decision.deloadRecommended).toBe(true)
    const deloadRows = () =>
      fake.db.tables.volume_adjustments!.filter((row) => row.action === 'deload_recommended')
    expect(deloadRows()).toHaveLength(1)

    await store.resolveDeload('meso-1', 'rejected')
    await store.evaluateMuscleGroup(input({ feedback, workoutId: 'workout-w3d2' }))

    expect(deloadRows()).toHaveLength(1)
    expect(deloadRows()[0]!.status).toBe('rejected')
  })

  it('releases adjustments on rows whose exercise was swapped', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())
    expect(targetSets('w4-hammer')).toBe(3)

    await store.releaseAdjustments(['w4-hammer'])

    expect(targetSets('w4-hammer')).toBe(2)
    expect(fake.db.tables.volume_adjustments![0]!.status).toBe('rejected')
  })
})

describe('feedback answers', () => {
  it('upserts one muscle group row per workout and keeps earlier answers', async () => {
    const store = useFeedbackStore()
    await store.saveMuscleGroupFeedback('workout-1', 'biceps', { recovery: 'never_sore' })
    await store.saveMuscleGroupFeedback('workout-1', 'biceps', { pump: 'low' })

    expect(fake.db.tables.muscle_group_feedback).toHaveLength(1)
    expect(fake.db.tables.muscle_group_feedback![0]).toMatchObject({
      recovery: 'never_sore',
      pump: 'low',
    })
  })

  it('upserts joint pain per exercise row', async () => {
    const store = useFeedbackStore()
    await store.saveJointPain('row-1', 'none')
    await store.saveJointPain('row-1', 'a_little')

    expect(fake.db.tables.exercise_feedback).toEqual([
      expect.objectContaining({ mesocycle_workout_exercise_id: 'row-1', joint_pain: 'a_little' }),
    ])
  })
})

describe('fetchWorkoutFeedback', () => {
  it('finds muscle groups trained in an earlier session', async () => {
    const store = useFeedbackStore()
    const week1 = await store.fetchWorkoutFeedback({
      mesocycleId: 'meso-1',
      workoutId: 'workout-w1d1',
      weekNumber: 1,
      dayNumber: 1,
      exerciseRowIds: ['w1-curl'],
    })
    const week2 = await store.fetchWorkoutFeedback({
      mesocycleId: 'meso-1',
      workoutId: 'workout-w2d1',
      weekNumber: 2,
      dayNumber: 1,
      exerciseRowIds: ['w2-curl'],
    })

    expect(week1.previousMuscleGroups).toEqual([])
    expect(week2.previousMuscleGroups).toEqual(['biceps'])
  })

  it('returns adjustments on the workout rows and a pending deload', async () => {
    const store = useFeedbackStore()
    await store.evaluateMuscleGroup(input())
    fake.db.tables.volume_adjustments!.push({
      id: 'deload',
      mesocycle_id: 'meso-1',
      source_workout_id: 'workout-w3d1',
      dedupe_key: 'group:biceps:deload_recommended',
      muscle_group: 'biceps',
      action: 'deload_recommended',
      reason_code: 'repeated_decrease',
      status: 'applied',
    })

    const feedback = await store.fetchWorkoutFeedback({
      mesocycleId: 'meso-1',
      workoutId: 'workout-w4d1',
      weekNumber: 4,
      dayNumber: 1,
      exerciseRowIds: ['w4-curl', 'w4-hammer'],
    })

    expect(feedback.adjustments).toHaveLength(1)
    expect(feedback.adjustments[0]).toMatchObject({ action: 'add_set', newSets: 3 })
    expect(feedback.pendingDeload?.id).toBe('deload')
  })
})

describe('reevaluateCurrentWeek', () => {
  function seedFeedback(workoutId: string, feedback: Row = {}) {
    fake.db.tables.muscle_group_feedback = [
      {
        mesocycle_workout_id: workoutId,
        muscle_group: 'biceps',
        recovery: 'never_sore',
        pump: 'low',
        workload: 'appropriate',
        ...feedback,
      },
    ]
    fake.db.tables.exercise_feedback = ['curl', 'hammer'].map((name) => ({
      mesocycle_workout_exercise_id: `${workoutId.slice(8, 10)}-${name}`,
      joint_pain: 'none',
    }))
  }

  it('applies the current rules to the finished sessions of the current week', async () => {
    seed(fake.db, { loggedWeeks: [1, 2] })
    seedFeedback('workout-w2d1')
    const store = useFeedbackStore()
    const { evaluated, error } = await store.reevaluateCurrentWeek('meso-1')

    expect(error).toBeNull()
    expect(evaluated).toBe(true)
    expect(targetSets('w2-hammer')).toBe(2)
    expect(targetSets('w3-hammer')).toBe(3)
    expect(targetSets('w4-hammer')).toBe(3)
    expect(targetSets('w5-hammer')).toBe(2) // deload week unchanged
    expect(fake.db.tables.volume_adjustments![0]).toMatchObject({
      source_workout_id: 'workout-w2d1',
      action: 'add_set',
      target_week_number: 3,
    })
  })

  it('changes nothing when it runs a second time', async () => {
    seed(fake.db, { loggedWeeks: [1, 2] })
    seedFeedback('workout-w2d1')
    const store = useFeedbackStore()
    await store.reevaluateCurrentWeek('meso-1')
    await store.reevaluateCurrentWeek('meso-1')

    expect(targetSets('w3-hammer')).toBe(3)
    expect(fake.db.tables.volume_adjustments).toHaveLength(1)
  })

  it('does not evaluate a session of the first week', async () => {
    seed(fake.db, { loggedWeeks: [1] })
    seedFeedback('workout-w1d1')
    const store = useFeedbackStore()
    const { evaluated } = await store.reevaluateCurrentWeek('meso-1')

    expect(evaluated).toBe(false)
    expect(targetSets('w2-hammer')).toBe(2)
  })

  it('does not evaluate a session that is not finished', async () => {
    seed(fake.db, { loggedWeeks: [1, 2] })
    seedFeedback('workout-w2d1')
    fake.db.tables.workout_sets = fake.db.tables.workout_sets!.filter(
      (set) => !(set.mesocycle_workout_exercise_id === 'w2-hammer' && set.set_number === 2),
    )
    const store = useFeedbackStore()
    const { evaluated } = await store.reevaluateCurrentWeek('meso-1')

    expect(evaluated).toBe(false)
    expect(targetSets('w3-hammer')).toBe(2)
  })

  it('does not put back a set that the user rejected', async () => {
    seed(fake.db, { loggedWeeks: [1, 2] })
    seedFeedback('workout-w2d1')
    fake.db.tables.volume_adjustments!.push({
      id: 'rejected',
      mesocycle_id: 'meso-1',
      source_workout_id: 'workout-w2d1',
      dedupe_key: 'group:biceps:add_set',
      muscle_group: 'biceps',
      action: 'add_set',
      source_exercise_row_id: 'w2-hammer',
      target_exercise_row_id: 'w3-hammer',
      target_week_number: 3,
      previous_sets: 2,
      new_sets: 3,
      status: 'rejected',
    })
    const store = useFeedbackStore()
    await store.reevaluateCurrentWeek('meso-1')

    expect(targetSets('w3-hammer')).toBe(2)
  })
})

describe('reevaluateOnce', () => {
  it('evaluates a mesocycle one time for each rules version', async () => {
    localStorage.clear()
    seed(fake.db, { loggedWeeks: [1, 2] })
    fake.db.tables.muscle_group_feedback = []
    fake.db.tables.exercise_feedback = []
    const store = useFeedbackStore()
    await store.reevaluateOnce('meso-1')
    const callsAfterFirst = fake.db.calls.length
    const again = await store.reevaluateOnce('meso-1')

    expect(again).toBe(false)
    expect(fake.db.calls).toHaveLength(callsAfterFirst)
  })
})
