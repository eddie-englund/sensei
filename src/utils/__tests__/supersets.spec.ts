import { describe, it, expect } from 'vitest'
import {
  buildExerciseBlocks,
  joinSurroundingSuperset,
  normalizeSupersets,
  supersetGroupNumbers,
  toggleSupersetWithNext,
} from '../supersets'

function rows(...keys: (string | null)[]) {
  return keys.map((supersetKey) => ({ supersetKey }))
}

function keys(list: { supersetKey: string | null }[]) {
  return list.map((item) => item.supersetKey)
}

function keyMaker() {
  let count = 0
  return () => `new-${++count}`
}

describe('toggleSupersetWithNext', () => {
  it('links two rows that are done alone', () => {
    const list = rows(null, null, null)
    toggleSupersetWithNext(list, 0, keyMaker())
    expect(keys(list)).toEqual(['new-1', 'new-1', null])
  })

  it('adds the next row to a superset', () => {
    const list = rows('a', 'a', null)
    toggleSupersetWithNext(list, 1, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', 'a'])
  })

  it('merges two supersets', () => {
    const list = rows('a', 'a', 'b', 'b')
    toggleSupersetWithNext(list, 1, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', 'a', 'a'])
  })

  it('removes the link of a pair', () => {
    const list = rows('a', 'a', null)
    toggleSupersetWithNext(list, 0, keyMaker())
    expect(keys(list)).toEqual([null, null, null])
  })

  it('cuts a superset of four into two pairs', () => {
    const list = rows('a', 'a', 'a', 'a')
    toggleSupersetWithNext(list, 1, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', 'new-1', 'new-1'])
  })

  it('does nothing for the last row', () => {
    const list = rows(null, null)
    toggleSupersetWithNext(list, 1, keyMaker())
    expect(keys(list)).toEqual([null, null])
  })
})

describe('normalizeSupersets', () => {
  it('drops a superset with one row left', () => {
    const list = rows('a', null, null)
    normalizeSupersets(list, keyMaker())
    expect(keys(list)).toEqual([null, null, null])
  })

  it('adds a row that was moved between two rows of a superset', () => {
    const list = rows('a', null, 'a')
    joinSurroundingSuperset(list, 1)
    normalizeSupersets(list, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', 'a'])
  })

  it('releases a row that was moved out of a superset', () => {
    const list = rows('a', 'a', null, 'a')
    normalizeSupersets(list, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', null, null])
  })

  it('gives the second part of a split superset its own key', () => {
    const list = rows('a', 'a', null, null, 'a', 'a')
    normalizeSupersets(list, keyMaker())
    expect(keys(list)).toEqual(['a', 'a', null, null, 'new-1', 'new-1'])
  })
})

describe('supersetGroupNumbers', () => {
  it('numbers the supersets in list order', () => {
    expect(supersetGroupNumbers(rows(null, 'x', 'x', null, 'y', 'y'))).toEqual([
      null,
      1,
      1,
      null,
      2,
      2,
    ])
  })
})

describe('buildExerciseBlocks', () => {
  const exercise = (id: string, supersetGroup: number | null, sets: number[]) => ({
    id,
    supersetGroup,
    sets,
  })

  it('keeps an exercise done alone in one block with one round', () => {
    const blocks = buildExerciseBlocks([exercise('a', null, [1, 2])])
    expect(blocks).toHaveLength(1)
    expect(blocks[0]!.isSuperset).toBe(false)
    expect(blocks[0]!.rounds).toHaveLength(1)
    expect(blocks[0]!.rounds[0]!.rows.map((row) => row.set)).toEqual([1, 2])
  })

  it('alternates the sets of a superset round by round', () => {
    const blocks = buildExerciseBlocks([
      exercise('a', 1, [1, 2, 3]),
      exercise('b', 1, [1, 2]),
      exercise('c', null, [1]),
    ])
    expect(blocks.map((block) => block.isSuperset)).toEqual([true, false])
    expect(
      blocks[0]!.rounds.map((round) => round.rows.map((row) => `${row.exercise.id}${row.set}`)),
    ).toEqual([['a1', 'b1'], ['a2', 'b2'], ['a3']])
  })

  it('does not join exercises of one group that are not adjacent', () => {
    const blocks = buildExerciseBlocks([
      exercise('a', 1, [1]),
      exercise('b', null, [1]),
      exercise('c', 1, [1]),
    ])
    expect(blocks.map((block) => block.isSuperset)).toEqual([false, false, false])
  })

  it('does not join adjacent supersets', () => {
    const blocks = buildExerciseBlocks([
      exercise('a', 1, [1]),
      exercise('b', 1, [1]),
      exercise('c', 2, [1]),
      exercise('d', 2, [1]),
    ])
    expect(blocks.map((block) => block.exercises.map((item) => item.id))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })
})
