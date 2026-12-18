import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import EditPage from '../pages/mesocycles/edit.vue'
import PushEditsSheet from '../components/PushEditsSheet.vue'
import { useExercisesStore } from '../stores/exercises'
import { useMesocyclesStore, type MesocycleTemplate } from '../stores/mesocycles'
import { createFakeClient, createFakeDb, type FakeDb } from '../stores/__tests__/fakeSupabase'

const mocks = vi.hoisted(() => ({ from: (() => undefined) as (table: string) => unknown }))
vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => mocks.from(table) },
}))

const body = new DOMWrapper(document.body)
let db: FakeDb

beforeEach(() => {
  db = createFakeDb()
  mocks.from = createFakeClient(db).from
})
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

const TEMPLATE: MesocycleTemplate = {
  id: 'template-1',
  name: 'Coach block',
  description: null,
  source_mesocycle_id: null,
  created_by: 'coach-1',
}

function exerciseRow(
  id: string,
  exerciseId: string,
  orderIndex: number,
  sets: number,
  done = false,
) {
  return {
    id,
    exercise_id: exerciseId,
    order_index: orderIndex,
    target_sets: sets,
    superset_group: null,
    exercises: { muscle_group: 'chest' },
    workout_sets: Array.from({ length: done ? sets : 0 }, (_, index) => ({
      set_number: index + 1,
      weight: 100,
      reps: 8,
      completed_at: '2026-01-01T00:00:00Z',
      skipped_at: null,
    })),
  }
}

/** Week 1 is completed. Week 2 is open and has one exercise more. */
function weeks() {
  const week = (number: number, rows: unknown[]) => ({
    id: `week-${number}`,
    week_number: number,
    is_deload: false,
    mesocycle_workouts: [
      {
        id: `workout-${number}`,
        day_number: 1,
        name: 'Push',
        mesocycle_workout_exercises: rows,
      },
    ],
  })
  return [
    week(1, [exerciseRow('a', 'ex-bench', 0, 2, true)]),
    week(2, [exerciseRow('b', 'ex-bench', 0, 3), exerciseRow('c', 'ex-dip', 1, 2)]),
  ]
}

async function mountEdit(query: Record<string, string> = { mesocycle: 'meso-1' }) {
  db.tables.mesocycles = [{ id: 'meso-1', name: 'My block', template_id: 'template-1' }]
  db.tables.mesocycle_templates = [{ ...TEMPLATE }]
  db.selectOverride.mesocycle_weeks = weeks
  db.selectOverride.mesocycle_template_weeks = () => weeks().slice(1)

  const pinia = createPinia()
  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'ex-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'ex-dip', name: 'Dip', muscle_group: 'chest', equipment: 'Bodyweight' },
    { id: 'ex-fly', name: 'Cable Fly', muscle_group: 'chest', equipment: 'Cable' },
  ]
  exercises.loaded = true

  const mesocycles = useMesocyclesStore(pinia)
  const result = { days: [], applied: [0], skipped: [] }
  const edit = vi.spyOn(mesocycles, 'editMesocycle').mockResolvedValue({ result, error: null })
  const push = vi
    .spyOn(mesocycles, 'pushEdits')
    .mockResolvedValue({ result: { template_days: 1, people: [] }, error: null })
  const findTemplate = vi.spyOn(mesocycles, 'findOwnTemplate').mockResolvedValue(null)
  vi.spyOn(mesocycles, 'fetchTemplateHolders').mockResolvedValue({ holders: [], error: null })

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/mesocycles/edit', name: '/mesocycles/edit', component: EditPage },
      ...['/workouts/list', '/mesocycles/plan'].map((path) => ({
        path,
        name: path,
        component: { template: '<div />' },
      })),
    ],
  })
  await router.push({ name: '/mesocycles/edit', query })
  // The leave guard works only inside a RouterView.
  const wrapper = mount(
    { template: '<RouterView />' },
    { global: { plugins: [pinia, router] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, router, edit, push, findTemplate }
}

function button(text: string) {
  return body.findAll('button').find((candidate) => candidate.text() === text)!
}

async function pick(current: string, name: string) {
  await button(current).trigger('click')
  const sheets = body.findAll('[data-exercise-sheet]')
  await sheets[sheets.length - 1]!.findAll('button')
    .find((candidate) => candidate.text() === name)!
    .trigger('click')
}

describe('mesocycles/edit.vue', () => {
  it('shows the exercises of the next open workout and the completed days', async () => {
    const { wrapper } = await mountEdit()

    expect(wrapper.text()).toContain('My block')
    expect(wrapper.text()).toContain('1 of 2 days completed.')
    expect(wrapper.findAll('[data-reorder-key]')).toHaveLength(2)
    expect(wrapper.findAll('[data-day-state="completed"]')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Save changes')
  })

  it('saves an added exercise and a set change, then goes to the workouts', async () => {
    const { wrapper, router, edit } = await mountEdit()

    await wrapper
      .find('[aria-label="Sets of Bench Press"] [aria-label="One set more"]')
      .trigger('click')
    await button('Add exercise').trigger('click')
    await pick('Select exercise', 'Cable Fly')
    expect(wrapper.find('[role="status"]').text()).toContain('2')
    await button('Save changes').trigger('click')
    await flushPromises()

    expect(edit).toHaveBeenCalledWith({
      mesocycleId: 'meso-1',
      edits: [
        { op: 'sets', day: 1, exercise_id: 'ex-bench', delta: 1 },
        { op: 'add', day: 1, exercise_id: 'ex-fly', sets: 2, after: 'ex-dip' },
      ],
    })
    expect(router.currentRoute.value.name).toBe('/workouts/list')
  })

  it('makes a superset of an exercise and the next one, and saves it', async () => {
    const { wrapper, edit } = await mountEdit()

    const toggles = wrapper.findAll('[aria-label="Superset with the next exercise"]')
    // The last row has no next exercise.
    expect(toggles).toHaveLength(1)
    await toggles[0]!.trigger('click')

    expect(toggles[0]!.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-superset]')).toHaveLength(2)
    await button('Save changes').trigger('click')
    await flushPromises()

    expect(edit).toHaveBeenCalledWith({
      mesocycleId: 'meso-1',
      edits: [{ op: 'supersets', day: 1, groups: [['ex-bench', 'ex-dip']] }],
    })
  })

  it('removes the change when the user removes the new superset', async () => {
    const { wrapper } = await mountEdit()

    const toggle = wrapper.find('[aria-label="Superset with the next exercise"]')
    await toggle.trigger('click')
    await toggle.trigger('click')

    expect(wrapper.findAll('[data-superset]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('Save changes')
  })

  it('does not save a row without an exercise, and removes the message after a correction', async () => {
    const { wrapper, edit } = await mountEdit()

    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')
    await button('Add exercise').trigger('click')
    await button('Save changes').trigger('click')
    expect(edit).not.toHaveBeenCalled()
    expect(wrapper.find('[role="alert"]').text()).toContain('Pick an exercise')

    await pick('Select exercise', 'Cable Fly')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('refuses an exercise that the day has already', async () => {
    const { wrapper } = await mountEdit()

    await pick('Dip', 'Bench Press')

    expect(wrapper.find('[role="alert"]').text()).toBe('Bench Press is already on this day.')
    expect(button('Dip').exists()).toBe(true)
  })

  it('puts a removed exercise back with Undo', async () => {
    const { wrapper } = await mountEdit()

    await wrapper.find('[aria-label="Remove Bench Press"]').trigger('click')
    expect(wrapper.find('[data-removed-row]').text()).toContain('Bench Press')
    expect(wrapper.find('[role="status"]').text()).toContain('1')

    await button('Undo').trigger('click')
    expect(wrapper.find('[data-removed-row]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Save changes')
  })

  it('does not save a day without exercises', async () => {
    const { wrapper, edit } = await mountEdit()

    await wrapper.find('[aria-label="Remove Bench Press"]').trigger('click')
    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')
    await button('Save changes').trigger('click')

    expect(wrapper.find('[role="alert"]').text()).toBe('Each day must have at least one exercise.')
    expect(edit).not.toHaveBeenCalled()
  })

  it('offers the push to the coach who made the template', async () => {
    const { wrapper, router, findTemplate } = await mountEdit()
    findTemplate.mockResolvedValue(TEMPLATE)

    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')
    await button('Save changes').trigger('click')
    await flushPromises()

    const sheet = wrapper.findComponent(PushEditsSheet)
    expect(findTemplate).toHaveBeenCalledWith('template-1')
    expect(sheet.props()).toMatchObject({
      open: true,
      templateId: 'template-1',
      savedMesocycleId: 'meso-1',
      offerTemplate: true,
      edits: [{ op: 'remove', day: 1, exercise_id: 'ex-dip' }],
    })
    expect(router.currentRoute.value.name).toBe('/mesocycles/edit')

    await button('Not now').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('/workouts/list')
  })

  it('saves a template through the push function and no mesocycle', async () => {
    const { wrapper, router, edit, push } = await mountEdit({ template: 'template-1' })
    expect(wrapper.text()).toContain('Coach block')

    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')
    await button('Save changes').trigger('click')
    await flushPromises()

    expect(edit).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith({
      templateId: 'template-1',
      edits: [{ op: 'remove', day: 1, exercise_id: 'ex-dip' }],
      includeTemplate: true,
      mesocycleIds: [],
      preview: false,
    })
    expect(router.currentRoute.value.name).toBe('/mesocycles/plan')
  })

  it('shows the error and keeps the edits when the save fails', async () => {
    const { wrapper, edit } = await mountEdit()
    edit.mockResolvedValue({ result: null, error: new Error('No connection') })

    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')
    await button('Save changes').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe('No connection')
    expect(wrapper.find('[data-removed-row]').exists()).toBe(true)
  })

  it('asks before it discards unsaved changes', async () => {
    const { wrapper, router } = await mountEdit()
    await wrapper.find('[aria-label="Remove Dip"]').trigger('click')

    await router.push('/mesocycles/plan')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('/mesocycles/edit')

    await button('Keep editing').trigger('click')
    expect(wrapper.find('[data-removed-row]').exists()).toBe(true)

    await router.push('/mesocycles/plan')
    await flushPromises()
    await button('Discard').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('/mesocycles/plan')
  })
})
