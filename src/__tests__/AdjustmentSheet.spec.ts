import { describe, it, expect, afterEach } from 'vitest'
import { mount, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import AdjustmentSheet from '../components/AdjustmentSheet.vue'
import type { Adjustment } from '../stores/feedback'

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

const adjustment: Adjustment = {
  id: 'adj-1',
  mesocycleId: 'meso-1',
  sourceWorkoutId: 'w3d1',
  dedupeKey: 'group:add_set',
  muscleGroup: 'biceps',
  action: 'add_set',
  sourceExerciseRowId: 'w3-curl',
  targetExerciseRowId: 'w4-curl',
  targetWeekNumber: 4,
  previousSets: 3,
  newSets: 4,
  reasonCode: 'progress_ready',
  feedbackSnapshot: {
    recovery: 'recovered_early',
    pump: 'moderate',
    workload: 'too_easy',
    jointPain: 'none',
    trend: 'stagnant',
    rirDelta: 0,
    exerciseName: 'Curl',
  },
  status: 'applied',
}

function mountSheet() {
  const wrapper = mount(AdjustmentSheet, {
    props: { open: true, adjustment, exerciseName: 'Curl' },
  })
  activeWrapper = wrapper
  return wrapper
}

function button(text: string) {
  return body.findAll('button').find((b) => b.text() === text)
}

describe('AdjustmentSheet', () => {
  it('shows the previous and new values, the reason, and the feedback behind it', () => {
    mountSheet()
    const text = body.text()
    expect(text).toContain('Automatic adjustment')
    expect(text).toContain('You recovered well and the workload was not too much.')
    expect(text).toContain('Recovered early')
    expect(text).toContain('Too easy')
    expect(text).toContain('Not improving')
  })

  it('emits undo', async () => {
    const wrapper = mountSheet()
    await button('Undo: back to 3 sets')!.trigger('click')
    expect(wrapper.emitted('undo')).toHaveLength(1)
  })

  it('emits modify with the chosen set count', async () => {
    const wrapper = mountSheet()
    expect(button('Keep')).toBeTruthy()

    await body.find('button[aria-label="One set more"]').trigger('click')
    await button('Save 5 sets')!.trigger('click')
    expect(wrapper.emitted('modify')).toEqual([[5]])
  })
})
