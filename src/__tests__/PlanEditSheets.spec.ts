import { describe, it, expect, vi, afterEach } from 'vitest'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import AddToWorkoutSheet from '../components/AddToWorkoutSheet.vue'
import CoachUpdateSheet from '../components/CoachUpdateSheet.vue'
import PushEditsSheet from '../components/PushEditsSheet.vue'
import RemoveExerciseSheet from '../components/RemoveExerciseSheet.vue'
import TemplatePeopleSheet from '../components/TemplatePeopleSheet.vue'
import { useExercisesStore } from '../stores/exercises'
import {
  useMesocyclesStore,
  type MesocycleTemplate,
  type PushResult,
  type TemplateHolder,
} from '../stores/mesocycles'
import type { PlanEdit } from '../utils/planEdits'

vi.mock('@/utils/supabase', () => ({ supabase: {} }))

const body = new DOMWrapper(document.body)
afterEach(() => {
  document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

function button(text: string) {
  return body.findAll('button').find((candidate) => candidate.text().startsWith(text))!
}

function createStores() {
  const pinia = createPinia()
  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'ex-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'ex-squat', name: 'Squat', muscle_group: 'quads', equipment: 'Barbell' },
  ]
  exercises.loaded = true
  return { pinia, mesocycles: useMesocyclesStore(pinia) }
}

function holder(id: string, overrides: Partial<TemplateHolder> = {}): TemplateHolder {
  return {
    mesocycle_id: id,
    mesocycle_name: 'Coach block',
    email: `${id}@example.com`,
    is_me: false,
    is_active: true,
    started_at: '2026-01-01T00:00:00Z',
    days_completed: 1,
    days_total: 4,
    ...overrides,
  }
}

const EDITS: PlanEdit[] = [
  { op: 'add', day: 1, exercise_id: 'ex-squat', sets: 2, after: 'ex-bench' },
]

describe('PushEditsSheet', () => {
  const PREVIEW: PushResult = {
    template_days: 4,
    people: [
      {
        mesocycle_id: 'anna',
        applied: [0],
        skipped: [],
        days: [
          { week: 1, day: 1, state: 'completed' },
          { week: 2, day: 1, state: 'changed' },
        ],
      },
      {
        mesocycle_id: 'bo',
        applied: [0],
        skipped: [],
        days: [{ week: 1, day: 1, state: 'changed' }],
      },
      {
        mesocycle_id: 'cleo',
        applied: [],
        skipped: [],
        days: [{ week: 1, day: 1, state: 'same' }],
      },
    ],
  }

  async function mountPush(props: Partial<{ offerTemplate: boolean }> = {}) {
    const { pinia, mesocycles } = createStores()
    vi.spyOn(mesocycles, 'fetchTemplateHolders').mockResolvedValue({
      holders: [
        holder('anna'),
        holder('bo'),
        holder('cleo'),
        holder('ended', { is_active: false }),
        holder('mine', { is_me: true }),
      ],
      error: null,
    })
    const push = vi
      .spyOn(mesocycles, 'pushEdits')
      .mockResolvedValue({ result: PREVIEW, error: null })
    const wrapper = mount(PushEditsSheet, {
      props: {
        open: true,
        'onUpdate:open': (open: boolean) => wrapper.setProps({ open }),
        templateId: 'template-1',
        templateName: 'Coach block',
        edits: EDITS,
        savedMesocycleId: 'mine',
        dayNames: { 1: 'Push' },
        ...props,
      },
      global: { plugins: [pinia] },
      attachTo: document.body,
    })
    await flushPromises()
    return { wrapper, push }
  }

  it('shows the effect for the other people with an active mesocycle, without a change', async () => {
    const { push } = await mountPush()

    expect(push).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ mesocycleIds: ['anna', 'bo', 'cleo'], preview: true }),
    )
    expect(body.text()).toContain('Added, 2 sets · Push')
    expect(body.text()).toContain('1 day changes · 1 completed stays')
    expect(body.text()).not.toContain('ended@example.com')
    // Nothing changes for this person.
    expect(body.find('input[value="cleo"]').attributes('disabled')).toBeDefined()
  })

  it('sends to the template and all people at the start', async () => {
    const { push, wrapper } = await mountPush()

    await button('Send to template and 2 people').trigger('click')
    await flushPromises()

    expect(push).toHaveBeenLastCalledWith({
      templateId: 'template-1',
      edits: EDITS,
      includeTemplate: true,
      mesocycleIds: ['anna', 'bo'],
      preview: false,
    })
    expect(body.text()).toContain('Changes sent')

    await button('Close').trigger('click')
    expect(wrapper.emitted('closed')).toHaveLength(1)
  })

  it('sends only to the people that the coach selects', async () => {
    const { push } = await mountPush()

    await button('Clear all').trigger('click')
    await body.find('input[value="bo"]').setValue(true)
    await body.find('input[type="checkbox"]').setValue(false)
    await button('Send to 1 person').trigger('click')
    await flushPromises()

    expect(push).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeTemplate: false, mesocycleIds: ['bo'], preview: false }),
    )
  })

  it('cannot send to nobody', async () => {
    await mountPush({ offerTemplate: false })

    await button('Clear all').trigger('click')

    expect(button('Select who gets the changes').attributes('disabled')).toBeDefined()
  })

  it('shows the error and stays open when the push fails', async () => {
    const { push } = await mountPush()
    push.mockResolvedValue({ result: null, error: new Error('Not your template') })

    await button('Send to').trigger('click')
    await flushPromises()

    expect(body.find('[role="alert"]').text()).toBe('Not your template')
    expect(body.text()).not.toContain('Changes sent')
  })
})

describe('CoachUpdateSheet', () => {
  it('shows the changes of all unseen notes and marks them as seen on close', async () => {
    const { pinia, mesocycles } = createStores()
    vi.spyOn(mesocycles, 'fetchCoachUpdates').mockResolvedValue([
      { id: 'update-1', changes: [{ op: 'add', exercise: 'Squat', sets: 2, day_name: 'Push' }] },
      { id: 'update-2', changes: [{ op: 'remove', exercise: 'Dip', day_name: 'Pull' }] },
    ])
    const seen = vi.spyOn(mesocycles, 'markCoachUpdatesSeen').mockResolvedValue({ error: null })
    mount(CoachUpdateSheet, {
      props: { mesocycleId: 'meso-1' },
      global: { plugins: [pinia] },
      attachTo: document.body,
    })
    await flushPromises()

    expect(body.findAll('[data-plan-change]')).toHaveLength(2)
    expect(seen).not.toHaveBeenCalled()

    await button('Got it').trigger('click')

    expect(seen).toHaveBeenCalledExactlyOnceWith(['update-1', 'update-2'])
    expect(body.find('[data-plan-change]').exists()).toBe(false)
  })

  it('stays closed when there is no note', async () => {
    const { pinia, mesocycles } = createStores()
    vi.spyOn(mesocycles, 'fetchCoachUpdates').mockResolvedValue([])
    mount(CoachUpdateSheet, {
      props: { mesocycleId: 'meso-1' },
      global: { plugins: [pinia] },
      attachTo: document.body,
    })
    await flushPromises()

    expect(body.text()).not.toContain('Your plan changed')
  })
})

describe('TemplatePeopleSheet', () => {
  it('shows who uses the template and opens the editor', async () => {
    const { pinia, mesocycles } = createStores()
    vi.spyOn(mesocycles, 'fetchTemplateHolders').mockResolvedValue({
      holders: [holder('anna'), holder('old', { is_active: false })],
      error: null,
    })
    const template: MesocycleTemplate = {
      id: 'template-1',
      name: 'Coach block',
      description: null,
      source_mesocycle_id: null,
      created_by: 'coach-1',
    }
    const wrapper = mount(TemplatePeopleSheet, {
      props: { open: false, template },
      global: { plugins: [pinia] },
      attachTo: document.body,
    })
    await wrapper.setProps({ open: true })
    await flushPromises()

    expect(body.text()).toContain('anna@example.com')
    expect(body.text()).toContain('1 of 4 days')
    expect(body.text()).toContain('In progress · 1')
    expect(body.text()).toContain('Ended · 1')

    await button('Edit exercises').trigger('click')
    expect(wrapper.emitted('edit')).toEqual([['template-1']])
  })
})

describe('AddToWorkoutSheet', () => {
  async function mountAdd(isLastWeek = false) {
    const { pinia } = createStores()
    const wrapper = mount(AddToWorkoutSheet, {
      props: {
        open: true,
        workoutName: 'Push',
        presentExerciseIds: ['ex-bench'],
        isLastWeek,
      },
      global: { plugins: [pinia] },
      attachTo: document.body,
    })
    await flushPromises()
    return wrapper
  }

  async function pick(name: string) {
    await body
      .findAll('button')
      .find((candidate) => /^(Select exercise|Squat|Bench Press)$/.test(candidate.text()))!
      .trigger('click')
    await body
      .find('[data-exercise-sheet]')
      .findAll('button')
      .find((candidate) => candidate.text() === name)!
      .trigger('click')
  }

  it('adds the exercise to this week and later weeks at the start', async () => {
    const wrapper = await mountAdd()
    expect(button('Add to workout').attributes('disabled')).toBeDefined()

    await pick('Squat')
    await body.find('[aria-label="One set more"]').trigger('click')
    await button('Add to workout').trigger('click')

    expect(wrapper.emitted('add')).toEqual([
      [{ exerciseId: 'ex-squat', sets: 3, scope: 'workout_and_later' }],
    ])
  })

  it('does not add an exercise that the workout has already', async () => {
    const wrapper = await mountAdd()

    await pick('Bench Press')
    await button('Add to workout').trigger('click')

    expect(body.find('[role="alert"]').text()).toBe('This exercise is already in the workout.')
    expect(wrapper.emitted('add')).toBeUndefined()
  })

  it('asks for no weeks in the last week', async () => {
    const wrapper = await mountAdd(true)
    expect(body.find('[role="radiogroup"]').exists()).toBe(false)

    await pick('Squat')
    await button('Add to workout').trigger('click')

    expect(wrapper.emitted('add')![0]).toEqual([
      { exerciseId: 'ex-squat', sets: 2, scope: 'workout' },
    ])
  })
})

describe('RemoveExerciseSheet', () => {
  it('warns about logged sets and emits the scope', async () => {
    const wrapper = mount(RemoveExerciseSheet, {
      props: { open: true, exerciseName: 'Squat', hasLoggedSets: true, isLastWeek: false },
      attachTo: document.body,
    })

    expect(body.text()).toContain('are deleted too')
    await button('Remove from this week only').trigger('click')
    await button('Remove from this week and all later weeks').trigger('click')

    expect(wrapper.emitted('remove')).toEqual([['workout'], ['workout_and_later']])
  })
})
