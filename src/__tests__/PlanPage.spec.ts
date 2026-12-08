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
    ],
  })
  await router.push({ name: '/mesocycles/plan' })
  await router.isReady()

  useAuthStore(pinia).isAdmin = isAdmin

  const store = useMesocyclesStore(pinia)
  store.mesocycles = MESOCYCLES
  store.templates = [PUBLISHED]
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
