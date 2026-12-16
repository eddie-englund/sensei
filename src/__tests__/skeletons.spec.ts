import { describe, it, expect, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppPageHeader from '../components/AppPageHeader.vue'
import AppSkeleton from '../components/AppSkeleton.vue'
import PlanListSkeleton from '../components/PlanListSkeleton.vue'
import ExercisesPage from '../pages/exercises.vue'
import PlanPage from '../pages/mesocycles/plan.vue'
import WorkoutDetailPage from '../pages/workouts/[id].vue'
import { useExercisesStore } from '../stores/exercises'
import { useFeedbackStore } from '../stores/feedback'
import { useMesocyclesStore } from '../stores/mesocycles'
import { useRepGuidelinesStore } from '../stores/repGuidelines'
import { useWorkoutsStore, type WorkoutDetail } from '../stores/workouts'

vi.mock('@/utils/supabase', () => ({ supabase: {} }))

/** A promise that the test finishes. */
function hold() {
  let finish = () => {}
  const promise = new Promise<void>((resolve) => {
    finish = resolve
  })
  return { promise, finish }
}

describe('AppSkeleton', () => {
  it('gives a screen reader the label only', () => {
    const wrapper = mount(AppSkeleton, {
      props: { label: 'Loading the plan' },
      slots: { default: '<i class="bone" />' },
    })
    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.find('.sr-only').text()).toBe('Loading the plan')
    expect(wrapper.find('.bone').element.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('AppPageHeader while the page loads', () => {
  it('has a placeholder for an empty title and an empty eyebrow', async () => {
    const wrapper = mount(AppPageHeader, { props: { title: '', loading: true } })
    expect(wrapper.findAll('.bone')).toHaveLength(2)
    expect(wrapper.find('h1').exists()).toBe(false)

    await wrapper.setProps({ title: 'Push', eyebrow: 'Week 2' })
    expect(wrapper.find('.bone').exists()).toBe(false)
    expect(wrapper.find('h1').text()).toBe('Push')
  })
})

describe('PlanListSkeleton', () => {
  it('shows the real second line when there is one', () => {
    const wrapper = mount(PlanListSkeleton, {
      props: { label: 'Loading', rows: 2, detail: 'Duplicate this' },
    })
    expect(wrapper.findAll('.card')).toHaveLength(2)
    expect(wrapper.findAll('.bone')).toHaveLength(2)
    expect(wrapper.text()).toContain('Duplicate this')
  })
})

describe('exercises page', () => {
  it('shows the exercises of an earlier visit and no skeleton', async () => {
    const pinia = createPinia()
    const store = useExercisesStore(pinia)
    store.loaded = true
    store.exercises = [
      { id: 'ex-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'cable' },
    ]
    const fetchSpy = vi.spyOn(store, 'fetchExercises').mockReturnValue(hold().promise)

    const wrapper = mount(ExercisesPage, { global: { plugins: [pinia] } })
    await flushPromises()

    expect(fetchSpy).toHaveBeenCalledWith({ force: true })
    expect(wrapper.find('[data-testid="exercises-skeleton"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Bench Press')
    wrapper.unmount()
  })
})

describe('plan page', () => {
  it('shows the empty text only after the templates loaded', async () => {
    const pinia = createPinia()
    const store = useMesocyclesStore(pinia)
    const templates = hold()
    vi.spyOn(store, 'fetchTemplates').mockReturnValue(templates.promise)
    vi.spyOn(store, 'fetchMesocycles').mockResolvedValue()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: PlanPage }],
    })

    const wrapper = mount(PlanPage, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(wrapper.find('[data-testid="templates-skeleton"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('No templates available yet.')
    // No mesocycles: the sections of the mesocycles go away.
    expect(wrapper.text()).not.toContain('Your mesocycles')
    expect(wrapper.text()).not.toContain('In progress')

    templates.finish()
    await flushPromises()
    expect(wrapper.find('[data-testid="templates-skeleton"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No templates available yet.')
    wrapper.unmount()
  })
})

describe('workout page', () => {
  const detailOf = (id: string, name: string): WorkoutDetail => ({
    id,
    mesocycleId: 'meso-1',
    mesocycleName: 'Block',
    mesocycleActive: true,
    dayNumber: 1,
    name,
    weekNumber: 1,
    isDeload: false,
    targetRir: null,
    complete: false,
    exercises: [],
  })

  function mountWorkout(
    fetchDetail: (id: string) => Promise<WorkoutDetail>,
    guidelines = Promise.resolve(),
  ) {
    const pinia = createPinia()
    vi.spyOn(useWorkoutsStore(pinia), 'fetchWorkoutDetail').mockImplementation(fetchDetail)
    const repGuidelines = useRepGuidelinesStore(pinia)
    vi.spyOn(repGuidelines, 'fetchGlobal').mockReturnValue(guidelines)
    vi.spyOn(repGuidelines, 'fetchExerciseRanges').mockResolvedValue()
    vi.spyOn(useMesocyclesStore(pinia), 'fetchCoachUpdates').mockResolvedValue([])
    vi.spyOn(useFeedbackStore(pinia), 'fetchWorkoutFeedback').mockResolvedValue({
      muscleGroups: {},
      previousMuscleGroups: [],
      adjustments: [],
      pendingDeload: null,
    })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/workouts/:id', name: '/workouts/[id]', component: WorkoutDetailPage }],
    })
    const open = async (id: string) => {
      await router.push(`/workouts/${id}`)
      await flushPromises()
    }
    return { open, mount: () => mount(WorkoutDetailPage, { global: { plugins: [pinia, router] } }) }
  }
  const skeleton = '[data-testid="workout-skeleton"]'

  it('shows the title while the rest of the data loads', async () => {
    const guidelines = hold()
    const page = mountWorkout(async () => detailOf('w1', 'Push'), guidelines.promise)
    await page.open('w1')
    const wrapper = page.mount()
    await flushPromises()

    expect(wrapper.find(skeleton).exists()).toBe(true)
    expect(wrapper.find('h1').text()).toBe('Push')

    guidelines.finish()
    await flushPromises()
    expect(wrapper.find(skeleton).exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the skeleton again when a different workout opens', async () => {
    const second = hold()
    const page = mountWorkout(async (id) => {
      if (id === 'w2') await second.promise
      return id === 'w2' ? detailOf('w2', 'Pull') : detailOf('w1', 'Push')
    })
    await page.open('w1')
    const wrapper = page.mount()
    expect(wrapper.find(skeleton).exists()).toBe(true)
    await flushPromises()
    expect(wrapper.find(skeleton).exists()).toBe(false)
    expect(wrapper.find('h1').text()).toBe('Push')

    await page.open('w2')
    expect(wrapper.find(skeleton).exists()).toBe(true)
    expect(wrapper.find('h1').exists()).toBe(false)

    second.finish()
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Pull')
    wrapper.unmount()
  })
})
