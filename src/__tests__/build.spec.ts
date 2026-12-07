import { describe, it, expect, vi, afterEach } from 'vitest'

import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import BuildView from '../pages/mesocycles/build.vue'
import { useWorkoutsStore } from '../stores/workouts'
import { useExercisesStore } from '../stores/exercises'
import { useAuthStore } from '../stores/auth'

const { readResponses, lastInsert, resetMock } = vi.hoisted(() => {
  const readResponses: Record<string, Record<string, unknown>[]> = {}
  const lastInsert: Record<string, Record<string, unknown>[]> = {}
  return {
    readResponses,
    lastInsert,
    resetMock: () => {
      for (const key of Object.keys(readResponses)) delete readResponses[key]
      for (const key of Object.keys(lastInsert)) delete lastInsert[key]
    },
  }
})

vi.mock('@/utils/supabase', () => {
  function createChain(table: string) {
    let insertedRows: Record<string, unknown>[] = []
    let didInsert = false
    let hasSingle = false
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      in: () => chain,
      update: () => chain,
      delete: () => chain,
      maybeSingle: () => {
        hasSingle = true
        return chain
      },
      single: () => {
        hasSingle = true
        return chain
      },
      insert: (rows: Record<string, unknown> | Record<string, unknown>[]) => {
        insertedRows = Array.isArray(rows) ? rows : [rows]
        didInsert = true
        lastInsert[table] = insertedRows
        return chain
      },
      then: (resolve: (value: { data: unknown; error: null }) => void) => {
        if (didInsert) {
          if (hasSingle) {
            resolve({ data: { id: `${table}-id`, ...insertedRows[0] }, error: null })
            return
          }
          resolve({
            data: insertedRows.map((row, i) => ({ id: `${table}-${i}`, ...row })),
            error: null,
          })
          return
        }

        const rows = readResponses[table] ?? []
        if (hasSingle) {
          resolve({ data: rows[0] ?? null, error: null })
          return
        }
        resolve({ data: rows, error: null })
      },
    }
    return chain
  }

  return {
    supabase: { from: (table: string) => createChain(table) },
  }
})

function setReadResponse(table: string, rows: Record<string, unknown>[]) {
  readResponses[table] = rows
}

const body = new DOMWrapper(document.body)

afterEach(() => {
  document.body.innerHTML = ''
  resetMock()
})

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: '/', component: { template: '<div />' } },
      { path: '/mesocycles/build', name: '/mesocycles/build', component: BuildView },
    ],
  })
}

type Scenario = 'none' | 'incomplete' | 'complete'

async function mountBuild(scenario: Scenario, query?: Record<string, string>) {
  const pinia = createPinia()
  const router = createTestRouter()
  await router.push({ name: '/mesocycles/build', query })
  await router.isReady()

  const auth = useAuthStore(pinia)
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'user-1' } }

  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'e1', name: 'Bench Press', muscle_group: 'Chest', equipment: 'Barbell' },
    { id: 'e2', name: 'Lat Pulldown', muscle_group: 'Back', equipment: 'Cable' },
  ]
  exercises.loaded = true

  const workouts = useWorkoutsStore(pinia)
  vi.spyOn(workouts, 'fetchActiveMesocycle').mockResolvedValue(undefined)
  vi.spyOn(workouts, 'fetchActiveMesocycleStructure').mockResolvedValue(undefined)

  if (scenario === 'incomplete') {
    workouts.activeMesocycle = { id: 'active-1', name: 'Current block', clonedFromId: null }
    workouts.structure = [
      {
        id: 'week-1',
        week_number: 1,
        is_deload: false,
        mesocycle_workouts: [
          {
            id: 'workout-1',
            day_number: 1,
            name: 'Day 1',
            mesocycle_workout_exercises: [
              { id: 'ex-1', order_index: 0, target_sets: 3, workout_sets: [] },
            ],
          },
        ],
      },
    ]
  } else if (scenario === 'complete') {
    workouts.activeMesocycle = { id: 'active-1', name: 'Current block', clonedFromId: null }
    workouts.structure = [
      {
        id: 'week-1',
        week_number: 1,
        is_deload: false,
        mesocycle_workouts: [
          {
            id: 'workout-1',
            day_number: 1,
            name: 'Day 1',
            mesocycle_workout_exercises: [
              {
                id: 'ex-1',
                order_index: 0,
                target_sets: 1,
                workout_sets: [
                  {
                    set_number: 1,
                    weight: 100,
                    reps: 5,
                    completed_at: '2026-01-01T00:00:00Z',
                    skipped_at: null,
                  },
                ],
              },
            ],
          },
        ],
      },
    ]
  }

  const wrapper = mount(BuildView, { global: { plugins: [pinia, router] } })
  await flushPromises()

  return { wrapper, router }
}

async function fillValidForm(wrapper: ReturnType<typeof mount>) {
  await wrapper.find('#mesocycle-name').setValue('Test mesocycle')
  const pickerButton = wrapper.findAll('button').find((b) => b.text() === 'Select exercise')!
  await pickerButton.trigger('click')
  const body = new DOMWrapper(document.body)
  const exerciseOption = body.findAll('button').find((b) => b.text() === 'Bench Press')!
  await exerciseOption.trigger('click')
}

describe('mesocycles/build.vue replace safeguard', () => {
  it('saves directly with no confirmation when there is no active mesocycle', async () => {
    const { wrapper, router } = await mountBuild('none')
    const pushSpy = vi.spyOn(router, 'push')

    await fillValidForm(wrapper)
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    expect(body.find('[role="alertdialog"]').exists()).toBe(false)
    expect(pushSpy).toHaveBeenCalledWith({ name: '/' })
  })

  it('saves directly with no confirmation when the active mesocycle is already complete', async () => {
    const { wrapper, router } = await mountBuild('complete')
    const pushSpy = vi.spyOn(router, 'push')

    await fillValidForm(wrapper)
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    expect(body.find('[role="alertdialog"]').exists()).toBe(false)
    expect(pushSpy).toHaveBeenCalledWith({ name: '/' })
  })

  it('shows a confirm dialog and blocks save until confirmed when the active mesocycle is incomplete', async () => {
    const { wrapper, router } = await mountBuild('incomplete')
    const pushSpy = vi.spyOn(router, 'push')

    await fillValidForm(wrapper)
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    expect(body.find('[role="alertdialog"]').exists()).toBe(true)
    expect(pushSpy).not.toHaveBeenCalled()

    const continueButton = body.findAll('button').find((b) => b.text() === 'Continue')!
    await continueButton.trigger('click')
    await flushPromises()

    expect(pushSpy).toHaveBeenCalledWith({ name: '/' })
  })
})

describe('mesocycles/build.vue target_sets carry-through', () => {
  it('defaults a brand-new exercise row to 2 target sets and persists it', async () => {
    const { wrapper } = await mountBuild('none')

    await fillValidForm(wrapper)
    const targetSetsInput = wrapper.find('input[aria-label="Target sets"]')
    expect((targetSetsInput.element as HTMLInputElement).value).toBe('2')

    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    const exerciseRows = lastInsert['mesocycle_workout_exercises']!
    expect(exerciseRows[0]!.target_sets).toBe(2)
  })

  it('loads target_sets from a template into the draft and persists the edited value', async () => {
    setReadResponse('mesocycle_templates', [{ id: 'template-1', name: 'My template' }])
    setReadResponse('mesocycle_template_weeks', [
      { id: 'week-1', week_number: 1, mesocycle_template_id: 'template-1' },
    ])
    setReadResponse('mesocycle_template_workouts', [
      { id: 'workout-1', mesocycle_template_week_id: 'week-1', day_number: 1, name: 'Day 1' },
    ])
    setReadResponse('mesocycle_template_workout_exercises', [
      {
        id: 'ex-1',
        mesocycle_template_workout_id: 'workout-1',
        exercise_id: 'e1',
        order_index: 0,
        target_sets: 3,
      },
    ])

    const { wrapper } = await mountBuild('none', { template: 'template-1' })

    const targetSetsInput = wrapper.find('input[aria-label="Target sets"]')
    expect((targetSetsInput.element as HTMLInputElement).value).toBe('3')

    await targetSetsInput.setValue('5')
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    const exerciseRows = lastInsert['mesocycle_workout_exercises']!
    expect(exerciseRows[0]!.target_sets).toBe(5)
  })
})

describe('mesocycles/build.vue exercise reorder', () => {
  async function pickExercise(wrapper: ReturnType<typeof mount>, name: string) {
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Select exercise')!
      .trigger('click')
    // Each picker has its own sheet. Use the option of the sheet that is open.
    const options = body.findAll('button').filter((b) => b.text() === name && b.isVisible())
    await options[options.length - 1]!.trigger('click')
  }

  function rowNames(wrapper: ReturnType<typeof mount>) {
    return wrapper.findAll('[data-reorder-key]').map((row) => row.findAll('button')[1]!.text())
  }

  it('moves an exercise with the arrow keys and saves the new order', async () => {
    const { wrapper } = await mountBuild('none')

    await wrapper.find('#mesocycle-name').setValue('Test mesocycle')
    await pickExercise(wrapper, 'Bench Press')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Add exercise')!
      .trigger('click')
    await pickExercise(wrapper, 'Lat Pulldown')
    expect(rowNames(wrapper)).toEqual(['Bench Press', 'Lat Pulldown'])

    const handles = wrapper.findAll('button[aria-label^="Reorder exercise"]')
    expect(handles).toHaveLength(2)

    await handles[1]!.trigger('keydown', { key: 'ArrowUp' })
    await flushPromises()
    expect(rowNames(wrapper)).toEqual(['Lat Pulldown', 'Bench Press'])

    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    const exerciseRows = lastInsert['mesocycle_workout_exercises']!
    expect(exerciseRows.slice(0, 2)).toMatchObject([
      { exercise_id: 'e2', order_index: 0 },
      { exercise_id: 'e1', order_index: 1 },
    ])
  })
})
