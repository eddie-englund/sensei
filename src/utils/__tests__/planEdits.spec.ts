import { describe, it, expect } from 'vitest'
import {
  describeChange,
  diffPlanDay,
  nameEdit,
  summarizeDays,
  type EditedPlanRow,
  type PlanRow,
} from '../planEdits'

const BEFORE: PlanRow[] = [
  { exerciseId: 'squat', sets: 3 },
  { exerciseId: 'bench', sets: 2 },
  { exerciseId: 'row', sets: 4 },
]

function kept(...indexes: number[]): EditedPlanRow[] {
  return indexes.map((index) => ({ ...BEFORE[index]!, from: index }))
}

describe('diffPlanDay', () => {
  it('finds no edit when nothing changed', () => {
    expect(diffPlanDay(1, BEFORE, kept(0, 1, 2))).toEqual([])
  })

  it('finds an added exercise and the exercise before it', () => {
    const [squat, bench, row] = kept(0, 1, 2)
    const after = [squat!, { exerciseId: 'curl', sets: 2, from: null }, bench!, row!]

    expect(diffPlanDay(1, BEFORE, after)).toEqual([
      { op: 'add', day: 1, exercise_id: 'curl', sets: 2, after: 'squat' },
    ])
  })

  it('finds an exercise that was added at the start', () => {
    const after = [{ exerciseId: 'curl', sets: 2, from: null }, ...kept(0, 1, 2)]

    expect(diffPlanDay(1, BEFORE, after)).toEqual([
      { op: 'add', day: 1, exercise_id: 'curl', sets: 2, after: null },
    ])
  })

  it('finds a removed exercise', () => {
    expect(diffPlanDay(2, BEFORE, kept(0, 2))).toEqual([
      { op: 'remove', day: 2, exercise_id: 'bench' },
    ])
  })

  it('finds a swap and a set change on the same row', () => {
    const after = kept(0, 1, 2)
    after[1] = { exerciseId: 'dip', sets: 3, from: 1 }

    expect(diffPlanDay(1, BEFORE, after)).toEqual([
      { op: 'sets', day: 1, exercise_id: 'bench', delta: 1 },
      { op: 'swap', day: 1, exercise_id: 'bench', new_exercise_id: 'dip' },
    ])
  })

  it('finds a new order only when kept exercises moved', () => {
    expect(diffPlanDay(1, BEFORE, kept(2, 0, 1))).toEqual([
      { op: 'order', day: 1, exercise_ids: ['row', 'squat', 'bench'] },
    ])
  })

  it('keeps an exercise that was removed and added again', () => {
    const after = [...kept(0, 2), { exerciseId: 'bench', sets: 2, from: null }]

    expect(diffPlanDay(1, BEFORE, after)).toEqual([
      { op: 'order', day: 1, exercise_ids: ['squat', 'row', 'bench'] },
    ])
  })

  it('names the second of two equal exercises by its occurrence', () => {
    const before = [...BEFORE, { exerciseId: 'squat', sets: 1 }]
    const after: EditedPlanRow[] = [...kept(0, 1, 2)]

    expect(diffPlanDay(1, before, after)).toEqual([
      { op: 'remove', day: 1, exercise_id: 'squat', occurrence: 2 },
    ])
  })
})

describe('diffPlanDay with supersets', () => {
  const LINKED: PlanRow[] = [
    { exerciseId: 'squat', sets: 3, supersetKey: null },
    { exerciseId: 'bench', sets: 2, supersetKey: 'a' },
    { exerciseId: 'row', sets: 4, supersetKey: 'a' },
    { exerciseId: 'curl', sets: 2, supersetKey: 'a' },
  ]
  const rows = (...indexes: number[]): EditedPlanRow[] =>
    indexes.map((index) => ({ ...LINKED[index]!, from: index }))

  it('finds a new superset', () => {
    const after = kept(0, 1, 2).map((row, index) => ({
      ...row,
      supersetKey: index > 0 ? 'x' : null,
    }))

    expect(diffPlanDay(1, BEFORE, after)).toEqual([
      { op: 'supersets', day: 1, groups: [['bench', 'row']] },
    ])
  })

  it('finds a removed superset', () => {
    const after = rows(0, 1, 2, 3).map((row) => ({ ...row, supersetKey: null }))

    expect(diffPlanDay(1, LINKED, after)).toEqual([{ op: 'supersets', day: 1, groups: [] }])
  })

  it('finds no superset edit for other keys, a set change, a swap, or a removed row', () => {
    const [squat, bench, , curl] = rows(0, 1, 2, 3)
    const after = [
      squat!,
      { ...bench!, sets: 3, supersetKey: 'other' },
      { ...curl!, exerciseId: 'dip', supersetKey: 'other' },
    ]

    expect(diffPlanDay(1, LINKED, after).map((edit) => edit.op)).toEqual(['sets', 'swap', 'remove'])
  })

  it('puts the superset edit last, with a new exercise in the superset', () => {
    const [squat, bench, row, curl] = rows(0, 1, 2, 3)
    const after = [
      bench!,
      row!,
      curl!,
      { ...squat!, supersetKey: 'b' },
      { exerciseId: 'dip', sets: 2, from: null, supersetKey: 'b' },
    ]

    expect(diffPlanDay(1, LINKED, after)).toEqual([
      { op: 'add', day: 1, exercise_id: 'dip', sets: 2, after: 'squat' },
      { op: 'order', day: 1, exercise_ids: ['bench', 'row', 'curl', 'squat', 'dip'] },
      {
        op: 'supersets',
        day: 1,
        groups: [
          ['bench', 'row', 'curl'],
          ['squat', 'dip'],
        ],
      },
    ])
  })
})

describe('nameEdit and describeChange', () => {
  const nameOf = (id: string) => ({ squat: 'Back Squat', dip: 'Dip' })[id] ?? 'Exercise'
  const dayNameOf = (day: number) => (day === 1 ? 'Push' : undefined)
  const line = (edit: Parameters<typeof nameEdit>[0]) =>
    describeChange(nameEdit(edit, nameOf, dayNameOf))

  it('describes each kind of edit', () => {
    expect(line({ op: 'add', day: 1, exercise_id: 'squat', sets: 1, after: null })).toEqual({
      sign: '+',
      title: 'Back Squat',
      detail: 'Added, 1 set · Push',
    })
    expect(line({ op: 'remove', day: 2, exercise_id: 'squat' })).toEqual({
      sign: '−',
      title: 'Back Squat',
      detail: 'Removed · Day 2',
    })
    expect(line({ op: 'swap', day: 1, exercise_id: 'squat', new_exercise_id: 'dip' })).toEqual({
      sign: '⇄',
      title: 'Dip',
      detail: 'Replaces Back Squat · Push',
    })
    expect(line({ op: 'sets', day: 1, exercise_id: 'squat', delta: -2 })).toEqual({
      sign: '−',
      title: 'Back Squat',
      detail: '2 sets fewer · Push',
    })
    expect(line({ op: 'order', day: 1, exercise_ids: [] }).title).toBe('Push')
    expect(line({ op: 'supersets', day: 1, groups: [] })).toEqual({
      sign: '∞',
      title: 'Push',
      detail: 'New supersets',
    })
    expect(line({ op: 'rep_range', exercise_id: 'squat', min_reps: 6, max_reps: 10 }).detail).toBe(
      '6–10 reps',
    )
    expect(
      line({ op: 'rep_range', exercise_id: 'squat', min_reps: null, max_reps: null }).detail,
    ).toBe('No own rep range')
  })
})

describe('summarizeDays', () => {
  it('counts the days that change and the days that stay', () => {
    expect(
      summarizeDays([
        { week: 1, day: 1, state: 'completed' },
        { week: 2, day: 1, state: 'kept' },
        { week: 3, day: 1, state: 'changed' },
        { week: 4, day: 1, state: 'changed' },
        { week: 4, day: 2, state: 'same' },
      ]),
    ).toBe('2 days change · 1 with logged sets stays · 1 completed stays')
  })

  it('tells when no day changes', () => {
    expect(summarizeDays([{ week: 1, day: 1, state: 'same' }])).toBe('No day changes')
  })
})
