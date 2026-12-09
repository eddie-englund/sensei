import { describe, it, expect } from 'vitest'
import {
  DEFAULT_REP_RANGE,
  checkReps,
  formatRepRange,
  isExemptFromMax,
  isValidRepRange,
  resolveRepRange,
} from '../repGuidelines'

describe('resolveRepRange', () => {
  it('uses the global range when the exercise has none', () => {
    expect(resolveRepRange(null, DEFAULT_REP_RANGE)).toEqual({
      range: { min: 5, max: 20 },
      source: 'global',
    })
    expect(resolveRepRange(undefined, DEFAULT_REP_RANGE).source).toBe('global')
  })

  it('gives the range of the exercise priority', () => {
    expect(resolveRepRange({ min: 8, max: 12 }, DEFAULT_REP_RANGE)).toEqual({
      range: { min: 8, max: 12 },
      source: 'exercise',
    })
  })
})

describe('checkReps', () => {
  it('gives no alert at the two limits', () => {
    expect(checkReps(5, DEFAULT_REP_RANGE)).toBeNull()
    expect(checkReps(20, DEFAULT_REP_RANGE)).toBeNull()
  })

  it('tells the user to decrease the weight below the minimum', () => {
    expect(checkReps(4, DEFAULT_REP_RANGE)).toEqual({
      kind: 'below',
      message: 'Below 5–20 reps. Decrease the weight.',
    })
  })

  it('tells the user to increase the weight above the maximum', () => {
    expect(checkReps(21, DEFAULT_REP_RANGE)).toEqual({
      kind: 'above',
      message: 'Above 5–20 reps. Increase the weight.',
    })
  })

  it('gives myo-rep sets no maximum', () => {
    expect(checkReps(30, DEFAULT_REP_RANGE, 'myo_rep')).toBeNull()
    expect(checkReps(30, DEFAULT_REP_RANGE, 'myo_rep_match')).toBeNull()
    expect(checkReps(30, { min: 8, max: 12 }, 'myo_rep')).toBeNull()
  })

  it('keeps the minimum for myo-rep sets', () => {
    expect(checkReps(3, DEFAULT_REP_RANGE, 'myo_rep')?.kind).toBe('below')
    expect(checkReps(3, DEFAULT_REP_RANGE, 'myo_rep_match')?.kind).toBe('below')
  })

  it('gives no alert when there is no rep count', () => {
    expect(checkReps(null, DEFAULT_REP_RANGE)).toBeNull()
    expect(checkReps(undefined, DEFAULT_REP_RANGE)).toBeNull()
    expect(checkReps(Number.NaN, DEFAULT_REP_RANGE)).toBeNull()
  })
})

describe('isExemptFromMax', () => {
  it('is true only for the myo-rep markers', () => {
    expect(isExemptFromMax('myo_rep')).toBe(true)
    expect(isExemptFromMax('myo_rep_match')).toBe(true)
    expect(isExemptFromMax(null)).toBe(false)
    expect(isExemptFromMax(undefined)).toBe(false)
  })
})

describe('formatRepRange', () => {
  it('shows one number when the limits are equal', () => {
    expect(formatRepRange({ min: 8, max: 12 })).toBe('8–12')
    expect(formatRepRange({ min: 10, max: 10 })).toBe('10')
  })
})

describe('isValidRepRange', () => {
  it('accepts ordered whole numbers in the limits', () => {
    expect(isValidRepRange({ min: 1, max: 100 })).toBe(true)
    expect(isValidRepRange({ min: 10, max: 10 })).toBe(true)
  })

  it('rejects ranges that the database rejects', () => {
    expect(isValidRepRange({ min: 0, max: 10 })).toBe(false)
    expect(isValidRepRange({ min: 12, max: 8 })).toBe(false)
    expect(isValidRepRange({ min: 5, max: 101 })).toBe(false)
    expect(isValidRepRange({ min: 5.5, max: 10 })).toBe(false)
  })
})
