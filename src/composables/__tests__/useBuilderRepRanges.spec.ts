import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { repRangeOfRow, useBuilderRepRanges } from '../useBuilderRepRanges'
import { useExercisesStore } from '@/stores/exercises'

vi.mock('@/utils/supabase', () => ({ supabase: {} }))

beforeEach(() => {
  setActivePinia(createPinia())
  useExercisesStore().exercises = [
    { id: 'e1', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
  ]
})

describe('repRangeOfRow', () => {
  it('reads a valid range', () => {
    expect(repRangeOfRow({ min_reps: 8, max_reps: 12 })).toEqual({ min: 8, max: 12 })
  })

  it('gives null for a row with no range or a range that is not valid', () => {
    expect(repRangeOfRow({ min_reps: null, max_reps: null })).toBeNull()
    expect(repRangeOfRow({})).toBeNull()
    expect(repRangeOfRow({ min_reps: 12, max_reps: 8 })).toBeNull()
  })
})

describe('useBuilderRepRanges', () => {
  it('sets and removes the range of the exercise that the sheet is open for', () => {
    const ranges = useBuilderRepRanges()

    ranges.openFor('e1')
    expect(ranges.sheetOpen.value).toBe(true)
    expect(ranges.targetName.value).toBe('Bench Press')
    expect(ranges.targetRange.value).toBeNull()

    ranges.saveTarget({ min: 8, max: 12 })
    expect(ranges.rangeOf('e1')).toEqual({ min: 8, max: 12 })
    expect(ranges.targetRange.value).toEqual({ min: 8, max: 12 })

    ranges.clearTarget()
    expect(ranges.rangeOf('e1')).toBeNull()
  })

  it('does not open for a row with no exercise', () => {
    const ranges = useBuilderRepRanges()

    ranges.openFor(null)

    expect(ranges.sheetOpen.value).toBe(false)
    expect(ranges.rangeOf(null)).toBeNull()
  })

  it('loads rows: the first row of an exercise decides, rows with no range are ignored', () => {
    const ranges = useBuilderRepRanges()

    ranges.loadRows([
      { exercise_id: 'e1', min_reps: 6, max_reps: 10 },
      { exercise_id: 'e1', min_reps: 1, max_reps: 2 },
      { exercise_id: 'e2', min_reps: null, max_reps: null },
    ])

    expect(ranges.ranges.value).toEqual({ e1: { min: 6, max: 10 } })
  })

  it('gives one row for each given exercise that has a range', () => {
    const ranges = useBuilderRepRanges()
    ranges.loadRows([
      { exercise_id: 'e1', min_reps: 6, max_reps: 10 },
      { exercise_id: 'e9', min_reps: 3, max_reps: 5 },
    ])

    expect(ranges.rowsFor(['e1', 'e1', 'e2', null])).toEqual([
      { exercise_id: 'e1', min_reps: 6, max_reps: 10 },
    ])
  })
})
