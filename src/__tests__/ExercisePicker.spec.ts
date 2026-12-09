import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import ExercisePicker from '../components/ExercisePicker.vue'
import { useAuthStore } from '../stores/auth'
import { useExercisesStore } from '../stores/exercises'

const { insertMock, selectMock, singleMock } = vi.hoisted(() => ({
  insertMock: vi.fn<(row: unknown) => void>(),
  selectMock: vi.fn<() => { single: () => Promise<{ data: unknown; error: Error | null }> }>(),
  singleMock: vi.fn<() => Promise<{ data: unknown; error: Error | null }>>(),
}))

vi.mock('@/utils/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'exercises') throw new Error(`unexpected table ${table}`)
      return {
        insert: (row: unknown) => {
          insertMock(row)
          return { select: selectMock }
        },
      }
    },
  },
}))

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
  insertMock.mockReset()
  selectMock.mockReset()
  singleMock.mockReset()
})

function mountPicker(props: { muscleGroup?: string; allowAllMuscles?: boolean } = {}) {
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'user-1' } }

  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'other' },
    { id: 'e-fly', name: 'Cable Fly', muscle_group: 'chest', equipment: 'cable' },
    { id: 'e-squat', name: 'Hack Squat', muscle_group: 'quads', equipment: 'machine' },
  ]
  exercises.loaded = true

  const wrapper = mount(ExercisePicker, {
    global: { plugins: [pinia] },
    props: { modelValue: null, ...props },
  })
  activeWrapper = wrapper
  return wrapper
}

describe('ExercisePicker add custom exercise', () => {
  it('shows the "Add custom exercise" button above the list', async () => {
    const wrapper = mountPicker()
    await wrapper.find('button').trigger('click')

    const sheet = body.find('[data-exercise-sheet]')
    const buttons = sheet.findAll('button')
    const addIndex = buttons.findIndex((b) => b.attributes('aria-label') === 'Add custom exercise')
    const firstExerciseIndex = buttons.findIndex((b) => b.text() === 'Bench Press')
    expect(addIndex).toBeGreaterThan(-1)
    expect(addIndex).toBeLessThan(firstExerciseIndex)
  })

  it('keeps the "Add custom exercise" button when the search finds nothing', async () => {
    const wrapper = mountPicker()
    await wrapper.find('button').trigger('click')
    await body.find('input[type="search"]').setValue('zzz')

    expect(body.text()).toContain('No exercises found.')
    expect(body.find('button[aria-label="Add custom exercise"]').exists()).toBe(true)
  })

  it('starts a custom exercise with the search text and the muscle group', async () => {
    const wrapper = mountPicker({ muscleGroup: 'quads' })
    await wrapper.find('button').trigger('click')
    await body.find('input[type="search"]').setValue('Sissy Squat')
    await body.find('button[aria-label="Add custom exercise"]').trigger('click')

    const nameInput = body.find('input[placeholder="Exercise name"]').element as HTMLInputElement
    const muscleSelect = body.find('select[aria-label="Muscle group"]').element as HTMLSelectElement
    expect(nameInput.value).toBe('Sissy Squat')
    expect(muscleSelect.value).toBe('quads')
  })

  it('creating a custom exercise selects it and closes both sheets', async () => {
    selectMock.mockReturnValue({ single: singleMock })
    singleMock.mockResolvedValue({
      data: { id: 'e-new', name: 'Nordic Curl', muscle_group: 'hamstrings', equipment: 'other' },
      error: null,
    })
    const wrapper = mountPicker()

    await wrapper.find('button').trigger('click')
    await body.find('button[aria-label="Add custom exercise"]').trigger('click')

    await body.find('input[placeholder="Exercise name"]').setValue('Nordic Curl')
    const saveButton = body.findAll('button').find((b) => b.text() === 'Add exercise')!
    await saveButton.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['e-new']])
    expect(body.find('section').exists()).toBe(false)
  })
})

describe('ExercisePicker muscle group filter', () => {
  function exerciseNames() {
    return body
      .find('[data-exercise-sheet]')
      .findAll('button[class*="text-left"]')
      .map((b) => b.text())
  }

  it('shows all exercises when the slot has no muscle group', async () => {
    const wrapper = mountPicker()
    await wrapper.find('button').trigger('click')

    expect(exerciseNames()).toEqual(['Bench Press', 'Cable Fly', 'Hack Squat'])
  })

  it('shows only the exercises of the muscle group of the slot', async () => {
    const wrapper = mountPicker({ muscleGroup: 'chest' })
    await wrapper.find('button').trigger('click')

    expect(exerciseNames()).toEqual(['Bench Press', 'Cable Fly'])
    expect(body.findAll('button').some((b) => b.text() === 'All muscles')).toBe(false)
  })

  it('searches in the muscle group only', async () => {
    const wrapper = mountPicker({ muscleGroup: 'chest' })
    await wrapper.find('button').trigger('click')
    await body.find('input[type="search"]').setValue('squat')

    expect(exerciseNames()).toEqual([])
  })

  it('can show all muscles when the parent permits it', async () => {
    const wrapper = mountPicker({ muscleGroup: 'chest', allowAllMuscles: true })
    await wrapper.find('button').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'All muscles')!
      .trigger('click')

    expect(exerciseNames()).toEqual(['Bench Press', 'Cable Fly', 'Hack Squat'])
  })

  it('has a list with a height that does not depend on the results', async () => {
    const wrapper = mountPicker()
    await wrapper.find('button').trigger('click')

    expect(body.find('[data-exercise-sheet]').classes()).toContain('h-[70vh]')
  })
})
