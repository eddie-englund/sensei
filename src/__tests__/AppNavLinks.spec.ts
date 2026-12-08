import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppNavLinks from '../components/AppNavLinks.vue'
import { useAuthStore } from '../stores/auth'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: '/', component: { template: '<div />' } },
      { path: '/mesocycles/plan', name: '/mesocycles/plan', component: { template: '<div />' } },
      { path: '/workouts/list', name: '/workouts/list', component: { template: '<div />' } },
      { path: '/exercises', name: '/exercises', component: { template: '<div />' } },
      { path: '/insights', name: '/insights/', component: { template: '<div />' } },
    ],
  })
}

describe('AppNavLinks', () => {
  it('renders the nav actions', () => {
    const wrapper = mount(AppNavLinks, {
      global: { plugins: [createPinia(), createTestRouter()] },
    })
    expect(wrapper.text()).toContain('Today')
    expect(wrapper.text()).toContain('Plan mesocycle')
    expect(wrapper.text()).toContain('View workouts')
    expect(wrapper.text()).toContain('Sign out')
  })

  it('navigates to plan mesocycle and emits navigate', async () => {
    const router = createTestRouter()
    const pushSpy = vi.spyOn(router, 'push')
    const wrapper = mount(AppNavLinks, { global: { plugins: [createPinia(), router] } })

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Plan mesocycle')!
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({ name: '/mesocycles/plan' })
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })

  it('navigates to insights and emits navigate', async () => {
    const router = createTestRouter()
    const pushSpy = vi.spyOn(router, 'push')
    const wrapper = mount(AppNavLinks, { global: { plugins: [createPinia(), router] } })

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Insights')!
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({ name: '/insights/' })
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })

  it('navigates to view workouts and emits navigate', async () => {
    const router = createTestRouter()
    const pushSpy = vi.spyOn(router, 'push')
    const wrapper = mount(AppNavLinks, { global: { plugins: [createPinia(), router] } })

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'View workouts')!
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({ name: '/workouts/list' })
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })

  it('marks the link for the current route as active', async () => {
    const router = createTestRouter()
    router.push('/workouts/list')
    await router.isReady()
    const wrapper = mount(AppNavLinks, { global: { plugins: [createPinia(), router] } })

    const buttons = wrapper.findAll('button')
    expect(buttons.find((b) => b.text() === 'View workouts')!.attributes('aria-current')).toBe(
      'page',
    )
    expect(
      buttons.find((b) => b.text() === 'Plan mesocycle')!.attributes('aria-current'),
    ).toBeUndefined()
  })

  it('opens the account sheet, so wide screens can reach the passkey settings', async () => {
    const wrapper = mount(AppNavLinks, {
      global: { plugins: [createPinia(), createTestRouter()] },
    })
    expect(document.body.textContent).not.toContain('Signed in as')

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Account')!
      .trigger('click')

    expect(document.body.textContent).toContain('Signed in as')
    wrapper.unmount()
  })

  it('signs out and emits navigate', async () => {
    const pinia = createPinia()
    const wrapper = mount(AppNavLinks, { global: { plugins: [pinia, createTestRouter()] } })
    const auth = useAuthStore(pinia)
    const signOutSpy = vi.spyOn(auth, 'signOut').mockResolvedValue()

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Sign out')!
      .trigger('click')

    expect(signOutSpy).toHaveBeenCalled()
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })

  it('navigates to the exercise library and emits navigate', async () => {
    const router = createTestRouter()
    const pushSpy = vi.spyOn(router, 'push')
    const wrapper = mount(AppNavLinks, { global: { plugins: [createPinia(), router] } })

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Exercises')!
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({ name: '/exercises' })
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })
})
