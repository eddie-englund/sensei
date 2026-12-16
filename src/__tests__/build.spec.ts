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
    { id: 'e1', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'e2', name: 'Lat Pulldown', muscle_group: 'back', equipment: 'Cable' },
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
    // The link to the template lets its coach send changes to this mesocycle.
    expect(lastInsert['mesocycles']![0]!.template_id).toBe('template-1')
  })

  it('links a clone to the template of its source', async () => {
    setReadResponse('mesocycles', [
      { id: 'source-1', name: 'Old block', template_id: 'template-1' },
    ])
    setReadResponse('mesocycle_weeks', [{ id: 'week-1', week_number: 1 }])
    setReadResponse('mesocycle_workouts', [
      { id: 'workout-1', mesocycle_week_id: 'week-1', day_number: 1, name: 'Day 1' },
    ])
    setReadResponse('mesocycle_workout_exercises', [
      {
        id: 'row-1',
        mesocycle_workout_id: 'workout-1',
        exercise_id: 'e1',
        order_index: 0,
        target_sets: 2,
      },
    ])

    const { wrapper } = await mountBuild('none', { clone: 'source-1' })
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()

    expect(lastInsert['mesocycles']![0]).toMatchObject({
      cloned_from_id: 'source-1',
      template_id: 'template-1',
    })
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
    return wrapper.findAll('[data-reorder-key]').map((row) => row.findAll('button')[4]!.text())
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

describe('mesocycles/build.vue set types and supersets', () => {
  async function pickExercise(wrapper: ReturnType<typeof mount>, name: string) {
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Select exercise')!
      .trigger('click')
    const options = body.findAll('button').filter((b) => b.text() === name && b.isVisible())
    await options[options.length - 1]!.trigger('click')
  }

  async function clickButton(wrapper: ReturnType<typeof mount>, text: string) {
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes(text))!
      .trigger('click')
    await flushPromises()
  }

  const setChip = (wrapper: ReturnType<typeof mount>, setNumber: number) =>
    wrapper.find(`button[aria-label^="Set ${setNumber} type"]`)

  const supersetToggles = (wrapper: ReturnType<typeof mount>) =>
    wrapper.findAll('button[aria-label="Superset with the next exercise"]')

  it('shows one chip for each target set and saves the set types as markers', async () => {
    const { wrapper } = await mountBuild('none')
    await fillValidForm(wrapper)
    await wrapper.find('input[aria-label="Target sets"]').setValue('3')

    expect(wrapper.findAll('button[aria-label*=" type: "]')).toHaveLength(3)
    expect(setChip(wrapper, 2).attributes('aria-label')).toContain('Normal')

    // One press: myo-rep. Two presses: myo-rep match. Three presses: normal again.
    await setChip(wrapper, 2).trigger('click')
    expect(setChip(wrapper, 2).attributes('aria-label')).toContain('Myo-rep.')
    await setChip(wrapper, 3).trigger('click')
    await setChip(wrapper, 3).trigger('click')
    expect(setChip(wrapper, 3).attributes('aria-label')).toContain('Myo-rep match')
    for (let press = 0; press < 3; press++) await setChip(wrapper, 1).trigger('click')
    expect(setChip(wrapper, 1).attributes('aria-label')).toContain('Normal')

    await clickButton(wrapper, 'Save mesocycle')

    expect(lastInsert['exercise_set_markers']).toEqual([
      {
        mesocycle_id: 'mesocycles-id',
        exercise_id: 'e1',
        set_number: 2,
        marker_type: 'myo_rep',
      },
      {
        mesocycle_id: 'mesocycles-id',
        exercise_id: 'e1',
        set_number: 3,
        marker_type: 'myo_rep_match',
      },
    ])
  })

  it('does not save the type of a set that was removed', async () => {
    const { wrapper } = await mountBuild('none')
    await fillValidForm(wrapper)
    await setChip(wrapper, 2).trigger('click')
    await wrapper.find('input[aria-label="Target sets"]').setValue('1')

    await clickButton(wrapper, 'Save mesocycle')

    expect(lastInsert['exercise_set_markers']).toBeUndefined()
  })

  it('links two exercises as a superset and saves the group on each row', async () => {
    const { wrapper } = await mountBuild('none')
    await wrapper.find('#mesocycle-name').setValue('Test mesocycle')
    await pickExercise(wrapper, 'Bench Press')
    await clickButton(wrapper, 'Add exercise')
    await pickExercise(wrapper, 'Lat Pulldown')
    await clickButton(wrapper, 'Add exercise')
    await pickExercise(wrapper, 'Bench Press')

    // The last row has no next exercise: it has no toggle.
    expect(supersetToggles(wrapper)).toHaveLength(2)
    expect(supersetToggles(wrapper)[0]!.attributes('aria-pressed')).toBe('false')

    await supersetToggles(wrapper)[0]!.trigger('click')
    expect(supersetToggles(wrapper)[0]!.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-superset]')).toHaveLength(2)

    await clickButton(wrapper, 'Save mesocycle')

    const exerciseRows = lastInsert['mesocycle_workout_exercises']!
    expect(exerciseRows.slice(0, 3).map((row) => row.superset_group)).toEqual([1, 1, null])
  })

  it('removes the superset when the link is pressed again', async () => {
    const { wrapper } = await mountBuild('none')
    await wrapper.find('#mesocycle-name').setValue('Test mesocycle')
    await pickExercise(wrapper, 'Bench Press')
    await clickButton(wrapper, 'Add exercise')
    await pickExercise(wrapper, 'Lat Pulldown')

    await supersetToggles(wrapper)[0]!.trigger('click')
    await supersetToggles(wrapper)[0]!.trigger('click')
    expect(wrapper.findAll('[data-superset]')).toHaveLength(0)

    await clickButton(wrapper, 'Save mesocycle')

    const exerciseRows = lastInsert['mesocycle_workout_exercises']!
    expect(exerciseRows.slice(0, 2).map((row) => row.superset_group)).toEqual([null, null])
  })

  it('loads the supersets and the set types of a cloned mesocycle', async () => {
    setReadResponse('mesocycles', [{ id: 'source-1', name: 'Old block' }])
    setReadResponse('mesocycle_weeks', [{ id: 'week-1', week_number: 1 }])
    setReadResponse('mesocycle_workouts', [
      { id: 'workout-1', mesocycle_week_id: 'week-1', day_number: 1, name: 'Day 1' },
    ])
    setReadResponse('mesocycle_workout_exercises', [
      {
        id: 'row-1',
        mesocycle_workout_id: 'workout-1',
        exercise_id: 'e1',
        order_index: 0,
        target_sets: 2,
        superset_group: 1,
      },
      {
        id: 'row-2',
        mesocycle_workout_id: 'workout-1',
        exercise_id: 'e2',
        order_index: 1,
        target_sets: 2,
        superset_group: 1,
      },
    ])
    setReadResponse('exercise_set_markers', [
      { exercise_id: 'e2', set_number: 2, marker_type: 'myo_rep_match' },
    ])

    const { wrapper } = await mountBuild('none', { clone: 'source-1' })

    expect(wrapper.findAll('[data-superset]')).toHaveLength(2)
    expect(supersetToggles(wrapper)[0]!.attributes('aria-pressed')).toBe('true')
    const matchChips = wrapper.findAll('button[aria-label^="Set 2 type: Myo-rep match"]')
    expect(matchChips).toHaveLength(1)
  })
})

describe('mesocycles/build.vue muscle group of a slot', () => {
  async function setMuscleGroup(wrapper: ReturnType<typeof mount>, label: string) {
    await wrapper.find('button[aria-label*="uscle group"]').trigger('click')
    const options = body.findAll('button[aria-pressed]').filter((b) => b.text() === label)
    await options[options.length - 1]!.trigger('click')
  }

  async function openExerciseList(wrapper: ReturnType<typeof mount>) {
    const row = wrapper.find('[data-reorder-key]')
    await row.findAll('button')[4]!.trigger('click')
    return body
      .find('[data-exercise-sheet]')
      .findAll('button[class*="text-left"]')
      .map((b) => b.text())
  }

  it('shows only the exercises of the muscle group that the slot has', async () => {
    const { wrapper } = await mountBuild('none')

    await setMuscleGroup(wrapper, 'Back')

    expect(wrapper.find('button[aria-label="Muscle group: Back"]').exists()).toBe(true)
    expect(await openExerciseList(wrapper)).toEqual(['Lat Pulldown'])
  })

  it('gives the slot the muscle group of an exercise picked without one', async () => {
    const { wrapper } = await mountBuild('none')

    await fillValidForm(wrapper)

    expect(wrapper.find('button[aria-label="Muscle group: Chest"]').exists()).toBe(true)
  })

  it('removes the exercise when the muscle group changes to a different one', async () => {
    const { wrapper } = await mountBuild('none')
    await fillValidForm(wrapper)

    await setMuscleGroup(wrapper, 'Back')

    expect(wrapper.findAll('button').some((b) => b.text() === 'Select exercise')).toBe(true)
    expect(wrapper.text()).not.toContain('Bench Press')
  })

  it('reads the muscle group of each slot from the exercise of a cloned mesocycle', async () => {
    setReadResponse('mesocycles', [{ name: 'Old block' }])
    setReadResponse('mesocycle_weeks', [{ id: 'w1', week_number: 1 }])
    setReadResponse('mesocycle_workouts', [{ id: 'wo1', name: 'Pull', day_number: 1 }])
    setReadResponse('mesocycle_workout_exercises', [
      { mesocycle_workout_id: 'wo1', exercise_id: 'e2', target_sets: 3, order_index: 0 },
    ])

    const { wrapper } = await mountBuild('none', { clone: 'm-old' })

    expect(wrapper.find('button[aria-label="Muscle group: Back"]').exists()).toBe(true)
  })
})

describe('mesocycles/build.vue rep ranges', () => {
  function repChips(wrapper: ReturnType<typeof mount>) {
    return wrapper.findAll('button[aria-label^="Rep range"]')
  }

  async function save(wrapper: ReturnType<typeof mount>) {
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Save mesocycle'))!
      .trigger('click')
    await flushPromises()
  }

  it('shows the global range and stays disabled until the row has an exercise', async () => {
    const { wrapper } = await mountBuild('none')

    expect(repChips(wrapper)[0]!.text()).toBe('5–20 reps')
    expect(repChips(wrapper)[0]!.attributes('disabled')).toBeDefined()

    await fillValidForm(wrapper)

    expect(repChips(wrapper)[0]!.attributes('disabled')).toBeUndefined()
  })

  it('sets a range for an exercise and saves it with the mesocycle', async () => {
    const { wrapper } = await mountBuild('none')
    await fillValidForm(wrapper)

    await repChips(wrapper)[0]!.trigger('click')
    expect(body.text()).toContain('Bench Press')
    await body.find('#rep-range-min').setValue('8')
    await body.find('#rep-range-max').setValue('12')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Save')!
      .trigger('click')

    expect(repChips(wrapper)[0]!.text()).toBe('8–12 reps')

    await save(wrapper)

    expect(lastInsert['exercise_rep_guidelines']).toEqual([
      { mesocycle_id: 'mesocycles-id', exercise_id: 'e1', min_reps: 8, max_reps: 12 },
    ])
  })

  it('saves no range when the user sets none', async () => {
    const { wrapper } = await mountBuild('none')
    await fillValidForm(wrapper)

    await save(wrapper)

    expect(lastInsert['mesocycle_workout_exercises']).toBeDefined()
    expect(lastInsert['exercise_rep_guidelines']).toBeUndefined()
  })

  it('loads the ranges of a template and lets the user remove one', async () => {
    setReadResponse('mesocycle_templates', [{ id: 'template-1', name: 'My template' }])
    setReadResponse('mesocycle_template_weeks', [{ id: 'week-1', week_number: 1 }])
    setReadResponse('mesocycle_template_workouts', [
      { id: 'workout-1', mesocycle_template_week_id: 'week-1', day_number: 1, name: 'Day 1' },
    ])
    setReadResponse('mesocycle_template_workout_exercises', [
      {
        id: 'row-1',
        mesocycle_template_workout_id: 'workout-1',
        exercise_id: 'e1',
        order_index: 0,
        target_sets: 3,
        min_reps: 6,
        max_reps: 10,
      },
      {
        id: 'row-2',
        mesocycle_template_workout_id: 'workout-1',
        exercise_id: 'e2',
        order_index: 1,
        target_sets: 3,
        min_reps: 12,
        max_reps: 15,
      },
    ])

    const { wrapper } = await mountBuild('none', { template: 'template-1' })

    expect(repChips(wrapper).map((chip) => chip.text())).toEqual(['6–10 reps', '12–15 reps'])

    await repChips(wrapper)[1]!.trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Use the global range (5–20)')!
      .trigger('click')

    expect(repChips(wrapper)[1]!.text()).toBe('5–20 reps')

    await save(wrapper)

    expect(lastInsert['exercise_rep_guidelines']).toEqual([
      { mesocycle_id: 'mesocycles-id', exercise_id: 'e1', min_reps: 6, max_reps: 10 },
    ])
  })

  it('loads the ranges of a cloned mesocycle', async () => {
    setReadResponse('mesocycles', [{ id: 'source-1', name: 'Old block' }])
    setReadResponse('mesocycle_weeks', [{ id: 'week-1', week_number: 1 }])
    setReadResponse('mesocycle_workouts', [
      { id: 'workout-1', mesocycle_week_id: 'week-1', day_number: 1, name: 'Day 1' },
    ])
    setReadResponse('mesocycle_workout_exercises', [
      {
        id: 'row-1',
        mesocycle_workout_id: 'workout-1',
        exercise_id: 'e1',
        order_index: 0,
        target_sets: 2,
      },
    ])
    setReadResponse('exercise_rep_guidelines', [{ exercise_id: 'e1', min_reps: 4, max_reps: 6 }])

    const { wrapper } = await mountBuild('none', { clone: 'source-1' })

    expect(repChips(wrapper)[0]!.text()).toBe('4–6 reps')
  })
})
