import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AppBadge from '../components/AppBadge.vue'
import AppButton from '../components/AppButton.vue'
import AppPageHeader from '../components/AppPageHeader.vue'
import AppProgressBar from '../components/AppProgressBar.vue'
import AppSheetAction from '../components/AppSheetAction.vue'
import AppSheetHeader from '../components/AppSheetHeader.vue'
import { activeNavSection } from '../utils/navigation'

describe('AppPageHeader', () => {
  it('renders the title as the page heading', () => {
    const wrapper = mount(AppPageHeader, { props: { title: 'Workouts' } })
    expect(wrapper.find('h1').text()).toBe('Workouts')
    expect(wrapper.find('p').exists()).toBe(false)
  })

  it('renders the eyebrow and the action slot', () => {
    const wrapper = mount(AppPageHeader, {
      props: { title: 'Push', eyebrow: 'Week 2' },
      slots: { default: '<button>Options</button>' },
    })
    expect(wrapper.find('p').text()).toBe('Week 2')
    expect(wrapper.find('button').text()).toBe('Options')
  })
})

describe('AppSheetHeader', () => {
  it('shows the title and emits close from the close button', async () => {
    const wrapper = mount(AppSheetHeader, { props: { title: 'Set 2' } })
    expect(wrapper.text()).toContain('Set 2')

    await wrapper.find('[aria-label="Close"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('AppSheetAction', () => {
  it('renders a button with the slot content', () => {
    const wrapper = mount(AppSheetAction, { slots: { default: 'Skip set' } })
    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.text()).toBe('Skip set')
    expect(wrapper.classes()).not.toContain('text-ember')
  })

  it('uses the danger color for destructive actions', () => {
    const wrapper = mount(AppSheetAction, {
      props: { tone: 'danger' },
      slots: { default: 'Remove set' },
    })
    expect(wrapper.classes()).toContain('text-ember')
  })

  it('can be disabled', () => {
    const wrapper = mount(AppSheetAction, { props: { disabled: true } })
    expect(wrapper.attributes('disabled')).toBeDefined()
  })
})

describe('AppProgressBar', () => {
  it('exposes the progress to assistive technology', () => {
    const wrapper = mount(AppProgressBar, { props: { value: 3, max: 12, label: 'Sets logged' } })
    const bar = wrapper.find('[role="progressbar"]')
    expect(bar.attributes('aria-label')).toBe('Sets logged')
    expect(bar.attributes('aria-valuenow')).toBe('3')
    expect(bar.attributes('aria-valuemax')).toBe('12')
    expect(bar.find('div > div').attributes('style')).toContain('width: 25%')
  })

  it('clamps the fill between 0% and 100%', () => {
    const over = mount(AppProgressBar, { props: { value: 9, max: 4, label: 'x' } })
    expect(over.find('[role="progressbar"] > div').attributes('style')).toContain('width: 100%')

    const empty = mount(AppProgressBar, { props: { value: 2, max: 0, label: 'x' } })
    expect(empty.find('[role="progressbar"] > div').attributes('style')).toContain('width: 0%')
  })
})

describe('AppBadge', () => {
  it('renders the slot with the tone classes', () => {
    const wrapper = mount(AppBadge, { props: { tone: 'volt' }, slots: { default: 'Current' } })
    expect(wrapper.text()).toBe('Current')
    expect(wrapper.classes()).toContain('bg-volt')
  })
})

describe('AppButton', () => {
  it('uses the danger variant classes', () => {
    const wrapper = mount(AppButton, { props: { variant: 'danger' }, slots: { default: 'End' } })
    expect(wrapper.classes()).toContain('bg-ember')
  })
})

describe('activeNavSection', () => {
  it('maps route names to navigation sections', () => {
    expect(activeNavSection('/')).toBe('today')
    expect(activeNavSection('/workouts/[id]')).toBe('today')
    expect(activeNavSection('/workouts/list')).toBe('workouts')
    expect(activeNavSection('/mesocycles/plan')).toBe('plan')
    expect(activeNavSection('/mesocycles/templates/build')).toBe('plan')
    expect(activeNavSection('/exercises')).toBe('exercises')
    expect(activeNavSection('/login')).toBeNull()
    expect(activeNavSection(undefined)).toBeNull()
  })
})
