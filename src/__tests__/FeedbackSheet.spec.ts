import { describe, it, expect, afterEach } from 'vitest'
import { mount, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import FeedbackSheet from '../components/FeedbackSheet.vue'
import type { FeedbackStep, FeedbackSummaryItem } from '../utils/progression/questions'

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

const steps: FeedbackStep[] = [
  {
    kind: 'joint_pain',
    muscleGroup: 'biceps',
    exerciseRowId: 'row-1',
    exerciseName: 'Curl',
    current: null,
  },
  { kind: 'pump', muscleGroup: 'biceps', current: null },
  { kind: 'workload', muscleGroup: 'biceps', current: 'appropriate' },
]

function mountSheet(
  props: {
    steps?: FeedbackStep[]
    summary?: FeedbackSummaryItem[] | null
    evaluating?: boolean
  } = {},
) {
  const wrapper = mount(FeedbackSheet, { props: { open: false, steps, ...props } })
  activeWrapper = wrapper
  return wrapper
}

function option(label: string) {
  return body.findAll('button').find((b) => b.text().startsWith(label))!
}

describe('FeedbackSheet', () => {
  it('shows one question at a time and emits each answer', async () => {
    const wrapper = mountSheet()
    await wrapper.setProps({ open: true })

    expect(body.text()).toContain('Joint pain during Curl?')
    await option('None').trigger('click')
    expect(wrapper.emitted('answer')![0]).toEqual([steps[0], 'none'])

    expect(body.text()).toContain('How was the biceps pump?')
    await option('Amazing').trigger('click')
    expect(wrapper.emitted('answer')![1]).toEqual([steps[1], 'amazing'])

    expect(body.text()).toContain('How hard was the biceps workload?')
  })

  it('marks the current answer when the user edits feedback', async () => {
    const wrapper = mountSheet({ steps: [steps[2]!] })
    await wrapper.setProps({ open: true })
    expect(option('Appropriate').classes()).toContain('border-volt')
    expect(option('Too easy').classes()).not.toContain('border-volt')
  })

  it('emits done after the last answer, and skip advances without an answer', async () => {
    const wrapper = mountSheet()
    await wrapper.setProps({ open: true })

    const skip = () => body.findAll('button').find((b) => b.text() === 'Skip')!
    await skip().trigger('click')
    await skip().trigger('click')
    await option('Too easy').trigger('click')

    expect(wrapper.emitted('answer')).toEqual([[steps[2], 'too_easy']])
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it('shows the summary after the last question', async () => {
    const wrapper = mountSheet({ steps: [steps[1]!] })
    await wrapper.setProps({ open: true })
    await option('Low').trigger('click')

    await wrapper.setProps({ evaluating: true })
    expect(body.text()).toContain('Checking your feedback')

    await wrapper.setProps({
      evaluating: false,
      summary: [{ tone: 'up', title: 'Curl: 3 → 4 sets', detail: 'You recovered well.' }],
    })
    expect(body.text()).toContain('Curl: 3 → 4 sets')
    expect(body.text()).toContain('You recovered well.')

    await body
      .findAll('button')
      .find((b) => b.text() === 'Done')!
      .trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('starts from the first question each time it opens', async () => {
    const wrapper = mountSheet()
    await wrapper.setProps({ open: true })
    await option('None').trigger('click')
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    expect(body.text()).toContain('Joint pain during Curl?')
  })
})
