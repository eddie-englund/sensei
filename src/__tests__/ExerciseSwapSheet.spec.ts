import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import ExerciseSwapSheet from '../components/ExerciseSwapSheet.vue'
import { useExercisesStore } from '../stores/exercises'

vi.mock('@/utils/supabase', () => ({ supabase: { from: () => ({}) } }))

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

function mountSheet(props: {
  open: boolean
  exerciseName?: string
  currentExerciseId?: string
  hasLoggedSets?: boolean
  recommendation?: string | null
}) {
  const pinia = createPinia()
  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'e-squat', name: 'Squat', muscle_group: 'quads', equipment: 'Barbell' },
  ]
  exercises.loaded = true

  const wrapper = mount(ExerciseSwapSheet, {
    global: { plugins: [pinia] },
    props: {
      exerciseName: 'Bench Press',
      currentExerciseId: 'e-bench',
      hasLoggedSets: false,
      ...props,
    },
  })
  activeWrapper = wrapper
  return wrapper
}

async function pickExercise(name: string) {
  const trigger = body.findAll('button').find((b) => b.text() === 'Select exercise')!
  await trigger.trigger('click')
  // The list starts with the muscle group of the current exercise.
  await body
    .findAll('button')
    .find((b) => b.text() === 'All muscles')!
    .trigger('click')
  const option = body.findAll('button').find((b) => b.text() === name)!
  await option.trigger('click')
}

describe('ExerciseSwapSheet', () => {
  it('renders nothing when closed', () => {
    mountSheet({ open: false })
    expect(body.find('section').exists()).toBe(false)
  })

  it('disables the swap button until a different exercise is picked', async () => {
    mountSheet({ open: true })
    const swapButton = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    expect(swapButton.attributes('disabled')).toBeDefined()

    await pickExercise('Squat')
    expect(swapButton.attributes('disabled')).toBeUndefined()
  })

  it('emits swap with the picked exercise and default week scope, then closes', async () => {
    const wrapper = mountSheet({ open: true })
    await pickExercise('Squat')

    const swapButton = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapButton.trigger('click')

    expect(wrapper.emitted('swap')).toEqual([[{ newExerciseId: 'e-squat', scope: 'week' }]])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('emits swap with mesocycle scope when that radio is selected', async () => {
    const wrapper = mountSheet({ open: true })
    await pickExercise('Squat')
    await body.find('input[value="mesocycle"]').setValue(true)

    const swapButton = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapButton.trigger('click')

    expect(wrapper.emitted('swap')).toEqual([[{ newExerciseId: 'e-squat', scope: 'mesocycle' }]])
  })

  it('confirms before swapping when the exercise already has logged sets', async () => {
    const wrapper = mountSheet({ open: true, hasLoggedSets: true })
    await pickExercise('Squat')

    const swapButton = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapButton.trigger('click')

    expect(wrapper.emitted('swap')).toBeUndefined()
    expect(body.text()).toContain('Swap exercise?')

    const confirmButtons = body.findAll('button').filter((b) => b.text() === 'Swap exercise')
    await confirmButtons[confirmButtons.length - 1]!.trigger('click')

    expect(wrapper.emitted('swap')).toEqual([[{ newExerciseId: 'e-squat', scope: 'week' }]])
  })

  it('closes on Escape without emitting swap', async () => {
    const wrapper = mountSheet({ open: true })
    await body.find('section').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(wrapper.emitted('swap')).toBeUndefined()
  })

  it('shows a recommendation, defaults to later weeks only, and keeps logged sets', async () => {
    const wrapper = mountSheet({
      open: true,
      hasLoggedSets: true,
      recommendation: 'You reported a lot of joint pain.',
    })
    expect(body.text()).toContain('You reported a lot of joint pain.')
    const later = body.find('input[value="later"]').element as HTMLInputElement
    expect(later.checked).toBe(true)

    await pickExercise('Squat')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Swap exercise')!
      .trigger('click')

    // No confirm dialog: this week's logged sets are not cleared.
    expect(body.text()).not.toContain('Sets already logged')
    expect(wrapper.emitted('swap')).toEqual([[{ newExerciseId: 'e-squat', scope: 'later' }]])
  })

  it('does not offer "later weeks only" without a recommendation', () => {
    mountSheet({ open: true })
    expect(body.find('input[value="later"]').exists()).toBe(false)
  })

  it('shows the exercises of the same muscle group first', async () => {
    mountSheet({ open: true })
    const trigger = body.findAll('button').find((b) => b.text() === 'Select exercise')!
    await trigger.trigger('click')

    const sheet = body.find('[data-exercise-sheet]')
    const names = () => sheet.findAll('button[class*="text-left"]').map((b) => b.text())
    expect(names()).toEqual(['Bench Press'])

    await sheet
      .findAll('button')
      .find((b) => b.text() === 'All muscles')!
      .trigger('click')
    expect(names()).toEqual(['Bench Press', 'Squat'])
  })
})
