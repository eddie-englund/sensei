import { describe, expect, it } from 'vitest'
import { matchTargetReps, type MatchSourceSet } from '@/utils/myoRepMatch'

function set(setNumber: number, overrides: Partial<MatchSourceSet> = {}): MatchSourceSet {
  return { setNumber, reps: null, completedAt: null, skippedAt: null, marker: null, ...overrides }
}

const LOGGED = '2026-01-01T00:00:00Z'

describe('matchTargetReps', () => {
  it('gives the reps of the logged set before the match sets', () => {
    const sets = [
      set(1, { reps: 16, completedAt: LOGGED }),
      set(2, { marker: 'myo_rep_match' }),
      set(3, { marker: 'myo_rep_match' }),
    ]
    expect(matchTargetReps(sets, 2)).toBe(16)
    expect(matchTargetReps(sets, 3)).toBe(16)
  })

  it('uses the nearest set before the match set, not the first set', () => {
    const sets = [
      set(1, { reps: 12, completedAt: LOGGED }),
      set(2, { reps: 10, completedAt: LOGGED }),
      set(3, { marker: 'myo_rep_match' }),
    ]
    expect(matchTargetReps(sets, 3)).toBe(10)
  })

  it('gives null when the nearest set is not logged, also with an earlier logged set', () => {
    const sets = [
      set(1, { reps: 12, completedAt: LOGGED }),
      set(2),
      set(3, { marker: 'myo_rep_match' }),
    ]
    expect(matchTargetReps(sets, 3)).toBeNull()
  })

  it('gives null when the first set is not logged', () => {
    const sets = [set(1), set(2, { marker: 'myo_rep_match' })]
    expect(matchTargetReps(sets, 2)).toBeNull()
  })

  it('does not use a skipped set or a match set as the source', () => {
    const sets = [
      set(1, { skippedAt: LOGGED }),
      set(2, { marker: 'myo_rep_match', reps: 9, completedAt: LOGGED }),
      set(3, { marker: 'myo_rep', reps: 14, completedAt: LOGGED }),
      set(4, { marker: 'myo_rep_match' }),
    ]
    expect(matchTargetReps(sets, 4)).toBe(14)
  })

  it('gives null when the source set is after the match set', () => {
    const sets = [set(1, { marker: 'myo_rep_match' }), set(2, { reps: 12, completedAt: LOGGED })]
    expect(matchTargetReps(sets, 1)).toBeNull()
  })
})
