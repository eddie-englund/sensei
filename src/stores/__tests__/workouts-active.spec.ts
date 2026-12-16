import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createFakeClient, createFakeDb, type FakeDb } from './fakeSupabase'
import { useWorkoutsStore } from '../workouts'

const mocks = vi.hoisted(() => ({ from: (_table: string): unknown => null }))
vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => mocks.from(table) },
}))

let db: FakeDb

beforeEach(() => {
  setActivePinia(createPinia())
  db = createFakeDb()
  mocks.from = createFakeClient(db).from
  db.tables.mesocycles = [
    { id: 'old', is_active: false },
    { id: 'new', is_active: true },
  ]
})

describe('isMesocycleActive', () => {
  it('reads the active flag of the mesocycle', async () => {
    const workouts = useWorkoutsStore()
    expect(await workouts.isMesocycleActive('new')).toBe(true)
    expect(await workouts.isMesocycleActive('old')).toBe(false)
  })

  it('gives null when the answer is not known', async () => {
    const workouts = useWorkoutsStore()
    expect(await workouts.isMesocycleActive('missing')).toBeNull()

    db.failOn = { table: 'mesocycles', op: 'select' }
    expect(await workouts.isMesocycleActive('new')).toBeNull()
  })
})
