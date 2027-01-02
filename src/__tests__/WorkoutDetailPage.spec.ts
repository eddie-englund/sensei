import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises, DOMWrapper, enableAutoUnmount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import WorkoutDetailPage from '../pages/workouts/[id].vue'
import { useWorkoutsStore } from '../stores/workouts'
import { useMesocyclesStore, type MesocycleTemplate } from '../stores/mesocycles'
import PushEditsSheet from '../components/PushEditsSheet.vue'
import { useExercisesStore } from '../stores/exercises'
import type { WorkoutDetail } from '../stores/workouts'
import { useFeedbackStore, type WorkoutFeedback } from '../stores/feedback'
import { useRepGuidelinesStore } from '../stores/repGuidelines'
import type { RepRange } from '../utils/repGuidelines'

const body = new DOMWrapper(document.body)

afterEach(() => {
  document.body.innerHTML = ''
})

// Unmount each page before the body is cleared. Vitest runs "after" hooks in
// reverse order, thus this hook runs first. A page that stays mounted can
// update later and try to patch teleported nodes that are no longer there.
enableAutoUnmount(afterEach)

function detailFor(complete: boolean): WorkoutDetail {
  return {
    id: 'workout-1',
    mesocycleId: 'mesocycle-1',
    mesocycleName: 'Block A',
    mesocycleActive: true,
    dayNumber: 1,
    name: 'Push',
    weekNumber: 1,
    isDeload: false,
    targetRir: null,
    complete,
    exercises: [
      {
        id: 'exercise-1',
        exerciseId: 'ex-bench',
        name: 'Bench Press',
        targetSets: 2,
        sets: [1, 2].map((setNumber) => ({
          setNumber,
          weight: complete ? 100 : null,
          reps: complete ? 8 : null,
          completedAt: complete ? '2026-01-01T00:00:00Z' : null,
          skippedAt: null,
          weightPrefill: null,
          repsPlaceholder: null,
          repsPrefill: null,
          marker: null,
          rir: null,
          weightIncreased: false,
        })),
        note: null,
        orderIndex: 0,
        muscleGroup: null,
        secondaryMuscleGroups: [],
        jointPain: null,
      },
    ],
  }
}

function detailWithMixedSets(): WorkoutDetail {
  return {
    id: 'workout-1',
    mesocycleId: 'mesocycle-1',
    mesocycleName: 'Block A',
    mesocycleActive: true,
    dayNumber: 1,
    name: 'Push',
    weekNumber: 1,
    isDeload: false,
    targetRir: null,
    complete: false,
    exercises: [
      {
        id: 'exercise-1',
        exerciseId: 'ex-bench',
        name: 'Bench Press',
        targetSets: 2,
        sets: [
          {
            setNumber: 1,
            weight: 100,
            reps: 8,
            completedAt: '2026-01-01T00:00:00Z',
            skippedAt: null,
            weightPrefill: null,
            repsPlaceholder: null,
            repsPrefill: null,
            marker: null,
            rir: null,
            weightIncreased: false,
          },
          {
            setNumber: 2,
            weight: null,
            reps: null,
            completedAt: null,
            skippedAt: null,
            weightPrefill: null,
            repsPlaceholder: null,
            repsPrefill: null,
            marker: null,
            rir: null,
            weightIncreased: false,
          },
        ],
        note: null,
        orderIndex: 0,
        muscleGroup: null,
        secondaryMuscleGroups: [],
        jointPain: null,
      },
    ],
  }
}

async function mountPage(
  detail: WorkoutDetail,
  feedbackData: Partial<WorkoutFeedback> = {},
  repRanges: { global?: RepRange; exercises?: Record<string, RepRange> } = {},
) {
  const pinia = createPinia()
  const repGuidelines = useRepGuidelinesStore(pinia)
  if (repRanges.global) repGuidelines.globalRange = repRanges.global
  repGuidelines.exerciseRanges = repRanges.exercises ?? {}
  vi.spyOn(repGuidelines, 'fetchGlobal').mockResolvedValue()
  vi.spyOn(repGuidelines, 'fetchExerciseRanges').mockResolvedValue()
  const saveRepRangeSpy = vi
    .spyOn(repGuidelines, 'saveExerciseRange')
    .mockImplementation(async ({ exerciseId, range }) => {
      repGuidelines.exerciseRanges = { ...repGuidelines.exerciseRanges, [exerciseId]: range }
      return { error: null }
    })
  const clearRepRangeSpy = vi
    .spyOn(repGuidelines, 'clearExerciseRange')
    .mockImplementation(async ({ exerciseId }) => {
      const next = { ...repGuidelines.exerciseRanges }
      delete next[exerciseId]
      repGuidelines.exerciseRanges = next
      return { error: null }
    })
  const mesocycles = useMesocyclesStore(pinia)
  vi.spyOn(mesocycles, 'fetchCoachUpdates').mockResolvedValue([])
  const findTemplateSpy = vi.spyOn(mesocycles, 'findOwnTemplate').mockResolvedValue(null)
  vi.spyOn(mesocycles, 'fetchTemplateHolders').mockResolvedValue({ holders: [], error: null })
  vi.spyOn(mesocycles, 'pushEdits').mockResolvedValue({
    result: { template_days: 1, people: [] },
    error: null,
  })
  const editMesocycleSpy = vi
    .spyOn(mesocycles, 'editMesocycle')
    .mockResolvedValue({ result: { days: [], applied: [0], skipped: [] }, error: null })
  const workouts = useWorkoutsStore(pinia)
  vi.spyOn(workouts, 'fetchWorkoutDetail').mockResolvedValue(detail)
  const addSetSpy = vi.spyOn(workouts, 'addSet').mockResolvedValue({ targetSets: 3, error: null })
  const removeSetSpy = vi
    .spyOn(workouts, 'removeSet')
    .mockResolvedValue({ targetSets: 1, error: null })
  const saveNoteSpy = vi.spyOn(workouts, 'saveExerciseNote').mockResolvedValue({ error: null })
  const historySpy = vi.spyOn(workouts, 'fetchExerciseHistory').mockResolvedValue([])
  const swapSpy = vi
    .spyOn(workouts, 'swapExercise')
    .mockResolvedValue({ error: null, swappedRowIds: [] })
  const logSetSpy = vi.spyOn(workouts, 'logSet').mockResolvedValue({ error: null })
  const unlogSetSpy = vi.spyOn(workouts, 'unlogSet').mockResolvedValue({ error: null })
  const skipSetSpy = vi.spyOn(workouts, 'skipSet').mockResolvedValue({ error: null })
  const unskipSetSpy = vi.spyOn(workouts, 'unskipSet').mockResolvedValue({ error: null })
  const setSetMarkerSpy = vi.spyOn(workouts, 'setSetMarker').mockResolvedValue({ error: null })

  const feedback = useFeedbackStore(pinia)
  vi.spyOn(feedback, 'reevaluateOnce').mockResolvedValue(false)
  vi.spyOn(feedback, 'fetchWorkoutFeedback').mockResolvedValue({
    muscleGroups: {},
    previousMuscleGroups: [],
    adjustments: [],
    pendingDeload: null,
    ...feedbackData,
  })

  const exercises = useExercisesStore(pinia)
  exercises.exercises = [
    { id: 'ex-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
    { id: 'ex-squat', name: 'Squat', muscle_group: 'quads', equipment: 'Barbell' },
  ]
  exercises.loaded = true

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: '/', component: { template: '<div />' } },
      { path: '/workouts/:id', name: '/workouts/[id]', component: WorkoutDetailPage },
    ],
  })
  router.push('/workouts/workout-1')
  await router.isReady()

  const wrapper = mount(WorkoutDetailPage, { global: { plugins: [pinia, router] } })
  await flushPromises()

  return {
    wrapper,
    router,
    workouts,
    feedback,
    addSetSpy,
    removeSetSpy,
    saveNoteSpy,
    historySpy,
    swapSpy,
    logSetSpy,
    unlogSetSpy,
    skipSetSpy,
    unskipSetSpy,
    setSetMarkerSpy,
    saveRepRangeSpy,
    clearRepRangeSpy,
    findTemplateSpy,
    editMesocycleSpy,
  }
}

describe('workout detail page — rep guidelines', () => {
  function repsInputs(wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper']) {
    return wrapper.findAll('input[type="number"]')
  }

  it('shows the global range on the exercise', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    expect(wrapper.find('[aria-label="Rep range 5–20"]').text()).toBe('5–20 reps')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('alerts when the typed reps are below the global range', async () => {
    const { wrapper } = await mountPage(detailFor(false))

    await repsInputs(wrapper)[0]!.setValue('3')

    const alert = wrapper.find('[role="status"]')
    expect(alert.text()).toContain('Below 5–20 reps. Decrease the weight.')
  })

  it('alerts when the typed reps are above the global range', async () => {
    const { wrapper } = await mountPage(detailFor(false))

    await repsInputs(wrapper)[1]!.setValue('21')

    expect(wrapper.find('[role="status"]').text()).toContain(
      'Above 5–20 reps. Increase the weight.',
    )
  })

  it('holds the alert while the user types in the reps field', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    const field = repsInputs(wrapper)[0]!

    await field.trigger('focus')
    await field.setValue('1')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)

    await field.trigger('blur')
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
  })

  it('gives no alert for reps in the range', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    await repsInputs(wrapper)[0]!.setValue('5')
    await repsInputs(wrapper)[1]!.setValue('20')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('uses the range of the exercise before the global range', async () => {
    const { wrapper } = await mountPage(
      detailFor(false),
      {},
      { exercises: { 'ex-bench': { min: 8, max: 12 } } },
    )

    expect(wrapper.find('[aria-label="Rep range 8–12, set for this exercise"]').exists()).toBe(true)

    // 6 and 15 agree with the global range, but not with the exercise range.
    await repsInputs(wrapper)[0]!.setValue('6')
    await repsInputs(wrapper)[1]!.setValue('15')

    const alerts = wrapper.findAll('[role="status"]')
    expect(alerts).toHaveLength(2)
    expect(alerts[0]!.text()).toContain('Below 8–12 reps. Decrease the weight.')
    expect(alerts[1]!.text()).toContain('Above 8–12 reps. Increase the weight.')
  })

  it('gives a myo-rep set no maximum, but keeps the minimum', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.sets[0]!.marker = 'myo_rep'
    detail.exercises[0]!.sets[1]!.marker = 'myo_rep_match'
    const { wrapper } = await mountPage(detail)

    await repsInputs(wrapper)[0]!.setValue('28')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)

    await repsInputs(wrapper)[1]!.setValue('3')
    expect(wrapper.find('[role="status"]').text()).toContain('Below 5–20 reps.')
  })

  it('keeps the alert on a logged set', async () => {
    const detail = detailWithMixedSets()
    detail.exercises[0]!.sets[0]!.reps = 24
    const { wrapper } = await mountPage(detail)

    expect(wrapper.find('[role="status"]').text()).toContain('Above 5–20 reps.')
  })

  it('gives a skipped set no alert', async () => {
    const detail = detailWithMixedSets()
    detail.exercises[0]!.sets[0]!.reps = 2
    detail.exercises[0]!.sets[0]!.completedAt = null
    detail.exercises[0]!.sets[0]!.skippedAt = '2026-01-01T00:00:00Z'
    const { wrapper } = await mountPage(detail)

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('saves a range for the exercise from the exercise options', async () => {
    const { wrapper, saveRepRangeSpy } = await mountPage(detailFor(false))

    await wrapper.find('[aria-label="Exercise options"]').trigger('click')
    const action = body.findAll('button').find((b) => b.text().startsWith('Rep range'))!
    expect(action.text()).toContain('5–20')
    await action.trigger('click')

    await body.find('#rep-range-min').setValue('8')
    await body.find('#rep-range-max').setValue('12')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Save')!
      .trigger('click')
    await flushPromises()

    expect(saveRepRangeSpy).toHaveBeenCalledWith({
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
      range: { min: 8, max: 12 },
    })
    expect(wrapper.find('[aria-label="Rep range 8–12, set for this exercise"]').exists()).toBe(true)
  })

  it('removes the range of the exercise and uses the global range again', async () => {
    const { wrapper, clearRepRangeSpy } = await mountPage(
      detailFor(false),
      {},
      { exercises: { 'ex-bench': { min: 8, max: 12 } } },
    )

    await wrapper.find('[aria-label="Rep range 8–12, set for this exercise"]').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Use the global range (5–20)')!
      .trigger('click')
    await flushPromises()

    expect(clearRepRangeSpy).toHaveBeenCalledWith({
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
    })
    expect(wrapper.find('[aria-label="Rep range 5–20"]').exists()).toBe(true)
  })
})

describe('workout detail page — add set', () => {
  it('adds a new blank set row when "+ Add set" is clicked', async () => {
    const { wrapper, addSetSpy } = await mountPage(detailFor(false))
    expect(wrapper.findAll('input[placeholder="Weight"]')).toHaveLength(2)

    const addButton = wrapper.findAll('button').find((b) => b.text() === '+ Add set')!
    await addButton.trigger('click')
    await flushPromises()

    expect(addSetSpy).toHaveBeenCalledWith('exercise-1', 2)
    expect(wrapper.findAll('input[placeholder="Weight"]')).toHaveLength(3)
    expect(wrapper.text()).toContain('Set 3')
  })

  it('hides the add-set button once the workout is complete', async () => {
    const { wrapper } = await mountPage(detailFor(true))
    const addButton = wrapper.findAll('button').find((b) => b.text() === '+ Add set')
    expect(addButton).toBeUndefined()
  })
})

describe('workout detail page — exercise notes', () => {
  it('shows "Add note" when there is no note, and opens the edit sheet', async () => {
    const { wrapper } = await mountPage(detailFor(false))

    const noteButton = wrapper.findAll('button').find((b) => b.text() === 'Add note')!
    expect(noteButton).toBeTruthy()

    await noteButton.trigger('click')
    expect(body.text()).toContain('Bench Press')
    expect(body.find('textarea').exists()).toBe(true)
  })

  it('shows existing note content, prefixed with a pin marker when pinned', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.note = { content: 'Keep elbows tucked', pinned: true }
    const { wrapper } = await mountPage(detail)

    const noteButton = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Keep elbows tucked'))!
    expect(noteButton.text()).toContain('📌')
  })

  it('saves a note and updates it locally without a full reload', async () => {
    const { wrapper, saveNoteSpy } = await mountPage(detailFor(false))

    const noteButton = wrapper.findAll('button').find((b) => b.text() === 'Add note')!
    await noteButton.trigger('click')

    await body.find('textarea').setValue('Go slow on the eccentric')
    const saveButton = body.findAll('button').find((b) => b.text() === 'Save')!
    await saveButton.trigger('click')
    await flushPromises()

    expect(saveNoteSpy).toHaveBeenCalledWith({
      mesocycleWorkoutExerciseId: 'exercise-1',
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
      content: 'Go slow on the eccentric',
      pinned: false,
    })
    expect(wrapper.text()).toContain('Go slow on the eccentric')
  })
})

describe('workout detail page — exercise history', () => {
  it('opens the history sheet via the exercise options menu', async () => {
    const { wrapper, historySpy } = await mountPage(detailFor(false))

    await wrapper.find('[aria-label="Exercise options"]').trigger('click')
    const viewHistory = body.findAll('button').find((b) => b.text() === 'View history')!
    await viewHistory.trigger('click')
    await flushPromises()

    expect(historySpy).toHaveBeenCalledWith('ex-bench')
    expect(body.text()).toContain('Bench Press')
    expect(body.text()).toContain('No sets logged yet for this exercise.')
  })
})

describe('workout detail page — exercise swap', () => {
  it('opens the swap sheet via the exercise options menu and swaps for this week only', async () => {
    const { wrapper, swapSpy } = await mountPage(detailFor(false))

    await wrapper.find('[aria-label="Exercise options"]').trigger('click')
    const swapAction = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapAction.trigger('click')

    const picker = body.findAll('button').find((b) => b.text() === 'Select exercise')!
    await picker.trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'All muscles')!
      .trigger('click')
    const squatOption = body.findAll('button').find((b) => b.text() === 'Squat')!
    await squatOption.trigger('click')

    const confirmSwap = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await confirmSwap.trigger('click')
    await flushPromises()

    expect(swapSpy).toHaveBeenCalledWith({
      mesocycleWorkoutExerciseId: 'exercise-1',
      newExerciseId: 'ex-squat',
      scope: 'week',
    })
  })

  it('confirms before swapping an exercise that already has logged sets', async () => {
    const { wrapper, swapSpy } = await mountPage(detailFor(true))

    await wrapper.find('[aria-label="Exercise options"]').trigger('click')
    const swapAction = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapAction.trigger('click')

    const picker = body.findAll('button').find((b) => b.text() === 'Select exercise')!
    await picker.trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'All muscles')!
      .trigger('click')
    const squatOption = body.findAll('button').find((b) => b.text() === 'Squat')!
    await squatOption.trigger('click')

    const swapButton = body.findAll('button').find((b) => b.text() === 'Swap exercise')!
    await swapButton.trigger('click')

    expect(swapSpy).not.toHaveBeenCalled()
    expect(body.text()).toContain('Swap exercise?')

    const confirmButtons = body.findAll('button').filter((b) => b.text() === 'Swap exercise')
    await confirmButtons[confirmButtons.length - 1]!.trigger('click')
    await flushPromises()

    expect(swapSpy).toHaveBeenCalledWith({
      mesocycleWorkoutExerciseId: 'exercise-1',
      newExerciseId: 'ex-squat',
      scope: 'week',
    })
  })
})

describe('workout detail page — mesocycle options', () => {
  it('opens the actions sheet with only "End mesocycle" (no edit-length option)', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    await wrapper.find('[aria-label="Mesocycle options"]').trigger('click')

    expect(body.text()).toContain('Mesocycle options')
    expect(body.text()).toContain('End mesocycle')
    expect(body.text()).not.toContain('Edit mesocycle length')
  })
})

describe('workout detail page — log toggle', () => {
  it('logs a set via the toggle button', async () => {
    const { wrapper, logSetSpy } = await mountPage(detailFor(false))

    await wrapper.findAll('input[placeholder="Weight"]')[0]!.setValue('100')
    await wrapper.findAll('input[placeholder="Reps"]')[0]!.setValue('8')

    const toggle = wrapper.findAll('button').find((b) => b.attributes('aria-label') === 'Log set')!
    await toggle.trigger('click')
    await flushPromises()

    expect(logSetSpy).toHaveBeenCalledWith({
      mesocycleWorkoutExerciseId: 'exercise-1',
      setNumber: 1,
      weight: 100,
      reps: 8,
      rir: null,
    })
    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label') === 'Unlog set')).toBe(
      true,
    )
  })

  it('unlogs a set via the toggle, keeping weight/reps for editing', async () => {
    const { wrapper, unlogSetSpy } = await mountPage(detailWithMixedSets())

    const toggle = wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'Unlog set')!
    await toggle.trigger('click')
    await flushPromises()

    expect(unlogSetSpy).toHaveBeenCalledWith('exercise-1', 1)
    const weightInput = wrapper.findAll('input[placeholder="Weight"]')[0]!
    expect((weightInput.element as HTMLInputElement).value).toBe('100')
    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label') === 'Log set')).toBe(
      true,
    )
  })

  it('prompts before editing a locked field directly, and unlocks on confirm', async () => {
    const { wrapper, unlogSetSpy } = await mountPage(detailWithMixedSets())

    await wrapper.findAll('input[placeholder="Weight"]')[0]!.trigger('focus')
    await flushPromises()

    expect(body.text()).toContain('Edit logged set?')
    const confirmButton = body.findAll('button').find((b) => b.text() === 'Edit anyway')!
    await confirmButton.trigger('click')
    await flushPromises()

    expect(unlogSetSpy).toHaveBeenCalledWith('exercise-1', 1)
  })
})

describe('workout detail page — skip and unskip', () => {
  it('skips a pending set via the sheet', async () => {
    const { wrapper, skipSetSpy } = await mountPage(detailFor(false))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 1')!
    await setButton.trigger('click')

    const skipAction = body.findAll('button').find((b) => b.text() === 'Skip set')!
    await skipAction.trigger('click')
    await flushPromises()

    expect(skipSetSpy).toHaveBeenCalledWith('exercise-1', 1)
    expect(wrapper.text()).toContain('Skipped')
  })

  it('unskips a previously-skipped set, restoring the controls', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.sets[0]!.skippedAt = '2026-01-01T00:00:00Z'
    const { wrapper, unskipSetSpy } = await mountPage(detail)

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 1')!
    await setButton.trigger('click')

    const unskipAction = body.findAll('button').find((b) => b.text() === 'Unskip set')!
    await unskipAction.trigger('click')
    await flushPromises()

    expect(unskipSetSpy).toHaveBeenCalledWith('exercise-1', 1)
    expect(wrapper.text()).not.toContain('Skipped')
  })
})

describe('workout detail page — remove set', () => {
  it('removes the trailing unlogged set from this week only via the sheet', async () => {
    const { wrapper, removeSetSpy } = await mountPage(detailFor(false))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 2')!
    await setButton.trigger('click')

    const removeAction = body.findAll('button').find((b) => b.text() === 'Remove set')!
    await removeAction.trigger('click')
    await flushPromises()

    const weekOnlyAction = body
      .findAll('button')
      .find((b) => b.text() === 'Remove from this week only')!
    await weekOnlyAction.trigger('click')
    await flushPromises()

    expect(removeSetSpy).toHaveBeenCalledWith('exercise-1', 2, 'week')
    expect(wrapper.text()).not.toContain('Set 2')
  })

  it('removes the trailing unlogged set from this week and all following weeks via the sheet', async () => {
    const { wrapper, removeSetSpy } = await mountPage(detailFor(false))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 2')!
    await setButton.trigger('click')

    const removeAction = body.findAll('button').find((b) => b.text() === 'Remove set')!
    await removeAction.trigger('click')
    await flushPromises()

    const mesocycleAction = body
      .findAll('button')
      .find((b) => b.text() === 'Remove from this week and all following weeks')!
    await mesocycleAction.trigger('click')
    await flushPromises()

    expect(removeSetSpy).toHaveBeenCalledWith('exercise-1', 2, 'mesocycle')
    expect(wrapper.text()).not.toContain('Set 2')
  })

  it('does not offer "Remove set" for a non-trailing set', async () => {
    const { wrapper } = await mountPage(detailFor(false))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 1')!
    await setButton.trigger('click')

    expect(body.findAll('button').some((b) => b.text() === 'Remove set')).toBe(false)
  })

  it('does not offer "Remove set" for an already-logged trailing set', async () => {
    const { wrapper } = await mountPage(detailFor(true))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 2')!
    await setButton.trigger('click')

    expect(body.findAll('button').some((b) => b.text() === 'Remove set')).toBe(false)
  })
})

describe('workout detail page — myo-rep markers', () => {
  function repsValues(wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper']) {
    return wrapper
      .findAll('input[placeholder="Reps"]')
      .map((input) => (input.element as HTMLInputElement).value)
  }

  async function logFirstSet(wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper']) {
    await wrapper.findAll('input[placeholder="Weight"]')[0]!.setValue('35')
    await wrapper.findAll('input[placeholder="Reps"]')[0]!.setValue('16')
    await wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'Log set')!
      .trigger('click')
    await flushPromises()
  }

  it('fills an open match set with the reps of the set before it when that set is logged', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.sets[1]!.marker = 'myo_rep_match'
    const { wrapper } = await mountPage(detail)

    expect(repsValues(wrapper)[1]).toBe('')
    await logFirstSet(wrapper)

    expect(repsValues(wrapper)[1]).toBe('16')
  })

  it('replaces the estimate from last week, but not reps that the user typed', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.targetSets = 3
    detail.exercises[0]!.sets.push({ ...detail.exercises[0]!.sets[1]!, setNumber: 3 })
    detail.exercises[0]!.sets[1]!.marker = 'myo_rep_match'
    detail.exercises[0]!.sets[1]!.repsPrefill = 14
    detail.exercises[0]!.sets[2]!.marker = 'myo_rep_match'
    const { wrapper } = await mountPage(detail)

    expect(repsValues(wrapper)[1]).toBe('14')
    await wrapper.findAll('input[placeholder="Reps"]')[2]!.setValue('11')
    await logFirstSet(wrapper)

    expect(repsValues(wrapper)[1]).toBe('16')
    expect(repsValues(wrapper)[2]).toBe('11')
  })

  it('fills the reps when the user makes a set a match set after the first set is logged', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    await logFirstSet(wrapper)

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Set 2')!
      .trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Myo-rep match')!
      .trigger('click')
    await flushPromises()

    expect(repsValues(wrapper)[1]).toBe('16')
  })

  it('sets the Myo-rep marker, shows the M badge, and toggles it off when picked again', async () => {
    const { wrapper, setSetMarkerSpy } = await mountPage(detailFor(false))

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 1')!
    await setButton.trigger('click')

    const myoRepAction = body.findAll('button').find((b) => b.text() === 'Myo-rep')!
    await myoRepAction.trigger('click')
    await flushPromises()

    expect(setSetMarkerSpy).toHaveBeenCalledWith({
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
      setNumber: 1,
      marker: 'myo_rep',
    })
    expect(wrapper.findAll('span').some((s) => s.text() === 'M')).toBe(true)

    await setButton.trigger('click')
    const myoRepAgain = body.findAll('button').find((b) => b.text() === 'Myo-rep')!
    await myoRepAgain.trigger('click')
    await flushPromises()

    expect(setSetMarkerSpy).toHaveBeenLastCalledWith({
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
      setNumber: 1,
      marker: null,
    })
    expect(wrapper.findAll('span').some((s) => s.text() === 'M')).toBe(false)
  })

  it('switches from Myo-rep to Myo-rep match', async () => {
    const detail = detailFor(false)
    detail.exercises[0]!.sets[0]!.marker = 'myo_rep'
    const { wrapper, setSetMarkerSpy } = await mountPage(detail)

    const setButton = wrapper.findAll('button').find((b) => b.text() === 'Set 1')!
    await setButton.trigger('click')

    const myoRepMatchAction = body.findAll('button').find((b) => b.text() === 'Myo-rep match')!
    await myoRepMatchAction.trigger('click')
    await flushPromises()

    expect(setSetMarkerSpy).toHaveBeenCalledWith({
      mesocycleId: 'mesocycle-1',
      exerciseId: 'ex-bench',
      setNumber: 1,
      marker: 'myo_rep_match',
    })
  })
})

function bicepsDetail(overrides: Partial<WorkoutDetail> = {}): WorkoutDetail {
  const detail = detailFor(false)
  detail.weekNumber = 2
  detail.targetRir = 2
  const exercise = detail.exercises[0]!
  exercise.name = 'Curl'
  exercise.muscleGroup = 'biceps'
  exercise.targetSets = 1
  exercise.sets = exercise.sets.slice(0, 1)
  return { ...detail, ...overrides }
}

function choose(label: string) {
  return body
    .findAll('button')
    .find((b) => b.text().startsWith(label))!
    .trigger('click')
}

async function logFirstSet(wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper']) {
  await wrapper.findAll('input[placeholder="Weight"]')[0]!.setValue('20')
  await wrapper.findAll('input[placeholder="Reps"]')[0]!.setValue('10')
  const logButton = wrapper.findAll('button').find((b) => b.attributes('aria-label') === 'Log set')!
  await logButton.trigger('click')
  await flushPromises()
}

describe('workout detail page — feedback loop', () => {
  it('logs a set at the target RIR and tells the user', async () => {
    const { wrapper, logSetSpy } = await mountPage(bicepsDetail())
    expect(wrapper.text()).toContain('Target RIR 2')
    expect(wrapper.find('input[aria-label="Reps in reserve"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Stop with 2 reps in reserve. This set is logged as RIR 2.')

    await logFirstSet(wrapper)
    expect(logSetSpy).toHaveBeenCalledWith(expect.objectContaining({ rir: 2 }))
    expect(wrapper.text()).not.toContain('This set is logged as')
  })

  it('logs the RIR the user selects in the set sheet', async () => {
    const { wrapper, logSetSpy } = await mountPage(bicepsDetail())

    const changeButton = wrapper.findAll('button').find((b) => b.text() === 'Change RIR')!
    await changeButton.trigger('click')
    await body.find('button[aria-label="RIR 4"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('This set is logged as RIR 4.')
    await logFirstSet(wrapper)
    expect(logSetSpy).toHaveBeenCalledWith(expect.objectContaining({ rir: 4 }))
  })

  it('changes the RIR of a logged set from the set sheet', async () => {
    const { wrapper } = await mountPage(bicepsDetail())
    const updateSpy = vi
      .spyOn(useWorkoutsStore(), 'updateSetRir')
      .mockResolvedValue({ error: null })
    await logFirstSet(wrapper)

    const setButton = wrapper.findAll('button').find((b) => b.text().startsWith('Set 1'))!
    expect(setButton.text()).toContain('RIR 2')
    await setButton.trigger('click')
    await body.find('button[aria-label="RIR 0"]').trigger('click')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledWith(expect.any(String), 1, 0)
    expect(setButton.text()).toContain('RIR 0')
  })

  it('asks recovery, joint pain, pump and workload, then shows the plan change', async () => {
    const { wrapper, feedback } = await mountPage(bicepsDetail(), {
      previousMuscleGroups: ['biceps'],
    })
    const saveGroup = vi
      .spyOn(feedback, 'saveMuscleGroupFeedback')
      .mockResolvedValue({ error: null })
    const saveJoint = vi.spyOn(feedback, 'saveJointPain').mockResolvedValue({ error: null })
    const evaluate = vi.spyOn(feedback, 'evaluateMuscleGroup').mockResolvedValue({
      error: null,
      result: {
        decision: {
          exerciseActions: [],
          volume: { action: 'add_set', rowId: 'exercise-1', reason: 'progress_ready' },
          recoveryNote: false,
          deloadRecommended: false,
          groupTrend: 'stagnant',
        },
        adjustments: [
          {
            id: 'adj-1',
            mesocycleId: 'mesocycle-1',
            sourceWorkoutId: 'workout-1',
            dedupeKey: 'group:add_set',
            muscleGroup: 'biceps',
            action: 'add_set',
            sourceExerciseRowId: 'exercise-1',
            targetExerciseRowId: 'next-row',
            targetWeekNumber: 3,
            previousSets: 1,
            newSets: 2,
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
          },
        ],
      },
    })

    await logFirstSet(wrapper)

    expect(body.text()).toContain('How did your biceps recover since the last session?')
    await choose('Recovered early')
    expect(body.text()).toContain('Joint pain during Curl?')
    await choose('None')
    await choose('Moderate')
    await choose('Too easy')
    await flushPromises()

    expect(saveGroup).toHaveBeenCalledWith('workout-1', 'biceps', { recovery: 'recovered_early' })
    expect(saveGroup).toHaveBeenCalledWith('workout-1', 'biceps', { workload: 'too_easy' })
    expect(saveJoint).toHaveBeenCalledWith('exercise-1', 'none')
    expect(evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        muscleGroup: 'biceps',
        targetRir: 2,
        feedback: { recovery: 'recovered_early', pump: 'moderate', workload: 'too_easy' },
        exercises: [expect.objectContaining({ rowId: 'exercise-1', jointPain: 'none' })],
      }),
    )
    expect(body.text()).toContain('Curl: 1 → 2 sets')
  })

  it('does not ask recovery for the first session of a muscle group', async () => {
    const { wrapper } = await mountPage(bicepsDetail())
    await logFirstSet(wrapper)
    expect(body.text()).not.toContain('recover since the last session')
    expect(body.text()).toContain('Joint pain during Curl?')
  })

  it('asks only recovery and joint pain in a deload week, and changes no sets', async () => {
    const { wrapper, feedback } = await mountPage(bicepsDetail({ isDeload: true, targetRir: 8 }), {
      previousMuscleGroups: ['biceps'],
    })
    const evaluate = vi.spyOn(feedback, 'evaluateMuscleGroup')
    await logFirstSet(wrapper)

    expect(body.text()).toContain('How did your biceps recover since the last session?')
    await choose('Recovered early')
    await flushPromises()
    expect(body.text()).toContain('Joint pain during Curl?')
    await choose('None')
    await flushPromises()

    expect(body.text()).not.toContain('How was the biceps pump?')
    expect(body.text()).not.toContain('How hard was the biceps workload?')
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('shows the deload targets and logs a set at the minimum RIR', async () => {
    const detail = bicepsDetail({ isDeload: true, targetRir: 8 })
    Object.assign(detail.exercises[0]!.sets[0]!, {
      weightPrefill: 15,
      repsPrefill: 10,
      repsPlaceholder: 10,
    })
    const { wrapper, logSetSpy } = await mountPage(detail)

    expect(wrapper.text()).toContain('Week 2 · Deload · Target RIR 8+')
    expect(wrapper.find('section[aria-label="Deload week"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Stop with 8 or more reps in reserve.')

    const logButton = wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'Log set')!
    await logButton.trigger('click')
    await flushPromises()
    expect(logSetSpy).toHaveBeenCalledWith(
      expect.objectContaining({ weight: 15, reps: 10, rir: 8 }),
    )
  })

  it('shows an exercise with 0 sets in a deload week and adds an extra set locally', async () => {
    const detail = bicepsDetail({ isDeload: true, targetRir: 8 })
    detail.exercises[0]!.targetSets = 0
    detail.exercises[0]!.sets = []
    const { wrapper, addSetSpy } = await mountPage(detail)

    expect(wrapper.text()).toContain('0 sets this week.')
    expect(wrapper.findAll('input[placeholder="Weight"]')).toHaveLength(0)

    const addButton = wrapper.findAll('button').find((b) => b.text() === '+ Add set')!
    await addButton.trigger('click')
    await flushPromises()

    expect(addSetSpy).not.toHaveBeenCalled()
    expect(wrapper.findAll('input[placeholder="Weight"]')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('0 sets this week.')
  })

  it('does not show a deload banner in a training week', async () => {
    const { wrapper } = await mountPage(bicepsDetail())
    expect(wrapper.find('section[aria-label="Deload week"]').exists()).toBe(false)
  })

  it('evaluates with unknown answers when the sheet is closed early', async () => {
    const { wrapper, feedback } = await mountPage(bicepsDetail())
    const evaluate = vi
      .spyOn(feedback, 'evaluateMuscleGroup')
      .mockResolvedValue({ error: null, result: null })
    await logFirstSet(wrapper)

    await body.find('button[aria-label="Close"]').trigger('click')
    await flushPromises()

    expect(evaluate).toHaveBeenCalledWith(
      expect.objectContaining({ feedback: { recovery: null, pump: null, workload: null } }),
    )
    expect(wrapper.findAll('button').some((b) => b.text() === 'Rate')).toBe(true)
  })

  it('skips the remaining sets and recommends a swap after a lot of joint pain', async () => {
    const detail = bicepsDetail()
    const exercise = detail.exercises[0]!
    exercise.targetSets = 2
    exercise.sets = detailFor(false).exercises[0]!.sets.map((set) => ({
      ...set,
      rir: null,
      weightIncreased: false,
    }))
    const { wrapper, feedback, skipSetSpy } = await mountPage(detail)
    vi.spyOn(feedback, 'saveJointPain').mockResolvedValue({ error: null })
    vi.spyOn(feedback, 'saveMuscleGroupFeedback').mockResolvedValue({ error: null })
    vi.spyOn(feedback, 'evaluateMuscleGroup').mockResolvedValue({ error: null, result: null })

    await logFirstSet(wrapper)
    expect(body.text()).not.toContain('Joint pain during') // exercise not done yet

    await wrapper.find('button[aria-label="Exercise options"]').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Feedback and joint pain')!
      .trigger('click')
    await choose('A lot')
    await flushPromises()

    expect(skipSetSpy).toHaveBeenCalledWith('exercise-1', 2)
    // The exercise is done now, so the end-of-group questions follow.
    expect(body.text()).toContain('How was the biceps pump?')

    await body.find('button[aria-label="Close"]').trigger('click')
    await flushPromises()
    expect(body.text()).toContain('You reported a lot of joint pain on Curl')
  })

  it('shows an adjustment badge that explains, undoes and modifies the change', async () => {
    const adjustment = {
      id: 'adj-1',
      mesocycleId: 'mesocycle-1',
      sourceWorkoutId: 'workout-0',
      dedupeKey: 'group:add_set',
      muscleGroup: 'biceps' as const,
      action: 'add_set' as const,
      sourceExerciseRowId: 'old-row',
      targetExerciseRowId: 'exercise-1',
      targetWeekNumber: 2,
      previousSets: 1,
      newSets: 2,
      reasonCode: 'progress_ready' as const,
      feedbackSnapshot: {
        recovery: 'never_sore' as const,
        pump: 'low' as const,
        workload: 'too_easy' as const,
        jointPain: 'none' as const,
        trend: 'stagnant' as const,
        rirDelta: 0,
        exerciseName: 'Curl',
      },
      status: 'applied' as const,
    }
    const { wrapper, feedback } = await mountPage(bicepsDetail(), { adjustments: [adjustment] })
    const undo = vi.spyOn(feedback, 'undoAdjustment').mockResolvedValue({ error: null })

    const badge = wrapper.find('button[aria-label="Why +1 set"]')
    expect(badge.text()).toBe('+1 set')
    await badge.trigger('click')
    expect(body.text()).toContain('You recovered well and the workload was not too much.')

    await body
      .findAll('button')
      .find((b) => b.text() === 'Undo: back to 1 set')!
      .trigger('click')
    await flushPromises()
    expect(undo).toHaveBeenCalledWith(adjustment)
  })

  it('shows a deload recommendation that the user can dismiss', async () => {
    const { wrapper, feedback } = await mountPage(bicepsDetail(), {
      pendingDeload: {
        id: 'deload-1',
        mesocycleId: 'mesocycle-1',
        sourceWorkoutId: 'workout-0',
        dedupeKey: 'group:deload_recommended',
        muscleGroup: 'biceps',
        action: 'deload_recommended',
        sourceExerciseRowId: null,
        targetExerciseRowId: null,
        targetWeekNumber: null,
        previousSets: null,
        newSets: null,
        reasonCode: 'repeated_decrease',
        feedbackSnapshot: {
          recovery: null,
          pump: null,
          workload: null,
          jointPain: null,
          trend: 'decreasing',
          rirDelta: null,
          exerciseName: null,
        },
        status: 'applied',
      },
    })
    const resolve = vi.spyOn(feedback, 'resolveDeload').mockResolvedValue({ error: null })

    expect(wrapper.text()).toContain('Consider a deload')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Dismiss')!
      .trigger('click')
    await flushPromises()

    expect(resolve).toHaveBeenCalledWith('mesocycle-1', 'rejected')
    expect(wrapper.text()).not.toContain('Consider a deload')
  })

  it('evaluates again when a set is logged and every question is answered already', async () => {
    const detail = bicepsDetail()
    detail.exercises[0]!.jointPain = 'none'
    const { wrapper, feedback } = await mountPage(detail, {
      muscleGroups: {
        biceps: { recovery: 'recovered_early', pump: 'moderate', workload: 'too_easy' },
      },
    })
    const evaluate = vi
      .spyOn(feedback, 'evaluateMuscleGroup')
      .mockResolvedValue({ error: null, result: null })

    await logFirstSet(wrapper)

    expect(body.text()).not.toContain('Joint pain during')
    expect(evaluate).toHaveBeenCalledTimes(1)
  })

  it('opens the swap sheet when the pain answer saves after the questions were closed', async () => {
    const { wrapper, feedback } = await mountPage(bicepsDetail())
    let finishSave: (value: { error: null }) => void = () => {}
    vi.spyOn(feedback, 'saveJointPain').mockReturnValue(
      new Promise((resolve) => {
        finishSave = resolve
      }),
    )
    vi.spyOn(feedback, 'saveMuscleGroupFeedback').mockResolvedValue({ error: null })
    vi.spyOn(feedback, 'evaluateMuscleGroup').mockResolvedValue({ error: null, result: null })

    await logFirstSet(wrapper)
    await choose('A lot')
    await body.find('button[aria-label="Close"]').trigger('click')
    expect(body.text()).not.toContain('You reported a lot of joint pain on Curl')

    finishSave({ error: null })
    await flushPromises()
    expect(body.text()).toContain('You reported a lot of joint pain on Curl')
  })

  it('does not shorten a different mesocycle when the user starts a deload', async () => {
    const deload = {
      id: 'deload-1',
      mesocycleId: 'mesocycle-1',
      sourceWorkoutId: 'workout-0',
      dedupeKey: 'group:biceps:deload_recommended',
      muscleGroup: 'biceps' as const,
      action: 'deload_recommended' as const,
      sourceExerciseRowId: null,
      targetExerciseRowId: null,
      targetWeekNumber: null,
      previousSets: null,
      newSets: null,
      reasonCode: 'repeated_decrease' as const,
      feedbackSnapshot: {
        recovery: null,
        pump: null,
        workload: null,
        jointPain: null,
        trend: 'decreasing' as const,
        rirDelta: null,
        exerciseName: null,
      },
      status: 'applied' as const,
    }
    const { wrapper, workouts, feedback } = await mountPage(bicepsDetail(), {
      pendingDeload: deload,
    })
    workouts.activeMesocycle = { id: 'other-mesocycle', name: 'Other', clonedFromId: null }
    const lengthSpy = vi.spyOn(workouts, 'updateMesocycleLength')
    const resolve = vi.spyOn(feedback, 'resolveDeload').mockResolvedValue({ error: null })

    expect(wrapper.text()).toContain('Your performance decreased in 2 sessions in a row.')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Start deload next week')!
      .trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Start deload')!
      .trigger('click')
    await flushPromises()

    expect(lengthSpy).not.toHaveBeenCalled()
    expect(resolve).not.toHaveBeenCalled()
  })
})

describe('workout detail page — supersets', () => {
  function supersetDetail(): WorkoutDetail {
    const base = detailFor(false)
    const bench = { ...base.exercises[0]!, supersetGroup: 1 }
    const row = {
      ...base.exercises[0]!,
      id: 'exercise-2',
      exerciseId: 'ex-row',
      name: 'Cable Row',
      orderIndex: 1,
      supersetGroup: 1,
      sets: base.exercises[0]!.sets.map((set) => ({ ...set })),
    }
    const squat = {
      ...base.exercises[0]!,
      id: 'exercise-3',
      exerciseId: 'ex-squat',
      name: 'Squat',
      orderIndex: 2,
      sets: base.exercises[0]!.sets.map((set) => ({ ...set })),
    }
    return { ...base, exercises: [bench, row, squat] }
  }

  it('shows a superset in one card, with the sets in alternation', async () => {
    const { wrapper } = await mountPage(supersetDetail())

    const cards = wrapper.findAll('article')
    expect(cards).toHaveLength(2)

    const superset = cards[0]!
    expect(superset.attributes('aria-label')).toBe('Superset')
    expect(superset.text()).toContain('Bench Press')
    expect(superset.text()).toContain('Cable Row')
    expect(superset.text()).toContain('Round 1')
    expect(superset.text()).toContain('Round 2')

    const setLabels = superset
      .findAll('button')
      .map((button) => button.text())
      .filter((text) => /^[AB]\d$/.test(text))
    expect(setLabels).toEqual(['A1', 'B1', 'A2', 'B2'])

    // The exercise that is done alone keeps its usual layout.
    expect(cards[1]!.attributes('aria-label')).toBeUndefined()
    expect(cards[1]!.text()).toContain('Set 1')
    expect(cards[1]!.text()).not.toContain('Round')
  })

  it('logs each set of a superset for its own exercise', async () => {
    const { wrapper, logSetSpy } = await mountPage(supersetDetail())
    const superset = wrapper.findAll('article')[0]!

    // Row order in round 1: A1 (bench), then B1 (cable row).
    const weights = superset.findAll('input[placeholder="Weight"]')
    const reps = superset.findAll('input[placeholder="Reps"]')
    await weights[1]!.setValue('60')
    await reps[1]!.setValue('12')
    await superset.findAll('button[aria-label="Log set"]')[1]!.trigger('click')
    await flushPromises()

    expect(logSetSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        mesocycleWorkoutExerciseId: 'exercise-2',
        setNumber: 1,
        weight: 60,
        reps: 12,
      }),
    )
  })

  it('adds a set to each exercise of the superset with "+ Add round"', async () => {
    const { wrapper, addSetSpy } = await mountPage(supersetDetail())
    const superset = wrapper.findAll('article')[0]!

    await superset
      .findAll('button')
      .find((button) => button.text() === '+ Add round')!
      .trigger('click')
    await flushPromises()

    expect(addSetSpy.mock.calls.map((call) => call[0])).toEqual(['exercise-1', 'exercise-2'])
    expect(superset.text()).toContain('Round 3')
  })
})

describe('workout detail page — add and remove an exercise', () => {
  const TEMPLATE: MesocycleTemplate = {
    id: 'template-1',
    name: 'Coach block',
    description: null,
    source_mesocycle_id: null,
    created_by: 'coach-1',
  }

  function twoExercises(): WorkoutDetail {
    const detail = detailFor(false)
    detail.exercises.push({
      ...detailFor(false).exercises[0]!,
      id: 'exercise-2',
      exerciseId: 'ex-row',
      name: 'Cable Row',
      orderIndex: 1,
    })
    return detail
  }

  function bodyButton(text: string) {
    return body.findAll('button').find((button) => button.text() === text)!
  }

  async function addSquat(wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper']) {
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '+ Add exercise')!
      .trigger('click')
    await bodyButton('Select exercise').trigger('click')
    await bodyButton('Squat').trigger('click')
    await bodyButton('Add to workout').trigger('click')
    await flushPromises()
  }

  it('adds an exercise after the last one and keeps the typed values', async () => {
    const { wrapper, editMesocycleSpy } = await mountPage(detailFor(false))
    await wrapper.find('input[placeholder="Weight"]').setValue('42')

    await addSquat(wrapper)

    expect(editMesocycleSpy).toHaveBeenCalledWith({
      mesocycleId: 'mesocycle-1',
      edits: [{ op: 'add', day: 1, exercise_id: 'ex-squat', sets: 2, after: 'ex-bench' }],
      workoutId: 'workout-1',
      scope: 'workout_and_later',
    })
    expect(wrapper.find<HTMLInputElement>('input[placeholder="Weight"]').element.value).toBe('42')
    expect(body.text()).not.toContain('Send to others?')
  })

  it('offers the coach to send the added exercise to others', async () => {
    const { wrapper, findTemplateSpy } = await mountPage({
      ...detailFor(false),
      templateId: 'template-1',
    })
    findTemplateSpy.mockResolvedValue(TEMPLATE)

    await addSquat(wrapper)

    expect(findTemplateSpy).toHaveBeenCalledWith('template-1')
    expect(wrapper.findComponent(PushEditsSheet).props()).toMatchObject({
      open: true,
      savedMesocycleId: 'mesocycle-1',
      edits: [{ op: 'add', exercise_id: 'ex-squat' }],
    })
  })

  it('shows the error in the sheet when the exercise cannot be added', async () => {
    const { wrapper, editMesocycleSpy } = await mountPage(detailFor(false))
    editMesocycleSpy.mockResolvedValue({ result: null, error: new Error('No connection') })

    await addSquat(wrapper)

    expect(body.text()).toContain('No connection')
    expect(bodyButton('Add to workout').exists()).toBe(true)
  })

  it('removes an exercise from this week only, without a push', async () => {
    const { wrapper, editMesocycleSpy, findTemplateSpy } = await mountPage(twoExercises())

    await wrapper.findAll('[aria-label="Exercise options"]')[1]!.trigger('click')
    await bodyButton('Remove exercise').trigger('click')
    await bodyButton('Remove from this week only').trigger('click')
    await flushPromises()

    expect(editMesocycleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        edits: [{ op: 'remove', day: 1, exercise_id: 'ex-row', occurrence: 1 }],
        scope: 'workout',
      }),
    )
    expect(findTemplateSpy).not.toHaveBeenCalled()
  })

  it('does not offer to remove the only exercise', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    await wrapper.find('[aria-label="Exercise options"]').trigger('click')

    expect(bodyButton('Swap exercise').exists()).toBe(true)
    expect(bodyButton('Remove exercise')).toBeUndefined()
  })

  it('does not offer to add an exercise to a completed workout', async () => {
    const { wrapper } = await mountPage(detailFor(true))
    expect(wrapper.text()).not.toContain('+ Add exercise')
  })
})

describe('workout detail page — inactive mesocycle', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function comeBackToTheApp() {
    const state = vi.spyOn(document, 'visibilityState', 'get')
    state.mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    return flushPromises().then(() => {
      state.mockReturnValue('visible')
      document.dispatchEvent(new Event('visibilitychange'))
      return flushPromises()
    })
  }

  it('opens the current workout when the URL is of an inactive mesocycle', async () => {
    const { wrapper, router } = await mountPage({
      ...detailWithMixedSets(),
      mesocycleActive: false,
    })

    expect(router.currentRoute.value.name).toBe('/')
    expect(wrapper.find('[aria-label="Inactive mesocycle"]').exists()).toBe(false)
  })

  it('shows the workout as read-only', async () => {
    const { wrapper, workouts } = await mountPage(detailWithMixedSets())
    vi.spyOn(workouts, 'isMesocycleActive').mockResolvedValue(false)
    await comeBackToTheApp()

    expect(wrapper.find('[aria-label="Inactive mesocycle"]').text()).toContain('Block A')
    expect(wrapper.text()).toContain('100 × 8')
    expect(wrapper.text()).toContain('Not logged')
    expect(wrapper.text()).not.toContain('+ Add')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Log set"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Exercise options"]').exists()).toBe(false)
    expect(wrapper.find('[title="Set options"]').attributes('disabled')).toBeDefined()
  })

  it('shows no notice in the active mesocycle', async () => {
    const { wrapper } = await mountPage(detailFor(false))
    expect(wrapper.find('[aria-label="Inactive mesocycle"]').exists()).toBe(false)
  })

  it('does not offer the next workout of a different mesocycle', async () => {
    const { wrapper, workouts } = await mountPage(detailWithMixedSets())
    workouts.activeMesocycle = { id: 'mesocycle-2', name: 'Block A copy', clonedFromId: null }
    const structureSpy = vi.spyOn(workouts, 'fetchActiveMesocycleStructure').mockResolvedValue()

    await wrapper.findAll('input[placeholder="Weight"]')[1]!.setValue('100')
    await wrapper.findAll('input[type="number"]')[1]!.setValue('8')
    await wrapper.find('[aria-label="Log set"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Workout complete')
    expect(wrapper.text()).not.toContain('Next workout')
    expect(wrapper.find('[aria-label="Inactive mesocycle"]').exists()).toBe(true)
    expect(structureSpy).not.toHaveBeenCalled()
  })

  it('becomes read-only when the mesocycle was replaced while the app was hidden', async () => {
    const { wrapper, workouts } = await mountPage(detailFor(false))
    const activeSpy = vi.spyOn(workouts, 'isMesocycleActive').mockResolvedValue(false)

    await comeBackToTheApp()

    expect(activeSpy).toHaveBeenCalledWith('mesocycle-1')
    expect(wrapper.find('[aria-label="Inactive mesocycle"]').exists()).toBe(true)
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('stays open for logs when the check gets no answer', async () => {
    const { wrapper, workouts } = await mountPage(detailFor(false))
    vi.spyOn(workouts, 'isMesocycleActive').mockResolvedValue(null)

    await comeBackToTheApp()

    expect(wrapper.find('[aria-label="Inactive mesocycle"]').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(true)
  })
})
