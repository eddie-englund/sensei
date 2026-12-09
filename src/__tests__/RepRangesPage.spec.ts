import { describe, it, expect, vi, afterEach } from 'vitest'
import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import RepRangesPage from '../pages/mesocycles/rep-ranges.vue'
import { useExercisesStore } from '../stores/exercises'
import { useAuthStore } from '../stores/auth'

type Row = Record<string, unknown>

const { tables, writes, state, resetMock } = vi.hoisted(() => {
  const tables: Record<string, Record<string, unknown>[]> = {}
  const writes: { table: string; action: string; values?: unknown; filters: unknown[] }[] = []
  const state = { updatedRows: [{ id: 'row-1' }] as Record<string, unknown>[] }
  return {
    tables,
    writes,
    state,
    resetMock: () => {
      for (const key of Object.keys(tables)) delete tables[key]
      writes.length = 0
      state.updatedRows = [{ id: 'row-1' }]
    },
  }
})

vi.mock('@/utils/supabase', () => {
  function createChain(table: string) {
    let action = 'select'
    let values: unknown
    let single = false
    const filters: unknown[] = []
    const chain: Record<string, unknown> = {
      select: () => chain,
      order: () => chain,
      eq: (column: string, value: unknown) => {
        filters.push([column, value])
        return chain
      },
      in: (column: string, value: unknown) => {
        filters.push([column, value])
        return chain
      },
      single: () => {
        single = true
        return chain
      },
      maybeSingle: () => {
        single = true
        return chain
      },
      update: (next: unknown) => {
        action = 'update'
        values = next
        return chain
      },
      upsert: (next: unknown) => {
        action = 'upsert'
        values = next
        return chain
      },
      delete: () => {
        action = 'delete'
        return chain
      },
      then: (resolve: (value: { data: unknown; error: null }) => void) => {
        if (action !== 'select') {
          writes.push({ table, action, values, filters })
          resolve({ data: action === 'update' ? state.updatedRows : null, error: null })
          return
        }
        const rows = tables[table] ?? []
        resolve({ data: single ? (rows[0] ?? null) : rows, error: null })
      },
    }
    return chain
  }
  return { supabase: { from: (table: string) => createChain(table) } }
})

const body = new DOMWrapper(document.body)

afterEach(() => {
  document.body.innerHTML = ''
  resetMock()
})

function setTable(table: string, rows: Row[]) {
  tables[table] = rows
}

async function mountPage(query: Record<string, string>) {
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/mesocycles/plan', name: '/mesocycles/plan', component: { template: '<div />' } },
      { path: '/mesocycles/rep-ranges', name: '/mesocycles/rep-ranges', component: RepRangesPage },
    ],
  })
  await router.push({ name: '/mesocycles/rep-ranges', query })
  await router.isReady()

  const auth = useAuthStore(pinia)
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'user-1' } }

  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'e1', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'e2', name: 'Lat Pulldown', muscle_group: 'back', equipment: 'Cable' },
    { id: 'e3', name: 'Cable Fly', muscle_group: 'chest', equipment: 'Cable' },
  ]
  exercises.loaded = true

  const wrapper = mount(RepRangesPage, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router }
}

function chipTexts(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('button[aria-label^="Rep range of"]').map((chip) => chip.text())
}

async function setRange(min: string, max: string) {
  await body.find('#rep-range-min').setValue(min)
  await body.find('#rep-range-max').setValue(max)
  await body
    .findAll('button')
    .find((b) => b.text() === 'Save')!
    .trigger('click')
  await flushPromises()
}

function seedMesocycle() {
  setTable('mesocycles', [{ id: 'meso-1', name: 'Spring block' }])
  setTable('mesocycle_weeks', [
    { id: 'week-1', week_number: 1 },
    { id: 'week-2', week_number: 2 },
  ])
  setTable('mesocycle_workouts', [
    { id: 'w1', mesocycle_week_id: 'week-1', day_number: 1, name: 'Push' },
    { id: 'w2', mesocycle_week_id: 'week-2', day_number: 1, name: 'Push' },
  ])
  setTable('mesocycle_workout_exercises', [
    { id: 'r1', mesocycle_workout_id: 'w1', exercise_id: 'e1', order_index: 0 },
    { id: 'r2', mesocycle_workout_id: 'w1', exercise_id: 'e2', order_index: 1 },
    // Week 2: the user swapped Lat Pulldown for Cable Fly.
    { id: 'r3', mesocycle_workout_id: 'w2', exercise_id: 'e1', order_index: 0 },
    { id: 'r4', mesocycle_workout_id: 'w2', exercise_id: 'e3', order_index: 1 },
  ])
  setTable('exercise_rep_guidelines', [{ exercise_id: 'e1', min_reps: 6, max_reps: 10 }])
}

function seedTemplate() {
  setTable('mesocycle_templates', [{ id: 'template-1', name: 'Coach block' }])
  setTable('mesocycle_template_weeks', [
    { id: 'week-1', week_number: 1 },
    { id: 'week-2', week_number: 2 },
  ])
  setTable('mesocycle_template_workouts', [
    { id: 'w1', mesocycle_template_week_id: 'week-1', day_number: 1, name: 'Push' },
    { id: 'w2', mesocycle_template_week_id: 'week-2', day_number: 1, name: 'Push' },
  ])
  setTable(
    'mesocycle_template_workout_exercises',
    ['w1', 'w2'].flatMap((workoutId) => [
      {
        id: `${workoutId}-a`,
        mesocycle_template_workout_id: workoutId,
        exercise_id: 'e1',
        order_index: 0,
        min_reps: 6,
        max_reps: 10,
      },
      {
        id: `${workoutId}-b`,
        mesocycle_template_workout_id: workoutId,
        exercise_id: 'e2',
        order_index: 1,
        min_reps: null,
        max_reps: null,
      },
    ]),
  )
}

describe('mesocycles/rep-ranges.vue for a mesocycle', () => {
  it('shows each exercise of all weeks once, with its range or the global range', async () => {
    seedMesocycle()
    const { wrapper } = await mountPage({ mesocycle: 'meso-1' })

    const names = wrapper.findAll('[data-exercise-row] p').map((p) => p.text())
    expect(names).toEqual(['Bench Press', 'Lat Pulldown', 'Cable Fly'])
    expect(chipTexts(wrapper)).toEqual(['6–10 reps', '5–20 reps', '5–20 reps'])
    expect(wrapper.find('[data-range-count]').text()).toBe('1/3')
    expect(wrapper.text()).toContain('Spring block')
  })

  it('saves a new range for an exercise', async () => {
    seedMesocycle()
    const { wrapper } = await mountPage({ mesocycle: 'meso-1' })

    await wrapper.find('button[aria-label^="Rep range of Lat Pulldown"]').trigger('click')
    await setRange('10', '15')

    expect(writes).toEqual([
      {
        table: 'exercise_rep_guidelines',
        action: 'upsert',
        values: { mesocycle_id: 'meso-1', exercise_id: 'e2', min_reps: 10, max_reps: 15 },
        filters: [],
      },
    ])
    expect(chipTexts(wrapper)[1]).toBe('10–15 reps')
    expect(wrapper.find('[data-range-count]').text()).toBe('2/3')
  })

  it('removes a range: the global range applies again', async () => {
    seedMesocycle()
    const { wrapper } = await mountPage({ mesocycle: 'meso-1' })

    await wrapper.find('button[aria-label^="Rep range of Bench Press"]').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Use the global range (5–20)')!
      .trigger('click')
    await flushPromises()

    expect(writes[0]).toMatchObject({ table: 'exercise_rep_guidelines', action: 'delete' })
    expect(chipTexts(wrapper)[0]).toBe('5–20 reps')
  })
})

describe('mesocycles/rep-ranges.vue for a template', () => {
  it('shows the ranges of the template with no global range', async () => {
    seedTemplate()
    const { wrapper } = await mountPage({ template: 'template-1' })

    expect(chipTexts(wrapper)).toEqual(['6–10 reps', 'Rep range'])
    expect(wrapper.find('[data-range-count]').text()).toBe('1/2')
  })

  it('writes the range on the rows of the exercise in all weeks', async () => {
    seedTemplate()
    const { wrapper } = await mountPage({ template: 'template-1' })

    await wrapper.find('button[aria-label^="Rep range of Lat Pulldown"]').trigger('click')
    await setRange('12', '15')

    expect(writes).toEqual([
      {
        table: 'mesocycle_template_workout_exercises',
        action: 'update',
        values: { min_reps: 12, max_reps: 15 },
        filters: [
          ['exercise_id', 'e2'],
          ['mesocycle_template_workout_id', ['w1', 'w2']],
        ],
      },
    ])
    expect(chipTexts(wrapper)[1]).toBe('12–15 reps')
  })

  it('removes the range of an exercise', async () => {
    seedTemplate()
    const { wrapper } = await mountPage({ template: 'template-1' })

    await wrapper.find('button[aria-label^="Rep range of Bench Press"]').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Remove the range')!
      .trigger('click')
    await flushPromises()

    expect(writes[0]!.values).toEqual({ min_reps: null, max_reps: null })
    expect(chipTexts(wrapper)[0]).toBe('Rep range')
  })

  it('shows an error when the template is of a different coach', async () => {
    seedTemplate()
    state.updatedRows = []
    const { wrapper } = await mountPage({ template: 'template-1' })

    await wrapper.find('button[aria-label^="Rep range of Lat Pulldown"]').trigger('click')
    await setRange('12', '15')

    expect(wrapper.find('[role="alert"]').text()).toBe('You can change only your own templates.')
    expect(chipTexts(wrapper)[1]).toBe('Rep range')
  })
})

describe('mesocycles/rep-ranges.vue with no plan', () => {
  it('shows a message and a way back', async () => {
    const { wrapper } = await mountPage({})

    expect(wrapper.text()).toContain('This plan has no exercises.')
  })
})
