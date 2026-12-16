import { describe, it, expect, vi, afterEach } from 'vitest'
import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import PlanPage from '../pages/mesocycles/plan.vue'
import { useAuthStore } from '../stores/auth'
import { useMesocyclesStore, type MesocycleTemplate } from '../stores/mesocycles'

vi.mock('@/utils/supabase', () => ({ supabase: {} }))

const MESOCYCLES = [
  { id: 'meso-1', name: 'Spring block', created_at: '2026-02-01T00:00:00Z' },
  { id: 'meso-2', name: 'Winter block', created_at: '2026-01-01T00:00:00Z' },
]
const PUBLISHED: MesocycleTemplate = {
  id: 'template-1',
  name: 'Winter template',
  description: null,
  source_mesocycle_id: 'meso-2',
  created_by: 'coach-1',
}
const SEEDED: MesocycleTemplate = {
  id: 'template-seeded',
  name: 'Upper lower',
  description: null,
  source_mesocycle_id: null,
  created_by: null,
}

afterEach(() => {
  document.body.innerHTML = ''
})

async function mountPlan({ isAdmin }: { isAdmin: boolean }) {
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/mesocycles/plan', name: '/mesocycles/plan', component: PlanPage },
      { path: '/mesocycles/build', name: '/mesocycles/build', component: { template: '<div />' } },
      { path: '/mesocycles/edit', name: '/mesocycles/edit', component: { template: '<div />' } },
      {
        path: '/mesocycles/rep-ranges',
        name: '/mesocycles/rep-ranges',
        component: { template: '<div />' },
      },
    ],
  })
  await router.push({ name: '/mesocycles/plan' })
  await router.isReady()

  const auth = useAuthStore(pinia)
  auth.isAdmin = isAdmin
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'coach-1' } }

  const store = useMesocyclesStore(pinia)
  store.mesocycles = MESOCYCLES
  store.templates = [PUBLISHED, SEEDED]
  vi.spyOn(store, 'fetchMesocycles').mockResolvedValue()
  vi.spyOn(store, 'fetchTemplates').mockResolvedValue()

  const wrapper = mount(PlanPage, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()

  return { wrapper, router, body: new DOMWrapper(document.body) }
}

describe('mesocycles/plan.vue publish as template', () => {
  it('shows no publish control to a user who is not a coach', async () => {
    const { wrapper } = await mountPlan({ isAdmin: false })

    expect(wrapper.text()).toContain('Spring block')
    expect(wrapper.find('button[aria-label^="Publish"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Live')
  })

  it('shows a coach which mesocycles are published', async () => {
    const { wrapper } = await mountPlan({ isAdmin: true })

    expect(wrapper.find('button[aria-label="Publish Spring block as a template"]').exists()).toBe(
      true,
    )
    const live = wrapper.find(
      'button[aria-label="Winter block is published as a template. Manage it"]',
    )
    expect(live.text()).toBe('Live')
  })

  it('opens the publish form for a private mesocycle', async () => {
    const { wrapper, body } = await mountPlan({ isAdmin: true })

    await wrapper.find('button[aria-label="Publish Spring block as a template"]').trigger('click')

    expect(body.find<HTMLInputElement>('#publish-template-name').element.value).toBe('Spring block')
  })

  it('opens the template of a published mesocycle', async () => {
    const { wrapper, body } = await mountPlan({ isAdmin: true })

    await wrapper.find('button[aria-label^="Winter block is published"]').trigger('click')

    expect(body.text()).toContain('Published template')
    expect(body.text()).toContain('Winter template')
  })

  it('still duplicates a mesocycle from its row', async () => {
    const { wrapper, router } = await mountPlan({ isAdmin: true })
    const push = vi.spyOn(router, 'push')

    await wrapper
      .findAll('button')
      .find((candidate) => candidate.text().startsWith('Spring block'))!
      .trigger('click')

    expect(push).toHaveBeenCalledWith({ name: '/mesocycles/build', query: { clone: 'meso-1' } })
  })
})

describe('mesocycles/plan.vue rep ranges', () => {
  it('opens the rep ranges of a mesocycle for a user who is not a coach', async () => {
    const { body, router } = await mountPlan({ isAdmin: false })
    const pushSpy = vi.spyOn(router, 'push')

    await body.find('[aria-label="Edit the rep ranges of Spring block"]').trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({
      name: '/mesocycles/rep-ranges',
      query: { mesocycle: 'meso-1' },
    })
  })

  it('lets a coach open the rep ranges of a template that the coach made', async () => {
    const { body, router } = await mountPlan({ isAdmin: true })
    const pushSpy = vi.spyOn(router, 'push')

    await body
      .find('[aria-label="Edit the rep ranges of the template Winter template"]')
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({
      name: '/mesocycles/rep-ranges',
      query: { template: 'template-1' },
    })
  })

  it('shows no template control for a template of the app or to a user who is not a coach', async () => {
    const coach = await mountPlan({ isAdmin: true })
    expect(
      coach.body.find('[aria-label="Edit the rep ranges of the template Upper lower"]').exists(),
    ).toBe(false)
    coach.wrapper.unmount()
    document.body.innerHTML = ''

    const user = await mountPlan({ isAdmin: false })
    expect(user.body.find('[aria-label^="Edit the rep ranges of the template"]').exists()).toBe(
      false,
    )
  })
})

describe('mesocycles/plan.vue edit', () => {
  it('opens the editor of the mesocycle in progress', async () => {
    const { wrapper, router } = await mountPlan({ isAdmin: false })
    const store = useMesocyclesStore()
    expect(wrapper.text()).not.toContain('In progress')

    store.mesocycles = [{ ...MESOCYCLES[0]!, is_active: true }, MESOCYCLES[1]!]
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((button) => button.text().includes('Add, swap, or remove exercises'))!
      .trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/mesocycles/edit?mesocycle=meso-1')
  })

  it('lets a coach manage only the templates that the coach made', async () => {
    const { wrapper, router, body } = await mountPlan({ isAdmin: true })
    vi.spyOn(useMesocyclesStore(), 'fetchTemplateHolders').mockResolvedValue({
      holders: [],
      error: null,
    })
    expect(wrapper.findAll('button[aria-label^="Manage the template"]')).toHaveLength(1)

    await wrapper.find('button[aria-label="Manage the template Winter template"]').trigger('click')
    await flushPromises()
    expect(body.text()).toContain('No person uses this template now.')

    await body
      .findAll('button')
      .find((button) => button.text() === 'Edit exercises')!
      .trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/mesocycles/edit?template=template-1')
  })

  it('shows no manage control to a user who is not a coach', async () => {
    const { wrapper } = await mountPlan({ isAdmin: false })
    expect(wrapper.find('button[aria-label^="Manage the template"]').exists()).toBe(false)
  })
})
