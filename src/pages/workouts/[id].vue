<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { refDebounced, useDocumentVisibility } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useWorkoutsStore } from '@/stores/workouts'
import type { ExerciseDetail, SetMarker, SetViewModel, WorkoutDetail } from '@/stores/workouts'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import AppProgressBar from '@/components/AppProgressBar.vue'
import WorkoutSkeleton from '@/components/WorkoutSkeleton.vue'
import WorkoutSwitcherSheet from '@/components/WorkoutSwitcherSheet.vue'
import MesocycleActionsSheet from '@/components/MesocycleActionsSheet.vue'
import ExerciseNoteSheet from '@/components/ExerciseNoteSheet.vue'
import ExerciseHistorySheet from '@/components/ExerciseHistorySheet.vue'
import ExerciseActionsSheet from '@/components/ExerciseActionsSheet.vue'
import ExerciseSwapSheet from '@/components/ExerciseSwapSheet.vue'
import SetActionsSheet from '@/components/SetActionsSheet.vue'
import RemoveSetScopeSheet from '@/components/RemoveSetScopeSheet.vue'
import FeedbackSheet from '@/components/FeedbackSheet.vue'
import AdjustmentSheet from '@/components/AdjustmentSheet.vue'
import AppBadge from '@/components/AppBadge.vue'
import AddToWorkoutSheet, { type AddScope } from '@/components/AddToWorkoutSheet.vue'
import RemoveExerciseSheet from '@/components/RemoveExerciseSheet.vue'
import CoachUpdateSheet from '@/components/CoachUpdateSheet.vue'
import PushEditsSheet from '@/components/PushEditsSheet.vue'
import { useMesocyclesStore, type MesocycleTemplate } from '@/stores/mesocycles'
import type { PlanEdit } from '@/utils/planEdits'
import { useFeedbackStore, type Adjustment } from '@/stores/feedback'
import { useWorkoutFeedback } from '@/composables/useWorkoutFeedback'
import { REASON_TEXT } from '@/utils/progression/labels'
import { DELOAD_CONFIG } from '@/utils/progression/deload'
import { parseDecimalInput } from '@/utils/number'
import { matchTargetReps } from '@/utils/myoRepMatch'
import { buildExerciseBlocks, supersetLetter } from '@/utils/supersets'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import {
  checkReps,
  formatRepRange,
  resolveRepRange,
  type RepAlert,
  type RepRange,
} from '@/utils/repGuidelines'

const route = useRoute('/workouts/[id]')
const router = useRouter()
const workouts = useWorkoutsStore()
const mesocycles = useMesocyclesStore()

const detail = ref<WorkoutDetail | null>(null)
const loading = ref(true)
/**
 * The workout of this route, or null while the page still has a different one.
 * The header and the progress show it before the rest of the data comes.
 */
const openWorkout = computed(() => (detail.value?.id === route.params.id ? detail.value : null))
/** The cards that replaced the skeleton. They are in position, so they do not rise in. */
const settledBlockKeys = ref(new Set<string>())
/** The workout is in a mesocycle that the user ended or replaced. */
const readOnly = computed(() => detail.value !== null && !detail.value.mesocycleActive)
const switcherOpen = ref(false)
const actionsSheetOpen = ref(false)
const noteSheetOpen = ref(false)
const activeNoteExercise = ref<ExerciseDetail | null>(null)
const historySheetOpen = ref(false)
const activeHistoryExercise = ref<ExerciseDetail | null>(null)
const exerciseActionsOpen = ref(false)
const swapSheetOpen = ref(false)
const actionsSheetExercise = ref<ExerciseDetail | null>(null)
const draft = reactive<Record<string, { weight: string; reps: string; rir: string }>>({})
const feedbackStore = useFeedbackStore()
const repGuidelines = useRepGuidelinesStore()
const repRangeSheetOpen = ref(false)
const repRangeExercise = ref<ExerciseDetail | null>(null)
// The reps field the user types in. Its alert waits until the field loses focus,
// so "12" does not show a "below the range" alert after the "1".
const focusedRepsKey = ref<string | null>(null)

// Set when the user reports a lot of joint pain: the swap sheet opens with a
// recommendation once the feedback sheet closes.
const swapRecommendation = ref<string | null>(null)
const openSwapAfterFeedback = ref(false)

const feedback = useWorkoutFeedback(detail, {
  async onJointPainALot(exercise) {
    await skipRemainingSets(exercise)
    // The deload is the last week: there are no later weeks to swap for.
    if (detail.value?.isDeload) return
    actionsSheetExercise.value = exercise
    swapRecommendation.value = `You reported a lot of joint pain on ${exercise.name}. The remaining sets are skipped. Pick a replacement for the later weeks.`
    // The save can finish after the user closed the questions: then there is
    // no close event left to wait for, so open the swap sheet now.
    if (feedback.sheet.open) openSwapAfterFeedback.value = true
    else swapSheetOpen.value = true
  },
})

watch(
  () => feedback.sheet.open,
  (isOpen) => {
    if (!isOpen && openSwapAfterFeedback.value) {
      openSwapAfterFeedback.value = false
      swapSheetOpen.value = true
    }
  },
)

const adjustmentSheetOpen = ref(false)
const activeAdjustment = ref<{ adjustment: Adjustment; exerciseName: string } | null>(null)
const deloadConfirmOpen = ref(false)

const setActionsOpen = ref(false)
const removeScopeOpen = ref(false)
const setActionsTarget = ref<{ exercise: ExerciseDetail; setNumber: number } | null>(null)
const setActionsCurrentSet = computed(
  () =>
    setActionsTarget.value?.exercise.sets.find(
      (s) => s.setNumber === setActionsTarget.value!.setNumber,
    ) ?? null,
)

const editConfirmOpen = ref(false)
const editConfirmTarget = ref<{
  exercise: ExerciseDetail
  set: SetViewModel
  field: HTMLInputElement
} | null>(null)

interface FirstSetWeightSnapshot {
  exerciseId: string
  weight: string
}

// Captures the first set's weight on every keystroke. refDebounced settles ~400ms
// after typing pauses so a multi-digit weight (e.g. "200") propagates to the other
// sets once, with its final value — not once per keystroke with each partial digit.
const firstSetWeightDraft = ref<FirstSetWeightSnapshot | null>(null)
const firstSetWeightDraftDebounced = refDebounced(firstSetWeightDraft, 400)

const progress = computed(() => {
  const sets = detail.value?.exercises.flatMap((exercise) => exercise.sets) ?? []
  return {
    done: sets.filter((set) => set.completedAt !== null || set.skippedAt !== null).length,
    total: sets.length,
  }
})

// Supersets and exercises done alone, in workout order.
const blocks = computed(() =>
  buildExerciseBlocks<SetViewModel, ExerciseDetail>(detail.value?.exercises ?? []),
)

const nextWorkoutId = ref<string | null>(null)
const mesocycleComplete = ref(false)

const deloadFacts = [
  {
    label: 'Weight',
    value: `${Math.round(DELOAD_CONFIG.weightFraction * 100)}%`,
    detail: 'of last week',
  },
  {
    label: 'Reps',
    value: `${Math.round(DELOAD_CONFIG.minRepsFraction * 100)}–100%`,
    detail: 'of last week',
  },
  {
    label: 'Sets',
    value: String(DELOAD_CONFIG.setsPerMuscleGroup),
    detail: 'per muscle group',
  },
]

function draftKey(exerciseId: string, setNumber: number) {
  return `${exerciseId}:${setNumber}`
}

/**
 * The reps that the app wrote into the field of an open match set. A different
 * value in the field is from the user: the app does not replace it.
 */
const autoMatchReps: Record<string, string> = {}

/** Writes the reps of the nearest set before it into each open match set of the exercise. */
function fillMatchReps(exercise: ExerciseDetail) {
  if (detail.value?.isDeload) return
  for (const set of exercise.sets) {
    if (set.marker !== 'myo_rep_match' || set.completedAt !== null || set.skippedAt !== null) {
      continue
    }
    const target = matchTargetReps(exercise.sets, set.setNumber)
    const key = draftKey(exercise.id, set.setNumber)
    const entry = draft[key]
    if (target === null || !entry) continue
    // v-model on a number input gives a number once the user types.
    const current = String(entry.reps)
    if (current !== '' && current !== autoMatchReps[key]) continue
    entry.reps = String(target)
    autoMatchReps[key] = entry.reps
  }
}

function seedDraft(loadedDetail: WorkoutDetail) {
  for (const exercise of loadedDetail.exercises) {
    for (const set of exercise.sets) {
      if (set.marker === 'myo_rep_match' && set.reps === null && set.repsPrefill !== null) {
        autoMatchReps[draftKey(exercise.id, set.setNumber)] = String(set.repsPrefill)
      }
      draft[draftKey(exercise.id, set.setNumber)] = {
        weight: (set.weight ?? set.weightPrefill ?? '').toString(),
        reps: (set.reps ?? set.repsPrefill ?? '').toString(),
        rir: (set.rir ?? '').toString(),
      }
    }
  }
}

async function refreshCompletionState(workoutId: string) {
  if (readOnly.value) return
  if (!workouts.activeMesocycle) await workouts.fetchActiveMesocycle()
  // The user can start a different mesocycle while this page is open. The next
  // workout of that mesocycle does not follow this one.
  if (
    detail.value &&
    workouts.activeMesocycle &&
    workouts.activeMesocycle.id !== detail.value.mesocycleId
  ) {
    detail.value.mesocycleActive = false
    return
  }
  if (workouts.activeMesocycle) await workouts.fetchActiveMesocycleStructure()

  const current = workouts.currentWorkout
  if (current.mesocycleComplete) {
    mesocycleComplete.value = true
  } else if (current.workoutId && current.workoutId !== workoutId) {
    nextWorkoutId.value = current.workoutId
  }
}

/**
 * Loads the workout. `quiet` keeps the typed values. The skeleton shows only when
 * a different workout opens: a reload of the same workout keeps the page.
 */
async function load({ quiet = false } = {}) {
  const typed = quiet ? { ...draft } : {}
  if (detail.value?.id !== route.params.id) loading.value = true
  nextWorkoutId.value = null
  mesocycleComplete.value = false
  firstSetWeightDraft.value = null // cancel any pending cross-fill from before this reload

  detail.value = await workouts.fetchWorkoutDetail(route.params.id as string)
  // A restored browser tab can open the URL of a workout in a mesocycle that the
  // user ended or replaced. The home page opens the current workout.
  if (loading.value && detail.value && !detail.value.mesocycleActive) {
    router.replace({ name: '/' })
    return
  }
  // New progression rules: evaluate the current week again, one time for each
  // mesocycle. The set counts of this workout can change.
  if (detail.value && (await feedbackStore.reevaluateOnce(detail.value.mesocycleId))) {
    detail.value = await workouts.fetchWorkoutDetail(route.params.id as string)
  }
  if (detail.value) {
    seedDraft(detail.value)
    for (const exercise of detail.value.exercises) {
      for (const set of exercise.sets) {
        const key = draftKey(exercise.id, set.setNumber)
        if (set.completedAt === null && typed[key]) draft[key] = typed[key]
      }
    }
  }
  await Promise.all([feedback.load(), loadRepGuidelines()])

  if (detail.value?.complete) {
    await refreshCompletionState(detail.value.id)
  }

  if (loading.value) settledBlockKeys.value = new Set(blocks.value.map((block) => block.key))
  loading.value = false
}

onMounted(() => load())

// A phone can keep this page open for days. The user can start a different
// mesocycle in that time, so check again when the app comes back to the screen.
const visibility = useDocumentVisibility()
watch(visibility, async (state) => {
  const current = detail.value
  if (state !== 'visible' || !current) return
  const active = await workouts.isMesocycleActive(current.mesocycleId)
  if (active === null) return
  current.mesocycleActive = active
  if (active) return
  nextWorkoutId.value = null
  mesocycleComplete.value = false
  setActionsOpen.value = false
  exerciseActionsOpen.value = false
})

watch(
  () => route.params.id,
  () => load(),
)

watch(firstSetWeightDraftDebounced, (snapshot) => {
  if (!snapshot) return

  const exercise = detail.value?.exercises.find((e) => e.id === snapshot.exerciseId)
  const firstSet = exercise?.sets[0]
  if (!exercise || !firstSet) return

  // Staleness guard: bail if load() reseeded draft since this snapshot was
  // captured (route change, or a logSet()-triggered reload).
  const liveWeight = draft[draftKey(exercise.id, firstSet.setNumber)]?.weight
  if (liveWeight !== snapshot.weight) return

  for (const set of exercise.sets.slice(1)) {
    const entry = draft[draftKey(exercise.id, set.setNumber)]
    if (entry && !entry.weight) {
      entry.weight = snapshot.weight
    }
  }
})

async function loadRepGuidelines() {
  if (!detail.value) return
  const exerciseIds = [...new Set(detail.value.exercises.map((exercise) => exercise.exerciseId))]
  await Promise.all([
    repGuidelines.fetchGlobal(),
    repGuidelines.fetchExerciseRanges(detail.value.mesocycleId, exerciseIds),
  ])
}

/** The range of the exercise in this mesocycle, or the global range. */
function repRangeFor(exercise: ExerciseDetail) {
  return resolveRepRange(
    repGuidelines.exerciseRanges[exercise.exerciseId],
    repGuidelines.globalRange,
  )
}

/** The alert for a set with reps out of the range. Null: no alert. */
function repAlertFor(exercise: ExerciseDetail, set: SetViewModel): RepAlert | null {
  // Deload reps come from the week before, not from the rep range.
  if (set.skippedAt !== null || detail.value?.isDeload) return null

  let reps: number | null = set.reps
  if (set.completedAt === null) {
    const key = draftKey(exercise.id, set.setNumber)
    if (focusedRepsKey.value === key) return null
    const text = String(draft[key]?.reps ?? '').trim()
    reps = text === '' ? null : Number(text)
  }
  return checkReps(reps, repRangeFor(exercise).range, set.marker)
}

function onRepsFocus(event: FocusEvent, exercise: ExerciseDetail, set: SetViewModel) {
  if (set.completedAt === null) focusedRepsKey.value = draftKey(exercise.id, set.setNumber)
  onLockedFocus(event, exercise, set)
}

function onRepsBlur(exercise: ExerciseDetail, set: SetViewModel) {
  if (focusedRepsKey.value === draftKey(exercise.id, set.setNumber)) focusedRepsKey.value = null
}

function openRepRange(exercise: ExerciseDetail) {
  repRangeExercise.value = exercise
  repRangeSheetOpen.value = true
}

async function onSaveRepRange(range: RepRange) {
  const exercise = repRangeExercise.value
  if (!exercise || !detail.value) return
  await repGuidelines.saveExerciseRange({
    mesocycleId: detail.value.mesocycleId,
    exerciseId: exercise.exerciseId,
    range,
  })
}

async function onResetRepRange() {
  const exercise = repRangeExercise.value
  if (!exercise || !detail.value) return
  await repGuidelines.clearExerciseRange({
    mesocycleId: detail.value.mesocycleId,
    exerciseId: exercise.exerciseId,
  })
}

function goToNextWorkout() {
  if (nextWorkoutId.value) {
    router.push({ name: '/workouts/[id]', params: { id: nextWorkoutId.value } })
  }
}

function onFirstSetWeightInput(exercise: ExerciseDetail) {
  const firstSet = exercise.sets[0]
  if (!firstSet) return

  const weight = draft[draftKey(exercise.id, firstSet.setNumber)]?.weight
  firstSetWeightDraft.value = weight ? { exerciseId: exercise.id, weight } : null
}

function canLog(exerciseId: string, setNumber: number) {
  const entry = draft[draftKey(exerciseId, setNumber)]
  if (!entry?.weight || !entry?.reps) return false
  return !Number.isNaN(parseDecimalInput(entry.weight))
}

function isExerciseFullyLogged(exercise: ExerciseDetail) {
  return (
    exercise.sets.filter((set) => set.completedAt !== null || set.skippedAt !== null).length >=
    exercise.targetSets
  )
}

async function logSet(exerciseId: string, setNumber: number) {
  if (readOnly.value) return
  const entry = draft[draftKey(exerciseId, setNumber)]
  if (!entry?.weight || !entry.reps) return

  const weight = parseDecimalInput(entry.weight)
  const reps = Number(entry.reps)
  if (Number.isNaN(weight) || Number.isNaN(reps)) return
  // No manual value: the app assumes the user trained at the target RIR.
  const rir = parseRir(entry.rir) ?? detail.value?.targetRir ?? null

  const { error } = await workouts.logSet({
    mesocycleWorkoutExerciseId: exerciseId,
    setNumber,
    weight,
    reps,
    rir,
  })
  if (error || !detail.value) return

  const exercise = detail.value.exercises.find((e) => e.id === exerciseId)
  const set = exercise?.sets.find((s) => s.setNumber === setNumber)
  if (!exercise || !set) return
  const firstLogged = muscleGroupLoggedCount(exercise) === 0

  // Update just this set locally instead of a full load() — a full reload would
  // reseed every draft field from the server, wiping out typed-but-not-yet-logged
  // weights on other sets (they'd fall back to weightPrefill or clear entirely).
  set.weight = weight
  set.reps = reps
  set.rir = rir
  set.completedAt = new Date().toISOString()
  fillMatchReps(exercise)

  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
  feedback.onSetResolved(exercise, firstLogged)
  if (detail.value.complete) await refreshCompletionState(detail.value.id)
}

/** Empty means "not recorded". Values are clamped to 0–10, like the database check. */
// v-model on a number input gives a number once the user types.
function parseRir(value: string | number): number | null {
  const text = String(value).trim()
  if (text === '') return null
  const parsed = Math.round(Number(text))
  if (Number.isNaN(parsed)) return null
  return Math.min(10, Math.max(0, parsed))
}

/** The recorded RIR of a logged set, or the RIR an open set gets when it is logged. */
function effectiveRir(exercise: ExerciseDetail, set: SetViewModel): number | null {
  if (set.skippedAt !== null) return null
  if (set.completedAt !== null) return set.rir
  const entry = draft[draftKey(exercise.id, set.setNumber)]
  return (entry ? parseRir(entry.rir) : null) ?? detail.value?.targetRir ?? null
}

/** The first open set of the workout. The RIR hint shows below it. */
const nextOpenSet = computed(() => {
  if (!detail.value || detail.value.complete || readOnly.value) return null
  // Same order as on the screen: a superset alternates its exercises by round.
  for (const block of blocks.value) {
    for (const round of block.rounds) {
      const row = round.rows.find((r) => r.set.completedAt === null && r.set.skippedAt === null)
      if (row) return { exerciseId: row.exercise.id, setNumber: row.set.setNumber }
    }
  }
  return null
})

function isNextOpenSet(exercise: ExerciseDetail, set: SetViewModel) {
  const next = nextOpenSet.value
  return next?.exerciseId === exercise.id && next.setNumber === set.setNumber
}

async function onSetRir(value: number) {
  const target = setActionsTarget.value
  const set = setActionsCurrentSet.value
  if (!target || !set) return

  const entry = draft[draftKey(target.exercise.id, set.setNumber)]
  if (set.completedAt === null) {
    if (entry) entry.rir = String(value)
    return
  }

  const { error } = await workouts.updateSetRir(target.exercise.id, set.setNumber, value)
  if (error) return
  set.rir = value
  if (entry) entry.rir = String(value)
  // RIR is an input of the progression rules: evaluate the muscle group again.
  feedback.onSetResolved(target.exercise, false)
}

function muscleGroupLoggedCount(exercise: ExerciseDetail) {
  if (!detail.value || !exercise.muscleGroup) return 0
  return detail.value.exercises
    .filter((item) => item.muscleGroup === exercise.muscleGroup)
    .flatMap((item) => item.sets)
    .filter((set) => set.completedAt !== null).length
}

async function skipRemainingSets(exercise: ExerciseDetail) {
  for (const set of exercise.sets) {
    if (set.completedAt !== null || set.skippedAt !== null) continue
    const { error } = await workouts.skipSet(exercise.id, set.setNumber)
    if (error) continue
    set.skippedAt = new Date().toISOString()
    set.weight = null
    set.reps = null
  }
  if (!detail.value) return
  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
  if (detail.value.complete) await refreshCompletionState(detail.value.id)
}

function adjustmentLabel(adjustment: Adjustment) {
  const delta = (adjustment.newSets ?? 0) - (adjustment.previousSets ?? 0)
  const count = Math.abs(delta)
  return `${delta >= 0 ? '+' : '−'}${count} ${count === 1 ? 'set' : 'sets'}`
}

function openAdjustment(exercise: ExerciseDetail, adjustment: Adjustment) {
  activeAdjustment.value = { adjustment, exerciseName: exercise.name }
  adjustmentSheetOpen.value = true
}

async function onUndoAdjustment() {
  const target = activeAdjustment.value
  if (!target) return
  const { error } = await feedbackStore.undoAdjustment(target.adjustment)
  if (!error) await load()
}

async function onModifyAdjustment(sets: number) {
  const target = activeAdjustment.value
  if (!target) return
  const { error } = await feedbackStore.modifyAdjustment(target.adjustment, sets)
  if (!error) await load()
}

async function startDeload() {
  deloadConfirmOpen.value = false
  const recommendation = feedback.state.pendingDeload
  if (!recommendation || !detail.value) return

  if (!workouts.activeMesocycle) await workouts.fetchActiveMesocycle()
  // updateMesocycleLength changes the active mesocycle. Never shorten it from
  // a workout that belongs to a different mesocycle.
  if (workouts.activeMesocycle?.id !== detail.value.mesocycleId) return
  await workouts.fetchActiveMesocycleStructure()
  const newWeekCount = detail.value.weekNumber + 1
  if (workouts.structure.length > newWeekCount) {
    const { error } = await workouts.updateMesocycleLength(newWeekCount)
    if (error) return
  }

  const { error } = await feedbackStore.resolveDeload(recommendation.mesocycleId, 'accepted')
  if (!error) feedback.state.pendingDeload = null
}

async function dismissDeload() {
  const recommendation = feedback.state.pendingDeload
  if (!recommendation) return
  const { error } = await feedbackStore.resolveDeload(recommendation.mesocycleId, 'rejected')
  if (!error) feedback.state.pendingDeload = null
}

async function addSet(exercise: ExerciseDetail) {
  // The set counts of a deload week are calculated, not stored. An added set
  // is an extra set: it stays when the user logs it.
  const { targetSets, error } = detail.value?.isDeload
    ? { targetSets: exercise.targetSets + 1, error: null }
    : await workouts.addSet(exercise.id, exercise.targetSets)
  if (error || targetSets === null) return

  const newSetNumber = exercise.sets.reduce((max, set) => Math.max(max, set.setNumber), 0) + 1

  exercise.targetSets = targetSets
  exercise.sets.push({
    setNumber: newSetNumber,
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
  })
  draft[draftKey(exercise.id, newSetNumber)] = { weight: '', reps: '', rir: '' }
}

/** Adds one set to each exercise of a superset. */
async function addRound(exercises: ExerciseDetail[]) {
  for (const exercise of exercises) await addSet(exercise)
}

async function onUnlog(exercise: ExerciseDetail, set: SetViewModel) {
  const { error } = await workouts.unlogSet(exercise.id, set.setNumber)
  if (error || !detail.value) return

  set.completedAt = null
  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
}

function onLockedFocus(event: FocusEvent, exercise: ExerciseDetail, set: SetViewModel) {
  if (set.completedAt === null) return

  const field = event.target as HTMLInputElement
  field.blur()
  editConfirmTarget.value = { exercise, set, field }
  editConfirmOpen.value = true
}

async function confirmEditLoggedSet() {
  const target = editConfirmTarget.value
  editConfirmOpen.value = false
  if (!target) return

  await onUnlog(target.exercise, target.set)
  await nextTick()
  target.field.focus()
}

function openSetActions(exercise: ExerciseDetail, setNumber: number) {
  setActionsTarget.value = { exercise, setNumber }
  setActionsOpen.value = true
}

async function onSkipSet() {
  const target = setActionsTarget.value
  const set = setActionsCurrentSet.value
  if (!target || !set || !detail.value) return

  const { error } = await workouts.skipSet(target.exercise.id, set.setNumber)
  if (error) return

  set.skippedAt = new Date().toISOString()
  set.weight = null
  set.reps = null
  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
  feedback.onSetResolved(target.exercise, false)
  if (detail.value.complete) await refreshCompletionState(detail.value.id)
}

async function onUnskipSet() {
  const target = setActionsTarget.value
  const set = setActionsCurrentSet.value
  if (!target || !set || !detail.value) return

  const { error } = await workouts.unskipSet(target.exercise.id, set.setNumber)
  if (error) return

  set.skippedAt = null
  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
}

function onChooseRemove() {
  // The deload is the last week: there are no later weeks to choose.
  if (detail.value?.isDeload) void onRemoveSet('week')
  else removeScopeOpen.value = true
}

async function onRemoveSet(scope: 'week' | 'mesocycle') {
  const target = setActionsTarget.value
  if (!target || !detail.value) return

  const { exercise, setNumber } = target
  const { targetSets, error } = await workouts.removeSet(exercise.id, exercise.targetSets, scope)
  if (error || targetSets === null) return

  exercise.targetSets = targetSets
  exercise.sets = exercise.sets.filter((s) => s.setNumber !== setNumber)
  delete draft[draftKey(exercise.id, setNumber)]
  detail.value.complete = detail.value.exercises.every(isExerciseFullyLogged)
}

async function onSetMarker(marker: SetMarker | null) {
  const target = setActionsTarget.value
  const set = setActionsCurrentSet.value
  if (!target || !set || !detail.value) return

  const nextMarker = set.marker === marker ? null : marker
  const { error } = await workouts.setSetMarker({
    mesocycleId: detail.value.mesocycleId,
    exerciseId: target.exercise.exerciseId,
    setNumber: set.setNumber,
    marker: nextMarker,
  })
  if (error) return

  set.marker = nextMarker
  fillMatchReps(target.exercise)
}

function openNoteSheet(exercise: ExerciseDetail) {
  activeNoteExercise.value = exercise
  noteSheetOpen.value = true
}

function openExerciseActions(exercise: ExerciseDetail) {
  actionsSheetExercise.value = exercise
  exerciseActionsOpen.value = true
}

function onViewHistory() {
  if (!actionsSheetExercise.value) return
  activeHistoryExercise.value = actionsSheetExercise.value
  historySheetOpen.value = true
}

function onChooseSwap() {
  swapRecommendation.value = null
  swapSheetOpen.value = true
}

const addSheetOpen = ref(false)
const removeSheetOpen = ref(false)
const editBusy = ref(false)
const editError = ref('')
const pushTemplate = ref<MesocycleTemplate | null>(null)
const pushOpen = ref(false)
const pushEditsList = ref<PlanEdit[]>([])

/** A coach can send a change of the later weeks to the people who use the same template. */
async function offerPush(edits: PlanEdit[]) {
  pushTemplate.value = await mesocycles.findOwnTemplate(detail.value?.templateId)
  if (!pushTemplate.value) return
  pushEditsList.value = edits
  pushOpen.value = true
}

/** The same exercise can be in a workout two times: 2 is the second one. */
function occurrenceOf(exercise: ExerciseDetail) {
  const list = detail.value?.exercises ?? []
  const before = list.slice(0, list.findIndex((item) => item.id === exercise.id) + 1)
  return before.filter((item) => item.exerciseId === exercise.exerciseId).length
}

async function editWorkout(edit: PlanEdit, scope: AddScope): Promise<boolean> {
  if (!detail.value || editBusy.value) return false
  editBusy.value = true
  editError.value = ''
  const { error } = await mesocycles.editMesocycle({
    mesocycleId: detail.value.mesocycleId,
    edits: [edit],
    workoutId: detail.value.id,
    scope,
  })
  editBusy.value = false
  if (error) {
    editError.value = error.message || 'Could not change the workout. Try again.'
    return false
  }
  await load({ quiet: true })
  return true
}

function openAddExercise() {
  editError.value = ''
  addSheetOpen.value = true
}

function openRemoveExercise() {
  editError.value = ''
  removeSheetOpen.value = true
}

async function onAddExercise(input: { exerciseId: string; sets: number; scope: AddScope }) {
  if (!detail.value) return
  const edit: PlanEdit = {
    op: 'add',
    day: detail.value.dayNumber,
    exercise_id: input.exerciseId,
    sets: input.sets,
    after: detail.value.exercises[detail.value.exercises.length - 1]?.exerciseId ?? null,
  }
  if (!(await editWorkout(edit, input.scope))) return
  addSheetOpen.value = false
  if (input.scope === 'workout_and_later') await offerPush([edit])
}

async function onRemoveExercise(scope: AddScope) {
  const exercise = actionsSheetExercise.value
  if (!detail.value || !exercise) return
  const edit: PlanEdit = {
    op: 'remove',
    day: detail.value.dayNumber,
    exercise_id: exercise.exerciseId,
    occurrence: occurrenceOf(exercise),
  }
  if (!(await editWorkout(edit, scope))) return
  removeSheetOpen.value = false
  if (scope === 'workout_and_later') await offerPush([edit])
}

function onChooseFeedback() {
  if (actionsSheetExercise.value) feedback.openFor(actionsSheetExercise.value)
}

async function onSwap({
  newExerciseId,
  scope,
}: {
  newExerciseId: string
  scope: 'week' | 'mesocycle' | 'later'
}) {
  const exercise = actionsSheetExercise.value
  if (!exercise || !detail.value) return
  const edit: PlanEdit = {
    op: 'swap',
    day: detail.value.dayNumber,
    exercise_id: exercise.exerciseId,
    new_exercise_id: newExerciseId,
    occurrence: occurrenceOf(exercise),
  }

  const { error, swappedRowIds } = await workouts.swapExercise({
    mesocycleWorkoutExerciseId: exercise.id,
    newExerciseId,
    scope,
  })
  if (error) return

  // A swap for the remaining weeks: set changes made for the old exercise do
  // not carry over to the new one.
  if (scope !== 'week') await feedbackStore.releaseAdjustments(swappedRowIds ?? [])

  // The app recommended this swap because of the pain of one person: do not offer it to others.
  const isPersonal = swapRecommendation.value !== null
  swapRecommendation.value = null
  await load()
  if (scope === 'mesocycle' && !isPersonal) await offerPush([edit])
}

async function onSaveNote({ content, pinned }: { content: string; pinned: boolean }) {
  const exercise = activeNoteExercise.value
  if (!exercise || !detail.value) return

  const { error } = await workouts.saveExerciseNote({
    mesocycleWorkoutExerciseId: exercise.id,
    mesocycleId: detail.value.mesocycleId,
    exerciseId: exercise.exerciseId,
    content,
    pinned,
  })
  if (error) return

  const note = content.trim() ? { content: content.trim(), pinned } : null

  // A pinned note applies to every occurrence of this exercise in the workout;
  // un-pinning clears it everywhere except the row that was actually edited.
  for (const candidate of detail.value.exercises) {
    if (candidate.exerciseId !== exercise.exerciseId) continue
    if (candidate.id === exercise.id) {
      candidate.note = note
    } else if (pinned) {
      candidate.note = note
    } else if (candidate.note?.pinned) {
      candidate.note = null
    }
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader
      :loading="loading"
      :title="openWorkout?.name ?? ''"
      :eyebrow="
        openWorkout
          ? `Week ${openWorkout.weekNumber}${openWorkout.isDeload ? ' · Deload' : ''}${
              openWorkout.targetRir !== null
                ? ` · Target RIR ${openWorkout.targetRir}${openWorkout.isDeload ? '+' : ''}`
                : ''
            }`
          : undefined
      "
    >
      <AppButton variant="icon" aria-label="Jump to workout" @click="switcherOpen = true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="h-5 w-5"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </AppButton>
      <AppButton variant="icon" aria-label="Mesocycle options" @click="actionsSheetOpen = true">
        <svg viewBox="0 0 24 24" fill="currentColor" class="h-5 w-5" aria-hidden="true">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </AppButton>
    </AppPageHeader>

    <div
      v-if="openWorkout && progress.total > 0"
      class="sticky top-0 z-20 flex flex-col gap-2 border-b border-line bg-ink/90 px-5 py-3 backdrop-blur-md"
    >
      <div class="flex items-baseline justify-between">
        <span class="eyebrow text-mist">Sets logged</span>
        <span class="display text-xl tabular-nums text-chalk">
          <span class="text-volt">{{ progress.done }}</span
          ><span class="text-mist">/{{ progress.total }}</span>
        </span>
      </div>
      <AppProgressBar :value="progress.done" :max="progress.total" label="Sets logged" />
    </div>

    <WorkoutSwitcherSheet v-model:open="switcherOpen" :current-workout-id="detail?.id ?? null" />
    <MesocycleActionsSheet v-model:open="actionsSheetOpen" />
    <ExerciseNoteSheet
      v-if="activeNoteExercise"
      v-model:open="noteSheetOpen"
      :exercise-name="activeNoteExercise.name"
      :initial-content="activeNoteExercise.note?.content ?? ''"
      :initial-pinned="activeNoteExercise.note?.pinned ?? false"
      @save="onSaveNote"
    />
    <ExerciseHistorySheet
      v-if="activeHistoryExercise"
      v-model:open="historySheetOpen"
      :exercise-id="activeHistoryExercise.exerciseId"
      :exercise-name="activeHistoryExercise.name"
    />
    <ExerciseActionsSheet
      v-if="actionsSheetExercise"
      v-model:open="exerciseActionsOpen"
      :exercise-name="actionsSheetExercise.name"
      :feedback-available="feedback.enabled.value && actionsSheetExercise.muscleGroup !== null"
      :rep-range-label="formatRepRange(repRangeFor(actionsSheetExercise).range)"
      @view-history="onViewHistory"
      @rep-range="openRepRange(actionsSheetExercise)"
      @swap="onChooseSwap"
      :removable="!detail?.complete && (detail?.exercises.length ?? 0) > 1"
      @feedback="onChooseFeedback"
      @remove="openRemoveExercise"
    />
    <RemoveExerciseSheet
      v-if="actionsSheetExercise && detail"
      v-model:open="removeSheetOpen"
      :exercise-name="actionsSheetExercise.name"
      :has-logged-sets="actionsSheetExercise.sets.some((set) => set.completedAt !== null)"
      :is-last-week="detail.isDeload"
      :busy="editBusy"
      :error-message="editError"
      @remove="onRemoveExercise"
    />
    <AddToWorkoutSheet
      v-if="detail"
      v-model:open="addSheetOpen"
      :workout-name="detail.name"
      :present-exercise-ids="detail.exercises.map((exercise) => exercise.exerciseId)"
      :is-last-week="detail.isDeload"
      :busy="editBusy"
      :error-message="editError"
      @add="onAddExercise"
    />
    <PushEditsSheet
      v-if="pushTemplate && detail"
      v-model:open="pushOpen"
      :template-id="pushTemplate.id"
      :template-name="pushTemplate.name"
      :edits="pushEditsList"
      :saved-mesocycle-id="detail.mesocycleId"
      :day-names="{ [detail.dayNumber]: detail.name }"
    />
    <CoachUpdateSheet :mesocycle-id="detail?.mesocycleId ?? null" />
    <ExerciseSwapSheet
      v-if="actionsSheetExercise"
      v-model:open="swapSheetOpen"
      :exercise-name="actionsSheetExercise.name"
      :current-exercise-id="actionsSheetExercise.exerciseId"
      :has-logged-sets="actionsSheetExercise.sets.some((set) => set.completedAt !== null)"
      :recommendation="swapRecommendation"
      @swap="onSwap"
    />
    <RepRangeSheet
      v-if="repRangeExercise"
      v-model:open="repRangeSheetOpen"
      :title="repRangeExercise.name"
      eyebrow="Rep range · this mesocycle"
      :description="`This range has priority over your global range of ${formatRepRange(repGuidelines.globalRange)} reps. It applies to this exercise in all weeks of the mesocycle.`"
      :initial-range="repRangeFor(repRangeExercise).range"
      :reset-label="
        repRangeFor(repRangeExercise).source === 'exercise'
          ? `Use the global range (${formatRepRange(repGuidelines.globalRange)})`
          : ''
      "
      @save="onSaveRepRange"
      @reset="onResetRepRange"
    />
    <FeedbackSheet
      v-model:open="feedback.sheet.open"
      :steps="feedback.sheet.steps"
      :summary="feedback.sheet.summary"
      :evaluating="feedback.sheet.evaluating"
      @answer="feedback.answer"
      @done="feedback.finish"
    />
    <AdjustmentSheet
      v-if="activeAdjustment"
      v-model:open="adjustmentSheetOpen"
      :adjustment="activeAdjustment.adjustment"
      :exercise-name="activeAdjustment.exerciseName"
      @undo="onUndoAdjustment"
      @modify="onModifyAdjustment"
    />
    <AppConfirmDialog
      :open="deloadConfirmOpen"
      title="Start the deload next week?"
      :message="`Week ${(detail?.weekNumber ?? 0) + 1} becomes the deload week. Later weeks are deleted.`"
      confirm-label="Start deload"
      danger
      @confirm="startDeload"
      @cancel="deloadConfirmOpen = false"
    />
    <SetActionsSheet
      v-if="setActionsTarget && setActionsCurrentSet"
      v-model:open="setActionsOpen"
      :set-number="setActionsTarget.setNumber"
      :is-skipped="setActionsCurrentSet.skippedAt !== null"
      :is-logged="setActionsCurrentSet.completedAt !== null"
      :is-trailing-set="
        setActionsTarget.setNumber ===
        Math.max(...setActionsTarget.exercise.sets.map((s) => s.setNumber))
      "
      :marker="setActionsCurrentSet.marker"
      :rir="effectiveRir(setActionsTarget.exercise, setActionsCurrentSet)"
      :target-rir="detail?.targetRir ?? null"
      @set-rir="onSetRir"
      @skip="onSkipSet"
      @unskip="onUnskipSet"
      @remove="onChooseRemove"
      @set-marker="onSetMarker"
    />
    <RemoveSetScopeSheet
      v-if="setActionsTarget"
      v-model:open="removeScopeOpen"
      :set-number="setActionsTarget.setNumber"
      @remove="onRemoveSet"
    />
    <AppConfirmDialog
      :open="editConfirmOpen"
      title="Edit logged set?"
      :message="`Set ${editConfirmTarget?.set.setNumber ?? ''} is already logged. Uncheck it to edit, or continue now.`"
      confirm-label="Edit anyway"
      @confirm="confirmEditLoggedSet"
      @cancel="editConfirmOpen = false"
    />

    <main v-if="loading" class="flex flex-1 flex-col">
      <WorkoutSkeleton :has-progress="!openWorkout" />
    </main>

    <main v-else class="flex flex-1 flex-col gap-4 px-5 py-5">
      <template v-if="detail">
        <section
          v-if="readOnly"
          class="card flex animate-rise flex-col gap-3 border-ember/50 p-4"
          aria-label="Inactive mesocycle"
        >
          <div class="flex flex-col gap-1">
            <span class="eyebrow text-ember">Not your active mesocycle</span>
            <p class="text-base font-semibold text-chalk">{{ detail.mesocycleName }}</p>
            <p class="text-sm text-mist">
              You ended or replaced this mesocycle. You can read this workout, but you cannot log
              sets in it.
            </p>
          </div>
          <AppButton @click="router.push({ name: '/' })">Go to current workout</AppButton>
        </section>

        <div
          v-if="detail.complete"
          class="flex animate-rise items-center gap-3 rounded-2xl bg-volt px-4 py-4 text-ink shadow-[0_12px_32px_-16px] shadow-volt"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="h-7 w-7 shrink-0"
            aria-hidden="true"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
          <p class="display text-3xl">Workout complete</p>
        </div>

        <section
          v-if="feedback.state.pendingDeload && !detail.isDeload && !readOnly"
          class="card flex animate-rise flex-col gap-3 border-ember/50 p-4"
          aria-label="Deload recommendation"
        >
          <div class="flex flex-col gap-1">
            <span class="eyebrow text-ember">Recommendation</span>
            <p class="text-base font-semibold text-chalk">Consider a deload</p>
            <p class="text-sm text-mist">
              {{ REASON_TEXT.repeated_decrease }} A deload week can help you recover.
            </p>
          </div>
          <div class="flex gap-2">
            <AppButton variant="secondary" class="flex-1" @click="deloadConfirmOpen = true">
              Start deload next week
            </AppButton>
            <AppButton variant="ghost" @click="dismissDeload">Dismiss</AppButton>
          </div>
        </section>

        <section
          v-if="detail.isDeload"
          class="card flex animate-rise flex-col gap-3 p-4"
          aria-label="Deload week"
        >
          <div class="flex flex-col gap-1">
            <span class="eyebrow text-volt">Deload week</span>
            <p class="text-base font-semibold text-chalk">Easy sets. Recover for the next block.</p>
            <p class="text-sm text-mist">
              The app set the weights, reps, and sets from your results of last week. Stop each set
              with {{ DELOAD_CONFIG.minRir }} or more reps in reserve.
            </p>
          </div>
          <dl class="grid grid-cols-3 gap-2">
            <div
              v-for="item in deloadFacts"
              :key="item.label"
              class="flex flex-col gap-0.5 rounded-xl border border-line bg-surface-raised px-3 py-2"
            >
              <dt class="eyebrow text-mist">{{ item.label }}</dt>
              <dd class="display text-2xl tabular-nums text-chalk">{{ item.value }}</dd>
              <dd class="text-xs leading-snug text-mist">{{ item.detail }}</dd>
            </div>
          </dl>
        </section>

        <article
          v-for="(block, blockIndex) in blocks"
          :key="block.key"
          class="card flex flex-col gap-3 p-4 transition-colors"
          :class="[
            block.exercises.every(isExerciseFullyLogged) ? 'border-volt/40' : '',
            settledBlockKeys.has(block.key) ? '' : 'animate-rise',
          ]"
          :style="{ animationDelay: `${Math.min(blockIndex, 6) * 50}ms` }"
          :aria-label="block.isSuperset ? 'Superset' : undefined"
        >
          <div v-if="block.isSuperset" class="flex items-center gap-2">
            <AppBadge tone="volt">Superset</AppBadge>
            <span class="text-sm text-mist">Alternate the exercises. No rest in a round.</span>
          </div>

          <div
            v-for="(exercise, memberIndex) in block.exercises"
            :key="exercise.id"
            class="flex items-start gap-3"
          >
            <span
              class="display pt-1 text-2xl tabular-nums"
              :class="isExerciseFullyLogged(exercise) ? 'text-volt' : 'text-mist/60'"
              aria-hidden="true"
            >
              {{
                block.isSuperset
                  ? `${blockIndex + 1}${supersetLetter(memberIndex)}`
                  : String(blockIndex + 1).padStart(2, '0')
              }}
            </span>
            <div class="flex min-w-0 flex-1 flex-col">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p class="text-lg leading-snug font-semibold text-chalk">{{ exercise.name }}</p>
                <button
                  v-if="feedback.adjustmentFor(exercise)"
                  type="button"
                  :disabled="readOnly"
                  class="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-volt/50"
                  :aria-label="`Why ${adjustmentLabel(feedback.adjustmentFor(exercise)!)}`"
                  @click="openAdjustment(exercise, feedback.adjustmentFor(exercise)!)"
                >
                  <AppBadge
                    :tone="
                      (feedback.adjustmentFor(exercise)!.newSets ?? 0) >
                      (feedback.adjustmentFor(exercise)!.previousSets ?? 0)
                        ? 'volt'
                        : 'muted'
                    "
                  >
                    {{ adjustmentLabel(feedback.adjustmentFor(exercise)!) }}
                  </AppBadge>
                </button>
                <button
                  type="button"
                  class="eyebrow rounded-full border px-2.5 py-1 font-semibold outline-none transition-colors hover:border-volt/60 hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
                  :class="
                    repRangeFor(exercise).source === 'exercise'
                      ? 'border-chalk/40 text-chalk'
                      : 'border-line text-mist'
                  "
                  :aria-label="`Rep range ${formatRepRange(repRangeFor(exercise).range)}${
                    repRangeFor(exercise).source === 'exercise' ? ', set for this exercise' : ''
                  }`"
                  @click="openRepRange(exercise)"
                >
                  {{ formatRepRange(repRangeFor(exercise).range) }} reps
                </button>
                <button
                  v-if="!readOnly && feedback.needsRating(exercise)"
                  type="button"
                  class="eyebrow animate-pop rounded-full border border-volt/60 px-2.5 py-1 font-semibold text-volt outline-none transition-colors hover:bg-volt hover:text-ink focus-visible:ring-2 focus-visible:ring-volt/50"
                  @click="feedback.openFor(exercise)"
                >
                  Rate
                </button>
              </div>
              <button
                type="button"
                class="truncate py-1 text-left text-sm transition-colors hover:text-chalk"
                :class="exercise.note?.content ? 'text-chalk/80' : 'text-mist'"
                @click="openNoteSheet(exercise)"
              >
                {{ exercise.note?.pinned ? '📌 ' : '' }}{{ exercise.note?.content || 'Add note' }}
              </button>
            </div>
            <AppButton
              v-if="!readOnly"
              variant="icon"
              aria-label="Exercise options"
              class="-mt-1.5 -mr-2"
              @click="openExerciseActions(exercise)"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" class="h-5 w-5" aria-hidden="true">
                <circle cx="12" cy="5" r="1.7" />
                <circle cx="12" cy="12" r="1.7" />
                <circle cx="12" cy="19" r="1.7" />
              </svg>
            </AppButton>
          </div>

          <p
            v-if="
              detail.isDeload && block.exercises.every((exercise) => exercise.sets.length === 0)
            "
            class="rounded-xl border border-dashed border-line px-3 py-2.5 text-sm text-mist"
          >
            0 sets this week. Other exercises have the deload sets of this muscle group.
          </p>

          <div
            v-for="round in block.rounds"
            :key="round.number"
            class="flex flex-col gap-3"
            :class="block.isSuperset ? 'border-l-2 border-volt/40 pl-3' : ''"
          >
            <span v-if="block.isSuperset" class="eyebrow text-mist">Round {{ round.number }}</span>
            <template
              v-for="{ exercise, memberIndex, set, setIndex } in round.rows"
              :key="`${exercise.id}:${set.setNumber}`"
            >
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  title="Set options"
                  :disabled="readOnly"
                  class="eyebrow flex h-12 w-16 shrink-0 flex-col items-start justify-center gap-1 rounded-xl border px-2.5 text-left outline-none transition-colors hover:border-volt/50 hover:text-chalk focus-visible:ring-2 focus-visible:ring-volt/50"
                  :class="
                    set.completedAt !== null
                      ? 'border-volt/30 bg-volt/10 text-volt'
                      : 'border-line bg-surface-raised text-mist'
                  "
                  :aria-label="
                    block.isSuperset ? `${exercise.name}, set ${set.setNumber}` : undefined
                  "
                  @click="openSetActions(exercise, set.setNumber)"
                >
                  {{
                    block.isSuperset
                      ? `${supersetLetter(memberIndex)}${set.setNumber}`
                      : `Set ${set.setNumber}`
                  }}
                  <span
                    v-if="effectiveRir(exercise, set) !== null"
                    class="flex items-center gap-1 font-sans text-[11px] leading-none font-medium tracking-normal normal-case"
                    :class="set.completedAt !== null ? 'text-volt' : 'text-chalk'"
                  >
                    RIR {{ effectiveRir(exercise, set) }}
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      class="h-3 w-3 opacity-70"
                      aria-hidden="true"
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </span>
                  <svg
                    v-else
                    viewBox="0 0 24 6"
                    fill="currentColor"
                    class="h-1.5 w-5"
                    aria-hidden="true"
                  >
                    <circle cx="3" cy="3" r="2.2" />
                    <circle cx="12" cy="3" r="2.2" />
                    <circle cx="21" cy="3" r="2.2" />
                  </svg>
                </button>

                <span
                  v-if="set.skippedAt"
                  class="eyebrow flex h-12 flex-1 items-center rounded-xl border border-dashed border-line px-3 text-mist"
                >
                  Skipped
                </span>
                <span
                  v-else-if="readOnly && set.completedAt === null"
                  class="eyebrow flex h-12 flex-1 items-center rounded-xl border border-dashed border-line px-3 text-mist"
                >
                  Not logged
                </span>
                <span
                  v-else-if="detail.complete || readOnly"
                  class="display flex h-12 flex-1 items-center text-2xl tabular-nums text-chalk"
                >
                  {{ set.weight }} × {{ set.reps }}
                </span>

                <template v-else>
                  <div class="relative min-w-0 flex-1">
                    <input
                      v-model="draft[draftKey(exercise.id, set.setNumber)]!.weight"
                      type="text"
                      inputmode="decimal"
                      placeholder="Weight"
                      :readonly="set.completedAt !== null"
                      class="field h-12 w-full px-2 text-center font-display text-2xl font-extrabold tabular-nums placeholder:font-sans placeholder:text-sm placeholder:font-normal"
                      :class="set.completedAt !== null ? 'border-volt/30 bg-volt/10 text-volt' : ''"
                      @focus="onLockedFocus($event, exercise, set)"
                      @input="setIndex === 0 && onFirstSetWeightInput(exercise)"
                    />
                    <span
                      v-if="set.weightIncreased && set.completedAt === null"
                      class="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-volt text-[11px] font-bold text-ink"
                      title="More weight: last week's sets were easier than the target RIR"
                      aria-label="Weight increased"
                    >
                      ↑
                    </span>
                  </div>
                  <div class="relative min-w-0 flex-1">
                    <input
                      v-model="draft[draftKey(exercise.id, set.setNumber)]!.reps"
                      type="number"
                      inputmode="numeric"
                      :placeholder="
                        set.repsPlaceholder !== null ? `${set.repsPlaceholder} reps` : 'Reps'
                      "
                      :readonly="set.completedAt !== null"
                      class="field h-12 w-full px-2 text-center font-display text-2xl font-extrabold tabular-nums [appearance:textfield] placeholder:font-sans placeholder:text-sm placeholder:font-normal [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      :class="set.completedAt !== null ? 'border-volt/30 bg-volt/10 text-volt' : ''"
                      @focus="onRepsFocus($event, exercise, set)"
                      @blur="onRepsBlur(exercise, set)"
                    />
                    <span
                      v-if="set.marker !== null"
                      class="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-chalk text-[10px] font-bold text-ink"
                    >
                      M
                    </span>
                  </div>
                  <button
                    type="button"
                    :disabled="set.completedAt === null && !canLog(exercise.id, set.setNumber)"
                    class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40"
                    :class="
                      set.completedAt !== null
                        ? 'animate-pop bg-volt text-ink shadow-[0_0_20px_-4px] shadow-volt/70'
                        : 'border border-line bg-surface-raised text-mist hover:border-volt hover:text-volt'
                    "
                    :aria-label="set.completedAt !== null ? 'Unlog set' : 'Log set'"
                    @click="
                      set.completedAt !== null
                        ? onUnlog(exercise, set)
                        : logSet(exercise.id, set.setNumber)
                    "
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      :stroke-width="set.completedAt !== null ? 2.8 : 2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      class="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                </template>
              </div>
              <p
                v-if="repAlertFor(exercise, set)"
                role="status"
                class="-mt-1 flex animate-rise items-center gap-2 rounded-lg border border-ember/40 bg-ember/10 px-2.5 py-1.5 text-xs leading-snug font-medium text-ember"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    :d="
                      repAlertFor(exercise, set)!.kind === 'below'
                        ? 'M12 5v14M6 13l6 6 6-6'
                        : 'M12 19V5M6 11l6-6 6 6'
                    "
                  />
                </svg>
                <span>
                  <span class="sr-only">
                    {{ block.isSuperset ? `${exercise.name}, set` : 'Set' }} {{ set.setNumber }}:
                  </span>
                  {{ repAlertFor(exercise, set)!.message }}
                </span>
              </p>
              <p
                v-if="detail.targetRir !== null && isNextOpenSet(exercise, set)"
                class="-mt-1 flex items-center justify-between gap-3 text-xs leading-snug text-mist"
              >
                <span>
                  Stop with {{ detail.targetRir }} {{ detail.isDeload ? 'or more ' : ''
                  }}{{ detail.targetRir === 1 ? 'rep' : 'reps' }} in reserve. This set is logged as
                  <span class="font-medium text-chalk">RIR {{ effectiveRir(exercise, set) }}</span>.
                </span>
                <button
                  type="button"
                  class="shrink-0 rounded-lg px-2 py-1.5 font-medium text-volt underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-volt/50"
                  @click="openSetActions(exercise, set.setNumber)"
                >
                  Change RIR
                </button>
              </p>
            </template>
          </div>

          <AppButton
            v-if="!detail.complete && !readOnly && block.isSuperset"
            variant="ghost"
            class="-mb-1 -ml-3 self-start"
            @click="addRound(block.exercises)"
          >
            + Add round
          </AppButton>
          <AppButton
            v-else-if="!detail.complete && !readOnly"
            variant="ghost"
            class="-mb-1 -ml-3 self-start"
            @click="addSet(block.exercises[0]!)"
          >
            + Add set
          </AppButton>
        </article>

        <button
          v-if="!detail.complete && !readOnly"
          type="button"
          class="flex min-h-14 items-center justify-center rounded-2xl border border-dashed border-line text-sm font-semibold text-mist outline-none transition-colors hover:border-volt/60 hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
          @click="openAddExercise"
        >
          + Add exercise
        </button>

        <div
          v-if="nextWorkoutId || mesocycleComplete"
          class="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 mt-2 flex lg:bottom-5"
        >
          <AppButton v-if="nextWorkoutId" class="w-full" @click="goToNextWorkout">
            Next workout
          </AppButton>
          <AppButton v-else class="w-full" @click="router.push({ name: '/' })">
            Finish mesocycle
          </AppButton>
        </div>
      </template>
    </main>
  </div>
</template>
