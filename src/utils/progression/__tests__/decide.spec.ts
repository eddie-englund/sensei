import { describe, it, expect } from 'vitest'
import { decideMuscleGroup, type ExerciseState, type MuscleGroupState } from '../decide'

function exercise(overrides: Partial<ExerciseState> = {}): ExerciseState {
  return {
    rowId: 'row-1',
    orderIndex: 0,
    nextSets: 3,
    jointPain: 'none',
    trend: 'stagnant',
    decreaseStreak: 0,
    rirDelta: 0,
    ...overrides,
  }
}

// Default state: every condition for "add a set" is true.
function state(overrides: Partial<MuscleGroupState> = {}): MuscleGroupState {
  return {
    muscleGroup: 'biceps',
    recovery: 'recovered_early',
    pump: 'moderate',
    workload: 'too_easy',
    exercises: [exercise()],
    nextWeekVolume: 10,
    firstWeek: false,
    ...overrides,
  }
}

describe('decideMuscleGroup: progression', () => {
  it('adds one set when recovery is good and the workload is too easy', () => {
    const decision = decideMuscleGroup(state())
    expect(decision.volume).toEqual({ action: 'add_set', rowId: 'row-1', reason: 'progress_ready' })
  })

  it('accepts "never got sore" as good recovery', () => {
    expect(decideMuscleGroup(state({ recovery: 'never_sore' })).volume.action).toBe('add_set')
  })

  it('adds one set when the workload is appropriate', () => {
    expect(decideMuscleGroup(state({ workload: 'appropriate' })).volume).toMatchObject({
      action: 'add_set',
      reason: 'progress_ready',
    })
  })

  it('does not add a set when the workload is not answered', () => {
    expect(decideMuscleGroup(state({ workload: null })).volume).toMatchObject({
      action: 'none',
      reason: 'hold',
    })
  })

  it('adds a set when the user never got sore, the pump is low and the workload is appropriate', () => {
    const decision = decideMuscleGroup(
      state({ recovery: 'never_sore', pump: 'low', workload: 'appropriate' }),
    )
    expect(decision.volume.action).toBe('add_set')
  })

  it('does not add a set when recovery was just in time', () => {
    expect(decideMuscleGroup(state({ recovery: 'just_in_time' })).volume).toMatchObject({
      action: 'none',
      reason: 'hold',
    })
  })

  it('does not add a set in the first week, so week 2 has the volume of week 1', () => {
    expect(decideMuscleGroup(state({ firstWeek: true })).volume).toMatchObject({
      action: 'none',
      reason: 'first_week',
    })
  })

  it('still removes a set for safety in the first week', () => {
    const decision = decideMuscleGroup(state({ firstWeek: true, recovery: 'still_sore' }))
    expect(decision.volume.action).toBe('remove_set')
  })

  it('holds volume when the pump was amazing', () => {
    expect(decideMuscleGroup(state({ pump: 'amazing' })).volume).toMatchObject({
      action: 'none',
      reason: 'pump_amazing',
    })
  })

  it.each(['improving', 'stagnant', 'decreasing', 'unknown'] as const)(
    'adds a set when performance is %s: the trend is not a condition',
    (trend) => {
      const decision = decideMuscleGroup(state({ exercises: [exercise({ trend })] }))
      expect(decision.volume.action).toBe('add_set')
    },
  )

  it('adds a set when RIR is above target', () => {
    const decision = decideMuscleGroup(state({ exercises: [exercise({ rirDelta: 1.5 })] }))
    expect(decision.volume.action).toBe('add_set')
  })

  it('does not add past the maximum weekly volume', () => {
    expect(decideMuscleGroup(state({ nextWeekVolume: 20 })).volume).toMatchObject({
      action: 'none',
      reason: 'at_max_volume',
    })
  })

  it('adds the set to the pain-free exercise with the fewest sets', () => {
    const decision = decideMuscleGroup(
      state({
        exercises: [
          exercise({ rowId: 'a', orderIndex: 0, nextSets: 2, jointPain: 'a_little' }),
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 4 }),
          exercise({ rowId: 'c', orderIndex: 2, nextSets: 3 }),
        ],
      }),
    )
    expect(decision.volume.rowId).toBe('c')
  })

  it('breaks a tie on set count with the first exercise in the workout', () => {
    const decision = decideMuscleGroup(
      state({
        exercises: [
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 3 }),
          exercise({ rowId: 'a', orderIndex: 0, nextSets: 3 }),
        ],
      }),
    )
    expect(decision.volume.rowId).toBe('a')
  })

  it('does not add a set when no exercise is pain free', () => {
    const decision = decideMuscleGroup(
      state({ exercises: [exercise({ jointPain: 'a_little' }), exercise({ jointPain: null })] }),
    )
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'no_pain_free_exercise' })
  })
})

describe('decideMuscleGroup: safety rules', () => {
  it('removes a set from the exercise with the most sets when still sore', () => {
    const decision = decideMuscleGroup(
      state({
        recovery: 'still_sore',
        exercises: [
          exercise({ rowId: 'a', orderIndex: 0, nextSets: 2 }),
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 4 }),
        ],
      }),
    )
    expect(decision.volume).toEqual({ action: 'remove_set', rowId: 'b', reason: 'still_sore' })
    expect(decision.recoveryNote).toBe(true)
  })

  it('removes a set when the workload is excessive', () => {
    expect(decideMuscleGroup(state({ workload: 'excessive' })).volume).toMatchObject({
      action: 'remove_set',
      reason: 'excessive_workload',
    })
  })

  it('removes a set for "still sore" even below the minimum volume', () => {
    const decision = decideMuscleGroup(state({ recovery: 'still_sore', nextWeekVolume: 3 }))
    expect(decision.volume.action).toBe('remove_set')
  })

  it('never removes the last set of an exercise', () => {
    const decision = decideMuscleGroup(
      state({ recovery: 'still_sore', exercises: [exercise({ nextSets: 1 })] }),
    )
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'at_min_sets' })
  })

  it('removes a set when pushing it with "just in time" recovery', () => {
    const decision = decideMuscleGroup(state({ workload: 'pushing_it', recovery: 'just_in_time' }))
    expect(decision.volume).toMatchObject({ action: 'remove_set', reason: 'pushing_it_strained' })
  })

  it('removes a set when pushing it with decreasing performance', () => {
    const decision = decideMuscleGroup(
      state({ workload: 'pushing_it', exercises: [exercise({ trend: 'decreasing' })] }),
    )
    expect(decision.volume.action).toBe('remove_set')
  })

  it('keeps the minimum weekly volume when pushing it', () => {
    const decision = decideMuscleGroup(
      state({ workload: 'pushing_it', recovery: 'just_in_time', nextWeekVolume: 6 }),
    )
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'at_min_volume' })
  })

  it('maintains volume when pushing it with good recovery and stable performance', () => {
    expect(decideMuscleGroup(state({ workload: 'pushing_it' })).volume).toMatchObject({
      action: 'none',
      reason: 'pushing_it_hold',
    })
  })

  it('stops an exercise with a lot of joint pain: recommends a swap and removes a set', () => {
    const decision = decideMuscleGroup(
      state({ exercises: [exercise({ rowId: 'a', jointPain: 'a_lot' })] }),
    )
    expect(decision.exerciseActions).toEqual([
      { rowId: 'a', action: 'swap_recommended', reason: 'joint_pain_a_lot' },
      { rowId: 'a', action: 'remove_set', reason: 'joint_pain_a_lot' },
    ])
  })

  it('adds a set to another exercise of the group, never to the painful one', () => {
    const decision = decideMuscleGroup(
      state({
        exercises: [
          exercise({ rowId: 'a', orderIndex: 0, nextSets: 2, jointPain: 'a_little' }),
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 3, jointPain: 'none' }),
        ],
      }),
    )
    expect(decision.volume).toMatchObject({ action: 'add_set', rowId: 'b' })
  })
})

describe('decideMuscleGroup: conflicting and missing feedback', () => {
  it('lets "still sore" win over "too easy"', () => {
    const decision = decideMuscleGroup(state({ recovery: 'still_sore', workload: 'too_easy' }))
    expect(decision.volume.action).toBe('remove_set')
  })

  it('lets "excessive" win over improving performance', () => {
    const decision = decideMuscleGroup(
      state({ workload: 'excessive', exercises: [exercise({ trend: 'improving' })] }),
    )
    expect(decision.volume.action).toBe('remove_set')
  })

  it('does not remove a second set when joint pain already removed one', () => {
    const decision = decideMuscleGroup(
      state({
        recovery: 'still_sore',
        exercises: [
          exercise({ rowId: 'a', jointPain: 'a_lot', nextSets: 3 }),
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 4 }),
        ],
      }),
    )
    expect(decision.exerciseActions.some((action) => action.action === 'remove_set')).toBe(true)
    expect(decision.volume.action).toBe('none')
  })

  it('does not compensate for a set removed for joint pain', () => {
    const decision = decideMuscleGroup(
      state({
        exercises: [
          exercise({ rowId: 'a', jointPain: 'a_lot', nextSets: 3 }),
          exercise({ rowId: 'b', orderIndex: 1, nextSets: 2 }),
        ],
      }),
    )
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'joint_pain_a_lot' })
  })

  it('never adds a set when recovery is unknown (first session of the muscle group)', () => {
    expect(decideMuscleGroup(state({ recovery: null })).volume.action).toBe('none')
  })

  it('holds when all feedback is missing', () => {
    const decision = decideMuscleGroup(
      state({
        recovery: null,
        pump: null,
        workload: null,
        exercises: [exercise({ jointPain: null, trend: 'unknown', rirDelta: null })],
      }),
    )
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'hold' })
    expect(decision.exerciseActions).toEqual([])
    expect(decision.deloadRecommended).toBe(false)
  })

  it('changes nothing when there is no later training week', () => {
    const decision = decideMuscleGroup(state({ nextWeekVolume: null }))
    expect(decision.volume).toMatchObject({ action: 'none', reason: 'no_later_weeks' })
  })
})

describe('decideMuscleGroup: deload', () => {
  it('recommends a deload when most exercises decreased in sessions in a row', () => {
    const decision = decideMuscleGroup(
      state({
        exercises: [
          exercise({ rowId: 'a', trend: 'decreasing', decreaseStreak: 2 }),
          exercise({ rowId: 'b', trend: 'decreasing', decreaseStreak: 3 }),
          exercise({ rowId: 'c', trend: 'stagnant', decreaseStreak: 0 }),
        ],
      }),
    )
    expect(decision.deloadRecommended).toBe(true)
  })

  it('does not recommend a deload after one decrease', () => {
    const decision = decideMuscleGroup(
      state({ exercises: [exercise({ trend: 'decreasing', decreaseStreak: 1 })] }),
    )
    expect(decision.deloadRecommended).toBe(false)
  })
})
