import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, type Pinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import InsightsPage from '../components/InsightsPage.vue'
import { useInsightsStore } from '../stores/insights'
import { useWorkoutsStore } from '../stores/workouts'
import type { InsightRow, InsightScope } from '../utils/insights'

function row(overrides: Partial<InsightRow> = {}): InsightRow {
  return {
    mesocycle_id: 'meso-1',
    mesocycle_name: 'Block',
    week_number: 1,
    is_deload: false,
    week_start: '2026-01-05',
    exercise_id: 'bench',
    exercise_name: 'Bench Press',
    muscle_group: 'chest',
    sets: 3,
    reps: 24,
    volume: 2400,
    top_weight: 100,
    top_reps: 8,
    best_e1rm: 100,
    ...overrides,
  }
}

const twoWeeks = [
  row(),
  row({ week_number: 2, week_start: '2026-01-12', sets: 4, reps: 30, best_e1rm: 105 }),
  row({
    week_number: 3,
    week_start: '2026-01-19',
    is_deload: true,
    sets: 2,
    reps: 12,
    best_e1rm: 80,
  }),
]

let active: VueWrapper | null = null

afterEach(() => {
  active?.unmount()
  active = null
})

// The chart library draws SVG from the measured width. That is tested in the
// browser (e2e). Here a stub shows which data the chart gets.
const chartStubs = {
  InsightsWeeklyChart: {
    props: ['weeks', 'metric'],
    template: '<div data-testid="weekly-chart">{{ metric }}:{{ weeks.length }}</div>',
  },
  InsightsStrengthChart: {
    props: ['weeks'],
    template: '<div data-testid="strength-chart" />',
  },
}

async function mountPage(options: {
  scope: InsightScope
  rows?: InsightRow[]
  error?: Error | null
  activeMesocycle?: boolean
  /** Rows that the store has from an earlier visit. */
  cached?: InsightRow[] | null
  /** The request stays open until the test calls `finish`. */
  hold?: boolean
}) {
  const pinia: Pinia = createPinia()
  const workouts = useWorkoutsStore(pinia)
  if (options.activeMesocycle !== false) {
    workouts.activeMesocycle = { id: 'meso-1', name: 'Block', clonedFromId: null }
  }
  vi.spyOn(workouts, 'fetchActiveMesocycle').mockResolvedValue()

  const insights = useInsightsStore(pinia)
  const result = { rows: options.rows ?? [], error: options.error ?? null }
  let finish = () => {}
  const fetchSpy = vi.spyOn(insights, 'fetchInsightRows').mockImplementation(() =>
    options.hold
      ? new Promise((resolve) => {
          finish = () => resolve(result)
        })
      : Promise.resolve(result),
  )
  vi.spyOn(insights, 'cachedRows').mockReturnValue(options.cached ?? null)

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/insights', name: '/insights/', component: { template: '<div />' } },
      {
        path: '/insights/mesocycle',
        name: '/insights/mesocycle',
        component: { template: '<div />' },
      },
      { path: '/mesocycles/plan', name: '/mesocycles/plan', component: { template: '<div />' } },
    ],
  })

  const wrapper = mount(InsightsPage, {
    props: { scope: options.scope },
    global: { plugins: [pinia, router], stubs: chartStubs },
  })
  active = wrapper
  await flushPromises()
  return {
    wrapper,
    router,
    fetchSpy,
    finish: async () => {
      finish()
      await flushPromises()
    },
  }
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((b) => b.text() === label)!
}

describe('InsightsPage', () => {
  it('loads the active mesocycle for the mesocycle scope', async () => {
    const { wrapper, fetchSpy } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })

    expect(fetchSpy).toHaveBeenCalledWith('meso-1')
    expect(wrapper.find('.eyebrow').text()).toBe('Block')
    expect(button(wrapper, 'This mesocycle').attributes('aria-pressed')).toBe('true')
  })

  it('loads all mesocycles for the all-time scope', async () => {
    const { wrapper, fetchSpy } = await mountPage({ scope: 'all', rows: twoWeeks })

    expect(fetchSpy).toHaveBeenCalledWith(null)
    expect(wrapper.find('.eyebrow').text()).toBe('All mesocycles')
    expect(wrapper.find('[aria-label="Time range"]').exists()).toBe(true)
  })

  it('shows the totals', async () => {
    const { wrapper } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })

    expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('9')
    expect(wrapper.find('[data-testid="tile-reps"]').text()).toContain('66')
    expect(wrapper.find('[data-testid="tile-volume"]').text()).toContain('7,200')
    expect(wrapper.find('[data-testid="tile-strength"]').text()).toContain('+5%')
    expect(wrapper.text()).toContain('3 weeks with logged sets')
  })

  it('lists the weeks in the table and names the deload week', async () => {
    const { wrapper } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })

    const tableRows = wrapper.findAll('tbody tr')
    expect(tableRows).toHaveLength(3)
    expect(tableRows[2]!.text()).toContain('Week 3')
    expect(tableRows[2]!.text()).toContain('Deload')
    expect(wrapper.text()).toContain('Grey bar: deload week')
  })

  it('changes the metric of the weekly chart', async () => {
    const { wrapper } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })
    expect(wrapper.find('[data-testid="weekly-chart"]').text()).toBe('sets:3')

    await button(wrapper, 'Volume').trigger('click')
    expect(wrapper.find('[data-testid="weekly-chart"]').text()).toBe('volume:3')
  })

  it('shows muscle groups and exercise progress', async () => {
    const { wrapper } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })

    expect(wrapper.text()).toContain('chest')
    expect(wrapper.text()).toContain('Bench Press')
    expect(wrapper.text()).toContain('100 → 105 est. 1RM')
  })

  it('limits the all-time page to the selected range', async () => {
    const rows = [
      row({ week_start: '2025-01-06', sets: 50 }),
      row({ week_start: '2026-01-05', sets: 3 }),
    ]
    const { wrapper } = await mountPage({ scope: 'all', rows })
    expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('53')

    await button(wrapper, '12 wk').trigger('click')
    expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('3')
    expect(wrapper.find('[data-testid="tile-sets"]').text()).not.toContain('53')
  })

  it('goes to the other page when the period changes', async () => {
    const { wrapper, router } = await mountPage({ scope: 'mesocycle', rows: twoWeeks })
    const pushSpy = vi.spyOn(router, 'push')

    await button(wrapper, 'All time').trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: '/insights/' })
  })

  it('shows an empty state when no set is logged', async () => {
    const { wrapper } = await mountPage({ scope: 'all', rows: [] })

    expect(wrapper.find('[data-testid="insights-empty"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="weekly-chart"]').exists()).toBe(false)
  })

  it('tells the user when there is no active mesocycle', async () => {
    const { wrapper, router, fetchSpy } = await mountPage({
      scope: 'mesocycle',
      activeMesocycle: false,
    })
    const pushSpy = vi.spyOn(router, 'push')

    expect(wrapper.text()).toContain('No active mesocycle')
    expect(fetchSpy).not.toHaveBeenCalled()

    await button(wrapper, 'Plan mesocycle').trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: '/mesocycles/plan' })
  })

  it('shows an error when the request fails', async () => {
    const { wrapper } = await mountPage({ scope: 'all', error: new Error('boom') })
    expect(wrapper.find('[role="alert"]').text()).toContain('Could not load your insights')
  })

  describe('while the request runs', () => {
    const skeleton = '[data-testid="insights-skeleton"]'

    it('shows a skeleton, then the numbers', async () => {
      const { wrapper, finish } = await mountPage({ scope: 'all', rows: twoWeeks, hold: true })

      expect(wrapper.find(skeleton).attributes('role')).toBe('status')
      expect(wrapper.find(skeleton).text()).toContain('Loading your insights')
      expect(wrapper.find('[data-testid="tile-sets"]').exists()).toBe(false)

      await finish()
      expect(wrapper.find(skeleton).exists()).toBe(false)
      expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('9')
    })

    it('has a time range placeholder on the all-time page only', async () => {
      const all = await mountPage({ scope: 'all', hold: true })
      const allBlocks = all.wrapper.findAll(`${skeleton} .bone`).length
      all.wrapper.unmount()

      const mesocycle = await mountPage({ scope: 'mesocycle', hold: true })
      expect(mesocycle.wrapper.findAll(`${skeleton} .bone`)).toHaveLength(allBlocks - 4)
    })

    it('shows the rows of an earlier visit and no skeleton', async () => {
      const { wrapper, fetchSpy, finish } = await mountPage({
        scope: 'mesocycle',
        cached: [row()],
        rows: twoWeeks,
        hold: true,
      })

      expect(wrapper.find(skeleton).exists()).toBe(false)
      expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('3')
      expect(fetchSpy).toHaveBeenCalledWith('meso-1')

      await finish()
      expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('9')
    })

    it('keeps the rows of an earlier visit when the new request fails', async () => {
      const { wrapper } = await mountPage({
        scope: 'all',
        cached: [row()],
        error: new Error('boom'),
      })

      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="tile-sets"]').text()).toContain('3')
    })
  })
})
