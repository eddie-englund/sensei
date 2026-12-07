import { describe, it, expect } from 'vitest'
import { averageRirDelta, targetRir } from '../rir'
import { combineTrends, performanceTrend, scoreSession, type SessionScore } from '../performance'
import { weeklyVolume } from '../volume'
import { suggestSet } from '../suggest'

describe('targetRir', () => {
  it('ramps from 3 in week 1 to 1 in the last training week', () => {
    expect([1, 2, 3, 4, 5].map((week) => targetRir(week, 5))).toEqual([3, 3, 2, 2, 1])
  })

  it('returns null for a deload week', () => {
    expect(targetRir(6, 5, true)).toBeNull()
  })

  it('returns the start value for a one-week mesocycle', () => {
    expect(targetRir(1, 1)).toBe(3)
  })

  it('returns null when the week count is unknown', () => {
    expect(targetRir(1, 0)).toBeNull()
  })
})

describe('averageRirDelta', () => {
  it('averages recorded RIR minus target and ignores missing values', () => {
    expect(averageRirDelta([3, null, 4], 2)).toBe(1.5)
  })

  it('is null without a target or without recorded values', () => {
    expect(averageRirDelta([3], null)).toBeNull()
    expect(averageRirDelta([null], 2)).toBeNull()
  })
})

describe('scoreSession', () => {
  it('scores the best set and ignores sets without RIR', () => {
    const result = scoreSession([
      { weight: 100, reps: 8, rir: 2 },
      { weight: 120, reps: 8, rir: null },
      { weight: 100, reps: 10, rir: 2 },
    ])
    expect(result).toEqual({ score: 100 * (1 + 12 / 30), topWeight: 100 })
  })

  it('returns null when no set has weight, reps and RIR', () => {
    expect(scoreSession([{ weight: 100, reps: 8, rir: null }])).toBeNull()
  })

  it('scores bodyweight sets from reps', () => {
    expect(scoreSession([{ weight: 0, reps: 10, rir: 2 }])?.score).toBeCloseTo(1.4)
  })
})

function session(score: number, topWeight = 100): SessionScore {
  return { score, topWeight }
}

describe('performanceTrend', () => {
  it('is unknown with fewer than two comparable sessions', () => {
    expect(performanceTrend([session(100)]).trend).toBe('unknown')
    expect(performanceTrend([]).trend).toBe('unknown')
  })

  it('is improving when the last session is more than 2 % better', () => {
    expect(performanceTrend([session(100), session(103)]).trend).toBe('improving')
  })

  it('is decreasing when the last session is more than 2 % worse', () => {
    expect(performanceTrend([session(100), session(97)])).toEqual({
      trend: 'decreasing',
      decreaseStreak: 1,
    })
  })

  it('needs three comparable sessions before it is stagnant', () => {
    expect(performanceTrend([session(100), session(101)]).trend).toBe('unknown')
    expect(performanceTrend([session(100), session(101), session(100.5)]).trend).toBe('stagnant')
  })

  it('is not stagnant when the session before improved', () => {
    expect(performanceTrend([session(100), session(110), session(110)]).trend).toBe('unknown')
  })

  it('ignores sessions without a score', () => {
    expect(performanceTrend([session(100), null, session(110)]).trend).toBe('improving')
  })

  it('stops at sessions that are not comparable (load differs more than 10 %)', () => {
    expect(performanceTrend([session(100, 100), session(130, 130)]).trend).toBe('unknown')
  })

  it('counts decreases in a row', () => {
    expect(performanceTrend([session(110), session(105), session(100)]).decreaseStreak).toBe(2)
  })
})

describe('combineTrends', () => {
  it('is unknown when every trend is unknown', () => {
    expect(combineTrends(['unknown', 'unknown'])).toBe('unknown')
  })

  it('ignores unknown trends', () => {
    expect(combineTrends(['unknown', 'stagnant'])).toBe('stagnant')
  })

  it('takes the majority direction', () => {
    expect(combineTrends(['improving', 'improving', 'decreasing'])).toBe('improving')
    expect(combineTrends(['decreasing', 'stagnant'])).toBe('decreasing')
    expect(combineTrends(['improving', 'decreasing'])).toBe('stagnant')
  })
})

describe('weeklyVolume', () => {
  it('counts direct sets and half of each indirect set', () => {
    const volume = weeklyVolume(
      [
        { targetSets: 3, muscleGroup: 'triceps', secondaryMuscleGroups: [] },
        { targetSets: 4, muscleGroup: 'chest', secondaryMuscleGroups: ['triceps', 'shoulders'] },
        { targetSets: 2, muscleGroup: 'biceps', secondaryMuscleGroups: [] },
        { targetSets: 2, muscleGroup: null, secondaryMuscleGroups: [] },
      ],
      'triceps',
    )
    expect(volume).toBe(5)
  })
})

describe('suggestSet', () => {
  it('suggests one more rep at the same weight by default', () => {
    expect(suggestSet({ weight: 100, reps: 8, rir: 2 }, 2)).toEqual({
      weightPrefill: 100,
      repsPlaceholder: 9,
      weightIncreased: false,
    })
  })

  it('suggests more weight at the same reps when RIR was 2 or more above target', () => {
    expect(suggestSet({ weight: 100, reps: 8, rir: 4 }, 2)).toEqual({
      weightPrefill: 102.5,
      repsPlaceholder: 8,
      weightIncreased: true,
    })
  })

  it('falls back to one more rep when RIR is unknown', () => {
    expect(suggestSet({ weight: 100, reps: 8, rir: null }, 2).weightIncreased).toBe(false)
  })

  it('suggests nothing without a reference set', () => {
    expect(suggestSet(undefined, 2)).toEqual({
      weightPrefill: null,
      repsPlaceholder: null,
      weightIncreased: false,
    })
  })
})
