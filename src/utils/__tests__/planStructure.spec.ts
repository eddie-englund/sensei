import { describe, it, expect } from 'vitest'
import { matchSlotRows, withStartingSets, type SlotRow } from '../planStructure'

describe('withStartingSets', () => {
  it('takes the exercises of the last week and the set counts of week 1', () => {
    expect(
      withStartingSets(
        [
          { exercise_id: 'bench', target_sets: 5 },
          { exercise_id: 'curl', target_sets: 2 },
        ],
        [
          { exercise_id: 'bench', target_sets: 3 },
          { exercise_id: 'removed', target_sets: 4 },
        ],
      ),
    ).toEqual([
      { exercise_id: 'bench', target_sets: 3 },
      { exercise_id: 'curl', target_sets: 2 },
    ])
  })
})

describe('matchSlotRows', () => {
  const row = (week_number: number, order_index: number, exercise_id: string): SlotRow => ({
    id: `w${week_number}-${order_index}`,
    week_number,
    order_index,
    exercise_id,
  })
  const ids = (current: SlotRow, rows: SlotRow[]) =>
    matchSlotRows(current, rows).map((match) => match.id)

  it('finds the exercise in later weeks when its position is different', () => {
    const rows = [
      row(1, 0, 'bench'),
      row(1, 1, 'row'),
      row(2, 0, 'curl'),
      row(2, 1, 'bench'),
      row(2, 2, 'row'),
    ]
    expect(ids(rows[0]!, rows)).toEqual(['w1-0', 'w2-1'])
  })

  it('uses the position when a later week has a different exercise in the slot', () => {
    const rows = [row(1, 0, 'bench'), row(1, 1, 'row'), row(2, 0, 'dip'), row(2, 1, 'row')]
    expect(ids(rows[0]!, rows)).toEqual(['w1-0', 'w2-0'])
  })

  it('does not take the slot of a different exercise of the current workout', () => {
    const rows = [row(1, 0, 'curl'), row(1, 1, 'bench'), row(2, 0, 'bench')]
    expect(ids(rows[0]!, rows)).toEqual(['w1-0'])
  })

  it('keeps two slots with the same exercise apart', () => {
    const rows = [row(1, 0, 'squat'), row(1, 1, 'squat'), row(2, 0, 'squat'), row(2, 1, 'squat')]
    expect(ids(rows[1]!, rows)).toEqual(['w1-1', 'w2-1'])
  })
})
