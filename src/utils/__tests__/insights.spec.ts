import { describe, it, expect } from 'vitest'
import {
  buildWeeks,
  exerciseProgress,
  filterToRecentWeeks,
  formatCompact,
  formatSignedPercent,
  muscleGroupBreakdown,
  summarize,
  type InsightRow,
} from '../insights'

function row(overrides: Partial<InsightRow> = {}): InsightRow {
  return {
    mesocycle_id: 'meso-1',
    mesocycle_name: 'Block',
    week_number: 1,
    is_deload: false,
    week_start: '2026-01-05',
    exercise_id: 'bench',
    exercise_name: 'Bench Press',
    muscle_group: 'chest',
    sets: 3,
    reps: 24,
    volume: 2400,
    top_weight: 100,
    top_reps: 8,
    best_e1rm: 100,
    ...overrides,
  }
}

describe('buildWeeks', () => {
  it('adds the exercises of one mesocycle week together', () => {
    const weeks = buildWeeks(
      [
        row(),
        row({ exercise_id: 'squat', muscle_group: 'quads', sets: 4, reps: 20, volume: 3000 }),
      ],
      'mesocycle',
    )

    expect(weeks).toHaveLength(1)
    expect(weeks[0]).toMatchObject({
      label: 'W1',
      title: 'Week 1',
      sets: 7,
      reps: 44,
      volume: 5400,
      isDeload: false,
    })
  })

  it('merges a mesocycle week that crosses two calendar weeks', () => {
    const weeks = buildWeeks(
      [row({ week_start: '2026-01-05' }), row({ week_start: '2026-01-12', sets: 2 })],
      'mesocycle',
    )
    expect(weeks).toHaveLength(1)
    expect(weeks[0]!.sets).toBe(5)
  })

  it('uses calendar weeks for all time and fills a missed week with zero', () => {
    const weeks = buildWeeks(
      [
        row({ week_start: '2026-01-05' }),
        row({ week_start: '2026-01-19', mesocycle_id: 'meso-2', week_number: 1 }),
      ],
      'all',
    )

    expect(weeks.map((week) => week.key)).toEqual(['2026-01-05', '2026-01-12', '2026-01-19'])
    expect(weeks[0]!.label).toBe('5 Jan')
    expect(weeks[0]!.title).toBe('Week of 5 Jan 2026')
    expect(weeks[1]).toMatchObject({ sets: 0, reps: 0, volume: 0, strength: null })
  })

  it('sorts mesocycle weeks by number, also above week 9', () => {
    const weeks = buildWeeks(
      [row({ week_number: 10 }), row({ week_number: 9 }), row({ week_number: 11 })],
      'mesocycle',
    )
    expect(weeks.map((week) => week.label)).toEqual(['W9', 'W10', 'W11'])
  })

  it('starts strength at 0 and follows the estimated one-rep max', () => {
    const weeks = buildWeeks(
      [
        row({ week_number: 1, best_e1rm: 100 }),
        row({ week_number: 2, best_e1rm: 105 }),
        row({ week_number: 3, best_e1rm: 110 }),
      ],
      'mesocycle',
    )
    expect(weeks[0]!.strength).toBe(0)
    expect(weeks[1]!.strength).toBeCloseTo(5)
    expect(weeks[2]!.strength).toBeCloseTo(10)
  })

  it('does not let a new exercise move the strength index', () => {
    const weeks = buildWeeks(
      [
        row({ week_number: 1, best_e1rm: 100 }),
        row({ week_number: 2, best_e1rm: 110 }),
        // A light exercise that is new in week 2.
        row({ week_number: 2, exercise_id: 'curl', best_e1rm: 30 }),
        row({ week_number: 3, best_e1rm: 110 }),
        row({ week_number: 3, exercise_id: 'curl', best_e1rm: 33 }),
      ],
      'mesocycle',
    )
    expect(weeks[1]!.strength).toBeCloseTo(10)
    // Bench did not change and curl went up 10 percent: geometric mean on top of 1.10.
    expect(weeks[2]!.strength).toBeCloseTo((1.1 * Math.sqrt(1.1) - 1) * 100)
  })

  it('ignores deload weeks for strength and marks them', () => {
    const weeks = buildWeeks(
      [
        row({ week_number: 1, best_e1rm: 100 }),
        row({ week_number: 2, best_e1rm: 80, is_deload: true }),
        row({ week_number: 3, best_e1rm: 104 }),
      ],
      'mesocycle',
    )
    expect(weeks[1]).toMatchObject({ isDeload: true, strength: null })
    expect(weeks[2]!.strength).toBeCloseTo(4)
  })

  it('gives no strength value for exercises without weight', () => {
    const weeks = buildWeeks([row({ best_e1rm: null, top_weight: 0 })], 'mesocycle')
    expect(weeks[0]!.strength).toBeNull()
  })

  it('returns an empty list for no rows', () => {
    expect(buildWeeks([], 'all')).toEqual([])
  })
})

describe('summarize', () => {
  it('totals the weeks and averages over the weeks with sets', () => {
    const weeks = buildWeeks(
      [
        row({ week_start: '2026-01-05', sets: 10, reps: 80, volume: 1000, best_e1rm: 100 }),
        row({ week_start: '2026-01-19', sets: 20, reps: 120, volume: 3000, best_e1rm: 108 }),
      ],
      'all',
    )
    const summary = summarize(weeks)

    expect(summary).toMatchObject({
      sets: 30,
      reps: 200,
      volume: 4000,
      weeksTrained: 2,
      setsPerWeek: 15,
      repsPerWeek: 100,
      volumePerWeek: 2000,
    })
    expect(summary.strength).toBeCloseTo(8)
  })

  it('has no strength change with only one week', () => {
    expect(summarize(buildWeeks([row()], 'mesocycle')).strength).toBeNull()
  })

  it('does not divide by zero for no weeks', () => {
    expect(summarize([])).toMatchObject({ sets: 0, setsPerWeek: 0, strength: null })
  })
})

describe('filterToRecentWeeks', () => {
  const rows = [
    row({ week_start: '2026-01-05' }),
    row({ week_start: '2026-01-12' }),
    row({ week_start: '2026-01-19' }),
  ]

  it('keeps the last weeks, counted from the latest week with data', () => {
    expect(filterToRecentWeeks(rows, 2).map((r) => r.week_start)).toEqual([
      '2026-01-12',
      '2026-01-19',
    ])
  })

  it('keeps all rows for null', () => {
    expect(filterToRecentWeeks(rows, null)).toHaveLength(3)
  })
})

describe('muscleGroupBreakdown', () => {
  it('totals sets for each muscle group, largest first', () => {
    const groups = muscleGroupBreakdown(
      [
        row({ week_number: 1, sets: 3 }),
        row({ week_number: 2, sets: 5 }),
        row({ week_number: 1, exercise_id: 'squat', muscle_group: 'quads', sets: 4 }),
      ],
      'mesocycle',
    )

    expect(groups).toEqual([
      { muscleGroup: 'chest', sets: 8, setsPerWeek: 4, share: 1 },
      { muscleGroup: 'quads', sets: 4, setsPerWeek: 2, share: 0.5 },
    ])
  })
})

describe('exerciseProgress', () => {
  it('compares the first week with the latest week', () => {
    const [bench] = exerciseProgress(
      [
        row({ week_number: 1, best_e1rm: 100 }),
        row({ week_number: 2, best_e1rm: 112 }),
        row({ week_number: 3, best_e1rm: 110 }),
      ],
      'mesocycle',
    )

    expect(bench).toMatchObject({
      name: 'Bench Press',
      measure: 'e1rm',
      first: 100,
      latest: 110,
      best: 112,
      sets: 9,
    })
    expect(bench!.changePercent).toBeCloseTo(10)
  })

  it('uses reps for an exercise without weight', () => {
    const [pullUp] = exerciseProgress(
      [
        row({ exercise_id: 'pull-up', week_number: 1, best_e1rm: null, top_reps: 8 }),
        row({ exercise_id: 'pull-up', week_number: 2, best_e1rm: null, top_reps: 10 }),
      ],
      'mesocycle',
    )
    expect(pullUp).toMatchObject({ measure: 'reps', first: 8, latest: 10 })
    expect(pullUp!.changePercent).toBeCloseTo(25)
  })

  it('ignores deload weeks and has no change for one week', () => {
    const [bench] = exerciseProgress(
      [
        row({ week_number: 1, best_e1rm: 100 }),
        row({ week_number: 2, best_e1rm: 80, is_deload: true }),
      ],
      'mesocycle',
    )
    expect(bench).toMatchObject({ first: 100, latest: 100, changePercent: null })
  })

  it('puts the largest gain first and exercises with one week last', () => {
    const list = exerciseProgress(
      [
        row({ exercise_id: 'new', exercise_name: 'New', week_number: 2 }),
        row({ exercise_id: 'a', exercise_name: 'A', week_number: 1, best_e1rm: 100 }),
        row({ exercise_id: 'a', exercise_name: 'A', week_number: 2, best_e1rm: 95 }),
        row({ exercise_id: 'b', exercise_name: 'B', week_number: 1, best_e1rm: 100 }),
        row({ exercise_id: 'b', exercise_name: 'B', week_number: 2, best_e1rm: 120 }),
      ],
      'mesocycle',
    )
    expect(list.map((item) => item.name)).toEqual(['B', 'A', 'New'])
  })

  it('orders the weeks by date across mesocycles for all time', () => {
    const [bench] = exerciseProgress(
      [
        row({ mesocycle_id: 'meso-2', week_number: 1, week_start: '2026-03-02', best_e1rm: 120 }),
        row({ mesocycle_id: 'meso-1', week_number: 4, week_start: '2026-01-26', best_e1rm: 100 }),
      ],
      'all',
    )
    expect(bench).toMatchObject({ first: 100, latest: 120 })
  })
})

describe('formatters', () => {
  it('formats a signed percent', () => {
    expect(formatSignedPercent(4.24)).toBe('+4.2%')
    expect(formatSignedPercent(-1.5)).toBe('−1.5%')
    expect(formatSignedPercent(0.01)).toBe('0%')
  })

  it('keeps small numbers complete and shortens large numbers', () => {
    expect(formatCompact(9_999)).toBe('9,999')
    // The letter case of the suffix depends on the ICU version.
    expect(formatCompact(12_480).toUpperCase()).toBe('12.5K')
  })
})
