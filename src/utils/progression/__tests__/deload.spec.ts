import { describe, it, expect } from 'vitest'
import {
  deloadSet,
  deloadSetCounts,
  pickDeloadReference,
  roundDownToAvailableWeight,
} from '../deload'

describe('roundDownToAvailableWeight', () => {
  it('rounds down to a multiple of 2.5 from 10 up', () => {
    expect(roundDownToAvailableWeight(15.5)).toBe(15)
    expect(roundDownToAvailableWeight(15.4)).toBe(15)
    expect(roundDownToAvailableWeight(17.5)).toBe(17.5)
    expect(roundDownToAvailableWeight(70)).toBe(70)
    expect(roundDownToAvailableWeight(57.75)).toBe(57.5)
  })

  it('rounds down to a whole number below 10', () => {
    expect(roundDownToAvailableWeight(8.4)).toBe(8)
    expect(roundDownToAvailableWeight(9.9)).toBe(9)
  })

  it('never rounds a weight down to 0', () => {
    expect(roundDownToAvailableWeight(0.7)).toBe(0.5)
    expect(roundDownToAvailableWeight(0.35)).toBe(0.35)
    expect(roundDownToAvailableWeight(0)).toBe(0)
  })

  it('is not changed by floating-point error', () => {
    expect(roundDownToAvailableWeight(25 * 0.7)).toBe(17.5)
  })
})

describe('deloadSetCounts', () => {
  const slot = (muscleGroup: string | null, targetSets = 3) => ({ muscleGroup, targetSets })

  it('gives one exercise of a muscle group 2 sets', () => {
    expect(deloadSetCounts([slot('chest')])).toEqual([2])
  })

  it('gives two exercises of a muscle group 1 set each', () => {
    expect(deloadSetCounts([slot('chest'), slot('chest')])).toEqual([1, 1])
  })

  it('gives the third exercise of a muscle group 0 sets', () => {
    expect(deloadSetCounts([slot('chest'), slot('chest'), slot('chest')])).toEqual([1, 1, 0])
  })

  it('counts each muscle group separately, in workout order', () => {
    expect(
      deloadSetCounts([slot('chest'), slot('back'), slot('chest'), slot('chest'), slot('back')]),
    ).toEqual([1, 1, 1, 0, 1])
  })

  it('never gives more sets than the exercise has in a training week', () => {
    expect(deloadSetCounts([slot('chest', 1)])).toEqual([1])
    expect(deloadSetCounts([slot('chest', 0), slot('chest', 3)])).toEqual([0, 2])
  })

  it('treats each exercise with no muscle group as its own group', () => {
    expect(deloadSetCounts([slot(null), slot(null)])).toEqual([2, 2])
  })
})

describe('deloadSet', () => {
  it('uses 70% of the weight and keeps the reps of the week before', () => {
    // Maximum at 100: 11 reps. Estimated maximum at 70: about 28 reps.
    // 28 − 8 is above the 10 reps of the week before, so the reps stay 10.
    expect(deloadSet({ weight: 100, reps: 10, rir: 1 })).toEqual({ weight: 70, reps: 10 })
  })

  it('rounds the weight down to an available weight', () => {
    expect(deloadSet({ weight: 22, reps: 10, rir: 1 })).toEqual({ weight: 15, reps: 10 })
  })

  it('subtracts 8 reps from the estimated maximum', () => {
    // A small weight decrease: maximum at 100 is 12 reps (estimate 140), and
    // at 90 it is 16.67 reps. 16.67 − 8 = 8.67: 8 reps.
    expect(
      deloadSet({ weight: 100, reps: 12, rir: 0 }, null, {
        weightFraction: 0.9,
        minRepsFraction: 0.5,
        minRir: 8,
      }),
    ).toEqual({ weight: 90, reps: 8 })
  })

  it('never goes below 50% of the reps of the week before', () => {
    // Bodyweight: the weight cannot decrease. 10 + 1 − 8 = 3, but 50% is 5.
    expect(deloadSet({ weight: 0, reps: 10, rir: 1 })).toEqual({ weight: 0, reps: 5 })
  })

  it('decreases only the reps of a bodyweight set', () => {
    // 20 + 2 − 8 = 14 reps.
    expect(deloadSet({ weight: 0, reps: 20, rir: 2 })).toEqual({ weight: 0, reps: 14 })
  })

  it('uses the fallback RIR when the set has none', () => {
    expect(deloadSet({ weight: 0, reps: 20, rir: null }, 3)).toEqual({ weight: 0, reps: 15 })
    expect(deloadSet({ weight: 0, reps: 20, rir: null })).toEqual({ weight: 0, reps: 12 })
  })

  it('gives no values when there is no set from the week before', () => {
    expect(deloadSet(undefined)).toEqual({ weight: null, reps: null })
  })

  it('gives the weight only when the reps are unknown', () => {
    expect(deloadSet({ weight: 50, reps: null, rir: null })).toEqual({ weight: 35, reps: null })
  })
})

describe('pickDeloadReference', () => {
  const sets = new Map([
    [1, { weight: 100, reps: 10 }],
    [2, { weight: 95, reps: 9 }],
    [3, { weight: null, reps: null }],
  ])

  it('uses the set with the same number', () => {
    expect(pickDeloadReference(sets, 2)).toEqual({ weight: 95, reps: 9 })
  })

  it('uses the nearest usable set before a set with no data', () => {
    expect(pickDeloadReference(sets, 3)).toEqual({ weight: 95, reps: 9 })
    expect(pickDeloadReference(sets, 5)).toEqual({ weight: 95, reps: 9 })
  })

  it('uses the first usable set when no earlier set has data', () => {
    expect(pickDeloadReference(new Map([[2, { weight: 95, reps: 9 }]]), 1)).toEqual({
      weight: 95,
      reps: 9,
    })
  })

  it('gives nothing when there are no sets', () => {
    expect(pickDeloadReference(undefined, 1)).toBeUndefined()
    expect(pickDeloadReference(new Map(), 1)).toBeUndefined()
  })
})
