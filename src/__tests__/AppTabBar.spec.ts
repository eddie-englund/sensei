import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppTabBar from '../components/AppTabBar.vue'
import { useAuthStore } from '../stores/auth'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: '/', component: { template: '<div />' } },
      { path: '/mesocycles/plan', name: '/mesocycles/plan', component: { template: '<div />' } },
      { path: '/workouts/list', name: '/workouts/list', component: { template: '<div />' } },
      { path: '/workouts/:id', name: '/workouts/[id]', component: { template: '<div />' } },
      { path: '/exercises', name: '/exercises', component: { template: '<div />' } },
      { path: '/insights', name: '/insights/', component: { template: '<div />' } },
      {
        path: '/insights/mesocycle',
        name: '/insights/mesocycle',
        component: { template: '<div />' },
      },
    ],
  })
}

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

async function mountTabBar(path = '/') {
  const pinia = createPinia()
  const router = createTestRouter()
  router.push(path)
  await router.isReady()
  const wrapper = mount(AppTabBar, { global: { plugins: [pinia, router] } })
  activeWrapper = wrapper
  return { wrapper, router, pinia }
}

function tab(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((b) => b.text() === label)!
}

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

describe('AppTabBar', () => {
  it('renders the five tabs', async () => {
    const { wrapper } = await mountTabBar()
    expect(wrapper.findAll('button').map((b) => b.text())).toEqual([
      'Today',
      'Workouts',
      'Plan',
      'Insights',
      'Account',
    ])
  })

  it('marks the tab for the current route as active', async () => {
    const { wrapper } = await mountTabBar('/workouts/list')
    expect(tab(wrapper, 'Workouts').attributes('aria-current')).toBe('page')
    expect(tab(wrapper, 'Today').attributes('aria-current')).toBeUndefined()
  })

  it('treats an open workout as the Today tab', async () => {
    const { wrapper } = await mountTabBar('/workouts/abc')
    expect(tab(wrapper, 'Today').attributes('aria-current')).toBe('page')
  })

  it('navigates when a tab is pressed', async () => {
    const { wrapper, router } = await mountTabBar()
    const pushSpy = vi.spyOn(router, 'push')

    await tab(wrapper, 'Plan').trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: '/mesocycles/plan' })

    await tab(wrapper, 'Workouts').trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: '/workouts/list' })
  })

  it('opens the insights page and marks the tab as active on both insights pages', async () => {
    const { wrapper, router } = await mountTabBar('/insights/mesocycle')
    expect(tab(wrapper, 'Insights').attributes('aria-current')).toBe('page')

    const pushSpy = vi.spyOn(router, 'push')
    await tab(wrapper, 'Insights').trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: '/insights/' })
  })

  it('opens the account sheet and signs out from it', async () => {
    const { wrapper, pinia } = await mountTabBar()
    const auth = useAuthStore(pinia)
    const signOutSpy = vi.spyOn(auth, 'signOut').mockResolvedValue()

    expect(body.find('section').exists()).toBe(false)
    await tab(wrapper, 'Account').trigger('click')
    expect(body.find('section').text()).toContain('Signed in as')

    await body
      .findAll('button')
      .find((b) => b.text() === 'Sign out')!
      .trigger('click')
    await flushPromises()

    expect(signOutSpy).toHaveBeenCalled()
    expect(body.find('section').exists()).toBe(false)
  })

  it('opens the exercise library from the account sheet', async () => {
    const { wrapper, router } = await mountTabBar()
    const pushSpy = vi.spyOn(router, 'push')

    await tab(wrapper, 'Account').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Exercises')!
      .trigger('click')

    expect(pushSpy).toHaveBeenCalledWith({ name: '/exercises' })
    expect(body.find('section').exists()).toBe(false)
  })

  it('marks the Account tab as active on the exercise library', async () => {
    const { wrapper } = await mountTabBar('/exercises')
    expect(tab(wrapper, 'Account').attributes('aria-current')).toBe('page')
  })

  it('moves down to the bottom edge when iOS leaves the layout viewport out of place', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    })

    try {
      const { wrapper } = await mountTabBar()
      const nav = wrapper.find('nav')
      expect(nav.attributes('style')).toBeUndefined()

      viewport.offsetTop = 280
      viewport.dispatchEvent(new Event('scroll'))
      await flushPromises()
      expect(nav.attributes('style')).toContain('translateY(280px)')
    } finally {
      delete (document.documentElement as { clientHeight?: number }).clientHeight
      if (original) Object.defineProperty(window, 'visualViewport', original)
      else delete (window as { visualViewport?: unknown }).visualViewport
    }
  })
})
