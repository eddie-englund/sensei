import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createFakeClient, createFakeDb, type FakeDb } from './fakeSupabase'
import { useAuthStore } from '../auth'
import { useRepGuidelinesStore } from '../repGuidelines'

const fake = vi.hoisted(() => ({ db: null as unknown as FakeDb }))

vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => createFakeClient(fake.db).from(table) },
}))

function signIn(userId = 'user-1') {
  useAuthStore().session = { user: { id: userId } } as never
}

beforeEach(() => {
  setActivePinia(createPinia())
  fake.db = createFakeDb()
  signIn()
})

describe('global range', () => {
  it('starts at 5 to 20 and keeps it when the user has no settings row', async () => {
    const store = useRepGuidelinesStore()
    expect(store.globalRange).toEqual({ min: 5, max: 20 })

    await store.fetchGlobal()

    expect(store.globalRange).toEqual({ min: 5, max: 20 })
    expect(store.globalLoaded).toBe(true)
  })

  it('loads the range of the signed-in user only', async () => {
    fake.db.tables.user_settings = [
      { user_id: 'user-2', min_reps: 1, max_reps: 3 },
      { user_id: 'user-1', min_reps: 6, max_reps: 15 },
    ]
    const store = useRepGuidelinesStore()

    await store.fetchGlobal()

    expect(store.globalRange).toEqual({ min: 6, max: 15 })
  })

  it('does not fetch again for the same user, but fetches for a new user', async () => {
    fake.db.tables.user_settings = [{ user_id: 'user-2', min_reps: 3, max_reps: 8 }]
    const store = useRepGuidelinesStore()

    await store.fetchGlobal()
    await store.fetchGlobal()
    expect(fake.db.calls).toHaveLength(1)

    signIn('user-2')
    await store.fetchGlobal()
    expect(fake.db.calls).toHaveLength(2)
    expect(store.globalRange).toEqual({ min: 3, max: 8 })
  })

  it('keeps the current range when the fetch fails', async () => {
    fake.db.failOn = { table: 'user_settings', op: 'select' }
    const store = useRepGuidelinesStore()

    await store.fetchGlobal()

    expect(store.globalRange).toEqual({ min: 5, max: 20 })
    expect(store.globalLoaded).toBe(false)
  })

  it('saves one row for each user', async () => {
    const store = useRepGuidelinesStore()

    expect((await store.saveGlobal({ min: 6, max: 12 })).error).toBeNull()
    expect((await store.saveGlobal({ min: 8, max: 15 })).error).toBeNull()

    expect(fake.db.tables.user_settings).toHaveLength(1)
    expect(fake.db.tables.user_settings![0]).toMatchObject({
      user_id: 'user-1',
      min_reps: 8,
      max_reps: 15,
    })
    expect(store.globalRange).toEqual({ min: 8, max: 15 })
  })

  it('rejects a range that is not valid and does not call the database', async () => {
    const store = useRepGuidelinesStore()

    const { error } = await store.saveGlobal({ min: 12, max: 8 })

    expect(error).toBeInstanceOf(Error)
    expect(fake.db.calls).toHaveLength(0)
    expect(store.globalRange).toEqual({ min: 5, max: 20 })
  })

  it('keeps the old range when the save fails', async () => {
    fake.db.failOn = { table: 'user_settings', op: 'upsert' }
    const store = useRepGuidelinesStore()

    const { error } = await store.saveGlobal({ min: 6, max: 12 })

    expect(error).not.toBeNull()
    expect(store.globalRange).toEqual({ min: 5, max: 20 })
  })
})

describe('exercise ranges', () => {
  beforeEach(() => {
    fake.db.tables.exercise_rep_guidelines = [
      { mesocycle_id: 'meso-1', exercise_id: 'ex-bench', min_reps: 8, max_reps: 12 },
      { mesocycle_id: 'meso-1', exercise_id: 'ex-other', min_reps: 1, max_reps: 2 },
      { mesocycle_id: 'meso-2', exercise_id: 'ex-squat', min_reps: 3, max_reps: 6 },
    ]
  })

  it('loads the ranges of the given exercises in the given mesocycle', async () => {
    const store = useRepGuidelinesStore()

    await store.fetchExerciseRanges('meso-1', ['ex-bench', 'ex-squat'])

    expect(store.exerciseRanges).toEqual({ 'ex-bench': { min: 8, max: 12 } })
  })

  it('drops the ranges of the previous mesocycle', async () => {
    const store = useRepGuidelinesStore()

    await store.fetchExerciseRanges('meso-1', ['ex-bench'])
    await store.fetchExerciseRanges('meso-2', ['ex-bench', 'ex-squat'])

    expect(store.exerciseRanges).toEqual({ 'ex-squat': { min: 3, max: 6 } })
  })

  it('saves a range for one exercise in one mesocycle', async () => {
    const store = useRepGuidelinesStore()
    await store.fetchExerciseRanges('meso-1', ['ex-bench'])

    const { error } = await store.saveExerciseRange({
      mesocycleId: 'meso-1',
      exerciseId: 'ex-bench',
      range: { min: 10, max: 15 },
    })

    expect(error).toBeNull()
    expect(store.exerciseRanges['ex-bench']).toEqual({ min: 10, max: 15 })
    expect(fake.db.tables.exercise_rep_guidelines).toHaveLength(3)
    expect(fake.db.tables.exercise_rep_guidelines![0]).toMatchObject({
      min_reps: 10,
      max_reps: 15,
    })
  })

  it('rejects a range that is not valid', async () => {
    const store = useRepGuidelinesStore()

    const { error } = await store.saveExerciseRange({
      mesocycleId: 'meso-1',
      exerciseId: 'ex-bench',
      range: { min: 0, max: 5 },
    })

    expect(error).toBeInstanceOf(Error)
    expect(fake.db.calls).toHaveLength(0)
  })

  it('removes the range of one exercise only', async () => {
    const store = useRepGuidelinesStore()
    await store.fetchExerciseRanges('meso-1', ['ex-bench', 'ex-other'])

    const { error } = await store.clearExerciseRange({
      mesocycleId: 'meso-1',
      exerciseId: 'ex-bench',
    })

    expect(error).toBeNull()
    expect(store.exerciseRanges).toEqual({ 'ex-other': { min: 1, max: 2 } })
    expect(fake.db.tables.exercise_rep_guidelines).toHaveLength(2)
  })

  it('keeps the range when the delete fails', async () => {
    const store = useRepGuidelinesStore()
    await store.fetchExerciseRanges('meso-1', ['ex-bench'])
    fake.db.failOn = { table: 'exercise_rep_guidelines', op: 'delete' }

    const { error } = await store.clearExerciseRange({
      mesocycleId: 'meso-1',
      exerciseId: 'ex-bench',
    })

    expect(error).not.toBeNull()
    expect(store.exerciseRanges['ex-bench']).toEqual({ min: 8, max: 12 })
  })
})
