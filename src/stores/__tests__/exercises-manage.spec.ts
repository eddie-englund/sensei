import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createFakeClient, createFakeDb, type FakeDb } from './fakeSupabase'
import { IN_USE_MESSAGE, useExercisesStore } from '../exercises'

const fake = vi.hoisted(() => ({ db: null as unknown as FakeDb }))

vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => createFakeClient(fake.db).from(table) },
}))

const bench = {
  id: 'ex-bench',
  name: 'Bench Press',
  muscle_group: 'chest',
  equipment: 'free-weight',
  secondary_muscle_groups: ['triceps'],
  created_by: null,
}
const curl = {
  id: 'ex-curl',
  name: 'Zottman Curl',
  muscle_group: 'biceps',
  equipment: 'free-weight',
  secondary_muscle_groups: [],
  created_by: 'user-1',
}

beforeEach(async () => {
  fake.db = createFakeDb()
  fake.db.tables.exercises = [{ ...bench }, { ...curl }]
  setActivePinia(createPinia())
  await useExercisesStore().fetchExercises()
})

describe('exercises store fetchExercises', () => {
  it('loads once, and loads again only when forced', async () => {
    const store = useExercisesStore()
    fake.db.tables.exercises!.push({ ...curl, id: 'ex-new', name: 'Another' })

    await store.fetchExercises()
    expect(store.exercises).toHaveLength(2)

    await store.fetchExercises({ force: true })
    expect(store.exercises).toHaveLength(3)
  })
})

describe('exercises store updateExercise', () => {
  it('saves the changes and replaces the exercise in the list', async () => {
    const store = useExercisesStore()

    const result = await store.updateExercise('ex-curl', {
      name: 'Hammer Curl',
      muscleGroup: 'biceps',
      secondaryMuscleGroups: ['forearms'],
      equipment: 'cable',
    })

    expect(result.error).toBeNull()
    expect(fake.db.calls[fake.db.calls.length - 1]).toEqual({
      table: 'exercises',
      op: 'update',
      payload: {
        name: 'Hammer Curl',
        muscle_group: 'biceps',
        secondary_muscle_groups: ['forearms'],
        equipment: 'cable',
      },
    })
    expect(store.exercises.find((e) => e.id === 'ex-curl')).toMatchObject({
      name: 'Hammer Curl',
      equipment: 'cable',
      secondary_muscle_groups: ['forearms'],
    })
  })

  it('keeps the list sorted by name after a rename', async () => {
    const store = useExercisesStore()

    await store.updateExercise('ex-curl', {
      name: 'Arm Curl',
      muscleGroup: 'biceps',
      equipment: 'free-weight',
    })

    expect(store.exercises.map((e) => e.name)).toEqual(['Arm Curl', 'Bench Press'])
  })

  it('reports a clear error when RLS hides the row', async () => {
    const store = useExercisesStore()
    fake.db.failOn = { table: 'exercises', op: 'update', code: 'PGRST116' }

    const result = await store.updateExercise('ex-bench', {
      name: 'Bench',
      muscleGroup: 'chest',
      equipment: 'free-weight',
    })

    expect(result.error?.message).toBe('You cannot change this exercise.')
    expect(store.exercises.find((e) => e.id === 'ex-bench')!.name).toBe('Bench Press')
  })
})

describe('exercises store deleteExercise', () => {
  it('deletes the row and removes it from the list', async () => {
    const store = useExercisesStore()

    const { error } = await store.deleteExercise('ex-curl')

    expect(error).toBeNull()
    expect(fake.db.tables.exercises!.map((e) => e.id)).toEqual(['ex-bench'])
    expect(store.exercises.map((e) => e.id)).toEqual(['ex-bench'])
  })

  it('reports "in use" when a mesocycle or template still uses the exercise', async () => {
    const store = useExercisesStore()
    fake.db.failOn = { table: 'exercises', op: 'delete', code: '23503' }

    const { error } = await store.deleteExercise('ex-bench')

    expect(error?.message).toBe(IN_USE_MESSAGE)
    expect(store.exercises).toHaveLength(2)
  })

  it('reports an error when RLS lets no row be deleted', async () => {
    const store = useExercisesStore()

    const { error } = await store.deleteExercise('ex-missing')

    expect(error?.message).toBe('You cannot delete this exercise.')
    expect(store.exercises).toHaveLength(2)
  })
})
