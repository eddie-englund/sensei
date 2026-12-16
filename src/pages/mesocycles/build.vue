<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import { useWorkoutsStore } from '@/stores/workouts'
import type { SetMarker } from '@/stores/workouts'
import { withStartingSets } from '@/utils/planStructure'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import PlanDaysSkeleton from '@/components/PlanDaysSkeleton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'
import MuscleGroupPicker from '@/components/MuscleGroupPicker.vue'
import RepRangeChip from '@/components/RepRangeChip.vue'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import { useBuilderRepRanges } from '@/composables/useBuilderRepRanges'
import { formatRepRange } from '@/utils/repGuidelines'
import { useExercisesStore } from '@/stores/exercises'
import { useExerciseSlot } from '@/composables/useExerciseSlot'
import { useDragReorder } from '@/composables/useDragReorder'
import {
  joinSurroundingSuperset,
  normalizeSupersets,
  supersetGroupNumbers,
  toggleSupersetWithNext,
} from '@/utils/supersets'

interface BuilderExercise {
  key: string
  /** The muscle group that this row trains. The exercise list shows only this group. */
  muscleGroup: string | null
  exerciseId: string | null
  targetSets: number
  /** The type of each set, by position. A missing or null entry is a normal set. */
  setTypes: (SetMarker | null)[]
  /** Exercises of one workout with the same key form a superset. */
  supersetKey: string | null
}

interface BuilderWorkout {
  key: string
  name: string
  exercises: BuilderExercise[]
}

type SourceRow = Record<string, unknown>

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const workoutsStore = useWorkoutsStore()
const exercisesStore = useExercisesStore()
const { muscleGroupOf, setMuscleGroup, setExercise } = useExerciseSlot()

const name = ref('')
const weekCount = ref(4)
const workouts = ref<BuilderWorkout[]>([])
/** The template that the new mesocycle belongs to. Its coach can push changes to it. */
const templateId = ref<string | null>(null)
const loading = ref(true)
/** No template and no mesocycle to copy: the plan starts with one empty row. */
const startsBlank = !route.query.template && !route.query.clone
const saving = ref(false)
const errorMessage = ref('')
const showReplaceConfirm = ref(false)

const { draggingKey, startDrag, moveBy } = useDragReorder()

// The rep range of each exercise in this plan. Empty: the global range applies.
const repGuidelines = useRepGuidelinesStore()
const {
  sheetOpen: repRangeSheetOpen,
  targetName: repRangeTargetName,
  targetRange: repRangeTargetRange,
  rangeOf: repRangeOf,
  openFor: openRepRange,
  saveTarget: saveRepRange,
  clearTarget: clearRepRange,
  loadRows: loadRepRangeRows,
  rowsFor: repRangeRowsFor,
} = useBuilderRepRanges()

const hasIncompleteActiveMesocycle = computed(
  () => workoutsStore.activeMesocycle !== null && !workoutsStore.currentWorkout.mesocycleComplete,
)

function newExercise(): BuilderExercise {
  return {
    key: crypto.randomUUID(),
    muscleGroup: null,
    exerciseId: null,
    targetSets: 2,
    setTypes: [],
    supersetKey: null,
  }
}

function newWorkout(): BuilderWorkout {
  return { key: crypto.randomUUID(), name: '', exercises: [newExercise()] }
}

function addWorkout() {
  workouts.value.push(newWorkout())
}

function removeWorkout(workoutKey: string) {
  workouts.value = workouts.value.filter((workout) => workout.key !== workoutKey)
}

function addExercise(workout: BuilderWorkout) {
  workout.exercises.push(newExercise())
}

function removeExercise(workout: BuilderWorkout, exerciseKey: string) {
  workout.exercises = workout.exercises.filter((exercise) => exercise.key !== exerciseKey)
  normalizeSupersets(workout.exercises)
}

const SET_TYPE_CYCLE: (SetMarker | null)[] = [null, 'myo_rep', 'myo_rep_match']
const SET_TYPE_NAME = { normal: 'Normal', myo_rep: 'Myo-rep', myo_rep_match: 'Myo-rep match' }
const SET_TYPE_TAG = { normal: '', myo_rep: 'Myo', myo_rep_match: 'Match' }
const SET_TYPE_CLASSES = {
  normal: 'border border-line text-mist hover:border-chalk/50 hover:text-chalk',
  myo_rep: 'border border-chalk bg-chalk font-semibold text-ink',
  myo_rep_match: 'border border-chalk font-semibold text-chalk',
}

/** The number of set chips to show. The field can hold an empty or invalid value. */
function setCount(exercise: BuilderExercise) {
  const count = Math.floor(Number(exercise.targetSets))
  return Number.isFinite(count) && count > 0 ? Math.min(count, 20) : 0
}

function setTypeOf(exercise: BuilderExercise, setNumber: number) {
  return exercise.setTypes[setNumber - 1] ?? 'normal'
}

function cycleSetType(exercise: BuilderExercise, setNumber: number) {
  const current = exercise.setTypes[setNumber - 1] ?? null
  const next = SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(current) + 1) % SET_TYPE_CYCLE.length]!
  // Fill the gaps: an assignment after the end of the array makes a sparse array.
  while (exercise.setTypes.length < setNumber) exercise.setTypes.push(null)
  exercise.setTypes[setNumber - 1] = next
}

function isLinkedToNext(workout: BuilderWorkout, exerciseIndex: number) {
  const key = workout.exercises[exerciseIndex]?.supersetKey ?? null
  return key !== null && key === workout.exercises[exerciseIndex + 1]?.supersetKey
}

function isLinkedToPrevious(workout: BuilderWorkout, exerciseIndex: number) {
  return exerciseIndex > 0 && isLinkedToNext(workout, exerciseIndex - 1)
}

/** Repairs the supersets of a workout after the row with `exerciseKey` was moved. */
function settleSupersets(workout: BuilderWorkout, exerciseKey: string) {
  const index = workout.exercises.findIndex((exercise) => exercise.key === exerciseKey)
  joinSurroundingSuperset(workout.exercises, index)
  normalizeSupersets(workout.exercises)
}

// A drag changes the list many times before it ends. Repair the supersets once, at the end.
watch(draggingKey, (key, draggedKey) => {
  if (key !== null || draggedKey === null) return
  const workout = workouts.value.find((candidate) =>
    candidate.exercises.some((exercise) => exercise.key === draggedKey),
  )
  if (workout) settleSupersets(workout, draggedKey)
})

async function moveExerciseWithKey(
  event: KeyboardEvent,
  workout: BuilderWorkout,
  exerciseKey: string,
  offset: number,
) {
  const handle = event.currentTarget as HTMLElement
  moveBy(workout.exercises, exerciseKey, offset)
  settleSupersets(workout, exerciseKey)
  // The row moves in the DOM. Give the focus back to its handle.
  await nextTick()
  handle.focus()
}

async function loadStructure(options: {
  weeksTable: string
  weeksParentColumn: string
  parentId: string
  workoutsTable: string
  workoutsParentColumn: string
  exercisesTable: string
  exercisesParentColumn: string
}): Promise<{ weekCount: number; workouts: BuilderWorkout[]; exerciseRows: SourceRow[] }> {
  const { data: sourceWeeks } = await supabase
    .from(options.weeksTable)
    .select('id,week_number')
    .eq(options.weeksParentColumn, options.parentId)
    .order('week_number')

  const firstWeekId = (sourceWeeks ?? [])[0]?.id as string | undefined
  const lastWeekId = (sourceWeeks ?? [])[(sourceWeeks ?? []).length - 1]?.id as string | undefined

  if (!firstWeekId || !lastWeekId) {
    return { weekCount: (sourceWeeks ?? []).length, workouts: [], exerciseRows: [] }
  }

  async function loadWeek(weekId: string) {
    const { data: weekWorkouts } = await supabase
      .from(options.workoutsTable)
      .select('*')
      .eq(options.workoutsParentColumn, weekId)
      .order('day_number')

    const { data: weekExercises } = await supabase
      .from(options.exercisesTable)
      .select('*')
      .in(
        options.exercisesParentColumn,
        (weekWorkouts ?? []).map((workout: SourceRow) => workout.id as string),
      )
      .order('order_index')

    return {
      workouts: (weekWorkouts ?? []) as SourceRow[],
      exercises: (weekExercises ?? []) as (SourceRow & {
        exercise_id: string
        target_sets: number
      })[],
    }
  }

  // The last week has the newest exercises, week 1 has the starting set counts.
  const lastWeek = await loadWeek(lastWeekId)
  const firstWeek = firstWeekId === lastWeekId ? lastWeek : await loadWeek(firstWeekId)
  const sourceWorkouts = lastWeek.workouts
  const sourceExercises = sourceWorkouts.flatMap((workout) => {
    const firstWorkout = firstWeek.workouts.find(
      (candidate) => candidate.day_number === workout.day_number,
    )
    return withStartingSets(
      lastWeek.exercises.filter((row) => row[options.exercisesParentColumn] === workout.id),
      firstWeek.exercises.filter((row) => row[options.exercisesParentColumn] === firstWorkout?.id),
    )
  })

  const loadedWorkouts = sourceWorkouts.map((workout) => {
    const exercises: BuilderExercise[] = sourceExercises
      .filter((exercise) => exercise[options.exercisesParentColumn] === workout.id)
      .map((exercise) => ({
        key: crypto.randomUUID(),
        muscleGroup: muscleGroupOf(exercise.exercise_id as string) ?? null,
        exerciseId: exercise.exercise_id as string,
        targetSets: Number(exercise.target_sets ?? 2),
        setTypes: [],
        // Templates have no superset_group column: their exercises are done alone.
        supersetKey:
          exercise.superset_group != null ? `${workout.id}:${exercise.superset_group}` : null,
      }))
    normalizeSupersets(exercises)
    return { key: crypto.randomUUID(), name: workout.name as string, exercises }
  })

  return {
    weekCount: (sourceWeeks ?? []).length,
    workouts: loadedWorkouts,
    exerciseRows: sourceExercises,
  }
}

async function loadFromTemplate(sourceId: string) {
  const { data: template } = await supabase
    .from('mesocycle_templates')
    .select('name')
    .eq('id', sourceId)
    .single()

  name.value = template?.name ?? ''
  templateId.value = sourceId

  const result = await loadStructure({
    weeksTable: 'mesocycle_template_weeks',
    weeksParentColumn: 'mesocycle_template_id',
    parentId: sourceId,
    workoutsTable: 'mesocycle_template_workouts',
    workoutsParentColumn: 'mesocycle_template_week_id',
    exercisesTable: 'mesocycle_template_workout_exercises',
    exercisesParentColumn: 'mesocycle_template_workout_id',
  })

  // A template holds the rep range on its exercise rows.
  loadRepRangeRows(result.exerciseRows)

  weekCount.value = result.weekCount
  workouts.value = result.workouts
}

async function loadFromClone(mesocycleId: string) {
  const { data: source } = await supabase
    .from('mesocycles')
    .select('name, template_id')
    .eq('id', mesocycleId)
    .single()

  name.value = source?.name ? `${source.name} copy` : ''
  templateId.value = (source?.template_id as string | null | undefined) ?? null

  const result = await loadStructure({
    weeksTable: 'mesocycle_weeks',
    weeksParentColumn: 'mesocycle_id',
    parentId: mesocycleId,
    workoutsTable: 'mesocycle_workouts',
    workoutsParentColumn: 'mesocycle_week_id',
    exercisesTable: 'mesocycle_workout_exercises',
    exercisesParentColumn: 'mesocycle_workout_id',
  })

  // Set types are stored for each exercise of a mesocycle, not for each row.
  const { data: markerRows } = await supabase
    .from('exercise_set_markers')
    .select('exercise_id, set_number, marker_type')
    .eq('mesocycle_id', mesocycleId)

  for (const row of markerRows ?? []) {
    const setNumber = Number(row.set_number)
    for (const exercise of result.workouts.flatMap((workout) => workout.exercises)) {
      if (exercise.exerciseId !== row.exercise_id || setNumber > exercise.targetSets) continue
      while (exercise.setTypes.length < setNumber) exercise.setTypes.push(null)
      exercise.setTypes[setNumber - 1] = row.marker_type as SetMarker
    }
  }

  // Rep ranges are also stored for each exercise of a mesocycle.
  const { data: rangeRows } = await supabase
    .from('exercise_rep_guidelines')
    .select('exercise_id, min_reps, max_reps')
    .eq('mesocycle_id', mesocycleId)
  loadRepRangeRows(rangeRows ?? [])

  weekCount.value = result.weekCount
  workouts.value = result.workouts
}

onMounted(async () => {
  const sourceTemplateId = route.query.template as string | undefined
  const cloneId = route.query.clone as string | undefined

  loading.value = true

  // The muscle group of a loaded row comes from its exercise.
  await exercisesStore.fetchExercises()
  // The chip of an exercise with no range shows the global range.
  repGuidelines.fetchGlobal()
  await workoutsStore.fetchActiveMesocycle()
  if (workoutsStore.activeMesocycle) {
    await workoutsStore.fetchActiveMesocycleStructure()
  }

  if (sourceTemplateId) {
    await loadFromTemplate(sourceTemplateId)
  } else if (cloneId) {
    await loadFromClone(cloneId)
  }

  if (workouts.value.length === 0) {
    workouts.value = [newWorkout()]
  }

  loading.value = false
})

async function save() {
  errorMessage.value = ''

  if (!name.value.trim()) {
    errorMessage.value = 'Name your mesocycle before saving.'
    return
  }
  if (weekCount.value < 1) {
    errorMessage.value = 'A mesocycle needs at least one week.'
    return
  }
  if (workouts.value.length === 0) {
    errorMessage.value = 'Add at least one workout.'
    return
  }
  const hasEmptyExercise = workouts.value.some((workout) =>
    workout.exercises.some((exercise) => !exercise.exerciseId),
  )
  if (hasEmptyExercise) {
    errorMessage.value = 'Pick an exercise for every exercise row before saving.'
    return
  }
  const hasInvalidTargetSets = workouts.value.some((workout) =>
    workout.exercises.some((exercise) => exercise.targetSets < 1),
  )
  if (hasInvalidTargetSets) {
    errorMessage.value = 'Target sets must be at least 1 for every exercise.'
    return
  }

  if (hasIncompleteActiveMesocycle.value) {
    showReplaceConfirm.value = true
    return
  }

  await persistMesocycle()
}

async function confirmReplace() {
  showReplaceConfirm.value = false
  await persistMesocycle()
}

async function persistMesocycle() {
  saving.value = true
  let mesocycleId: string | null = null

  try {
    await supabase.from('mesocycles').update({ is_active: false }).eq('created_by', auth.user!.id)

    const { data: mesocycle, error: mesocycleError } = await supabase
      .from('mesocycles')
      .insert({
        name: name.value.trim(),
        created_by: auth.user!.id,
        is_active: true,
        cloned_from_id: (route.query.clone as string | undefined) ?? null,
        template_id: templateId.value,
      })
      .select('id')
      .single()

    if (mesocycleError || !mesocycle)
      throw mesocycleError ?? new Error('Could not create mesocycle.')
    mesocycleId = mesocycle.id

    const weekRows = Array.from({ length: weekCount.value }, (_, weekIndex) => ({
      mesocycle_id: mesocycleId,
      week_number: weekIndex + 1,
      is_deload: weekIndex === weekCount.value - 1,
    }))

    const { data: insertedWeeks, error: weeksError } = await supabase
      .from('mesocycle_weeks')
      .insert(weekRows)
      .select('id,week_number')

    if (weeksError || !insertedWeeks) throw weeksError ?? new Error('Could not create weeks.')

    const weekIdByNumber = new Map<number, string>(
      insertedWeeks.map((week) => [week.week_number, week.id]),
    )

    const workoutRows = Array.from({ length: weekCount.value }, (_, weekIndex) =>
      workouts.value.map((workout, workoutIndex) => ({
        mesocycle_week_id: weekIdByNumber.get(weekIndex + 1),
        day_number: workoutIndex + 1,
        name: workout.name.trim() || `Day ${workoutIndex + 1}`,
      })),
    ).flat()

    const { data: insertedWorkouts, error: workoutsError } = await supabase
      .from('mesocycle_workouts')
      .insert(workoutRows)
      .select('id,mesocycle_week_id,day_number')

    if (workoutsError || !insertedWorkouts)
      throw workoutsError ?? new Error('Could not create workouts.')

    const workoutIdByKey = new Map<string, string>(
      insertedWorkouts.map((workout) => [
        `${workout.mesocycle_week_id}:${workout.day_number}`,
        workout.id,
      ]),
    )

    const exerciseRows = Array.from({ length: weekCount.value }, (_, weekIndex) => {
      const weekId = weekIdByNumber.get(weekIndex + 1)
      return workouts.value.flatMap((workout, workoutIndex) => {
        const workoutId = workoutIdByKey.get(`${weekId}:${workoutIndex + 1}`)
        const supersetGroups = supersetGroupNumbers(workout.exercises)
        return workout.exercises.map((exercise, exerciseIndex) => ({
          mesocycle_workout_id: workoutId,
          exercise_id: exercise.exerciseId,
          order_index: exerciseIndex,
          target_sets: exercise.targetSets,
          superset_group: supersetGroups[exerciseIndex],
        }))
      })
    }).flat()

    if (exerciseRows.length > 0) {
      const { error: exercisesError } = await supabase
        .from('mesocycle_workout_exercises')
        .insert(exerciseRows)

      if (exercisesError) throw exercisesError
    }

    // One marker for each exercise and set number in the mesocycle. If an
    // exercise is in the plan more than once, its first row decides.
    const markerByKey = new Map<string, Record<string, unknown>>()
    for (const exercise of workouts.value.flatMap((workout) => workout.exercises)) {
      for (let setNumber = 1; setNumber <= setCount(exercise); setNumber++) {
        const markerType = exercise.setTypes[setNumber - 1]
        const key = `${exercise.exerciseId}:${setNumber}`
        if (!markerType || markerByKey.has(key)) continue
        markerByKey.set(key, {
          mesocycle_id: mesocycleId,
          exercise_id: exercise.exerciseId,
          set_number: setNumber,
          marker_type: markerType,
        })
      }
    }

    if (markerByKey.size > 0) {
      const { error: markersError } = await supabase
        .from('exercise_set_markers')
        .insert([...markerByKey.values()])

      if (markersError) throw markersError
    }

    // One rep range for each exercise in the mesocycle.
    const rangeRows = repRangeRowsFor(
      workouts.value.flatMap((workout) => workout.exercises.map((exercise) => exercise.exerciseId)),
    ).map((row) => ({ mesocycle_id: mesocycleId, ...row }))

    if (rangeRows.length > 0) {
      const { error: rangesError } = await supabase
        .from('exercise_rep_guidelines')
        .insert(rangeRows)

      if (rangesError) throw rangesError
    }

    router.push({ name: '/' })
  } catch (error) {
    if (mesocycleId) {
      await supabase.from('mesocycles').delete().eq('id', mesocycleId)
    }
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not save mesocycle. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Build mesocycle" eyebrow="New block" />

    <main class="flex flex-1 flex-col gap-6 px-5 py-4">
      <div class="flex flex-col gap-2">
        <label for="mesocycle-name" class="eyebrow text-mist">Mesocycle name</label>
        <div
          v-if="loading"
          class="bone h-[50px] rounded-xl border border-line"
          aria-hidden="true"
        />
        <input
          v-else
          id="mesocycle-name"
          v-model="name"
          type="text"
          placeholder="e.g. Push Pull Legs — Spring block"
          class="field w-full px-4 py-3"
        />
      </div>

      <div class="card flex flex-col gap-2 p-4">
        <label for="week-count" class="eyebrow text-mist">Total weeks</label>
        <div
          v-if="loading"
          class="bone h-14 w-24 rounded-xl border border-line"
          aria-hidden="true"
        />
        <input
          v-else
          id="week-count"
          v-model.number="weekCount"
          type="number"
          min="1"
          class="field display h-14 w-24 px-3 text-center text-3xl tabular-nums text-volt"
        />
        <div v-if="loading" class="flex h-5 items-center" aria-hidden="true">
          <div class="bone h-3 w-44 rounded-sm" />
        </div>
        <p v-else class="text-sm text-mist">Week {{ weekCount }} will be a deload.</p>
      </div>

      <div class="flex flex-col gap-4">
        <p class="text-sm text-mist">
          These exercises repeat every week of the mesocycle, including the deload week.
        </p>
        <p class="text-sm text-mist">
          Set the muscle group of each row first. Then the exercise list shows only the exercises
          for that muscle group.
        </p>
        <p class="text-sm text-mist">
          Tap a set number to change its type: normal, myo-rep, or myo-rep match. Tap
          <span class="text-chalk">Superset</span> to do an exercise and the next one in
          alternation, with no rest between them.
        </p>
        <p class="text-sm text-mist">
          Tap the <span class="text-chalk">reps</span> chip of an exercise to give it its own rep
          range for this mesocycle. Without one, your global range of
          {{ formatRepRange(repGuidelines.globalRange) }} reps applies.
        </p>

        <PlanDaysSkeleton
          v-if="loading"
          label="Loading the plan"
          variant="build"
          :days="startsBlank ? 1 : 2"
          :rows="startsBlank ? 1 : 3"
        />
        <template v-else>
          <div
            v-for="(workout, workoutIndex) in workouts"
            :key="workout.key"
            class="card flex flex-col gap-3 p-4"
          >
            <div class="flex items-center gap-2">
              <input
                v-model="workout.name"
                type="text"
                :placeholder="`Day ${workoutIndex + 1} name (e.g. Push)`"
                class="field min-w-0 flex-1 px-3 py-2.5 font-semibold"
              />
              <AppButton variant="ghost" @click="removeWorkout(workout.key)">Remove</AppButton>
            </div>

            <TransitionGroup
              tag="div"
              move-class="transition-transform duration-200"
              class="flex flex-col"
              data-reorder-list
            >
              <div
                v-for="(exercise, exerciseIndex) in workout.exercises"
                :key="exercise.key"
                :data-reorder-key="exercise.key"
                :data-superset="exercise.supersetKey !== null ? '' : undefined"
                class="flex gap-1.5 rounded-xl"
                :class="
                  draggingKey === exercise.key
                    ? 'relative z-10 bg-surface-raised ring-2 ring-volt/60'
                    : ''
                "
              >
                <!-- The rail joins the rows of one superset. -->
                <span
                  class="w-0.5 shrink-0 transition-colors"
                  :class="[
                    exercise.supersetKey !== null ? 'bg-volt' : 'bg-transparent',
                    isLinkedToPrevious(workout, exerciseIndex) ? '' : 'mt-1.5 rounded-t-full',
                    isLinkedToNext(workout, exerciseIndex) ? '' : 'mb-1.5 rounded-b-full',
                  ]"
                  aria-hidden="true"
                />

                <div class="flex min-w-0 flex-1 flex-col gap-2 py-1.5">
                  <div class="flex items-center gap-2">
                    <AppButton
                      variant="ghost"
                      aria-label="Reorder exercise. Drag, or press the up and down arrow keys."
                      class="flex h-11 w-7 shrink-0 touch-none items-center justify-center !px-0 select-none"
                      :class="draggingKey === exercise.key ? 'cursor-grabbing' : 'cursor-grab'"
                      @pointerdown="startDrag($event, workout.exercises, exercise.key)"
                      @keydown.up.prevent="moveExerciseWithKey($event, workout, exercise.key, -1)"
                      @keydown.down.prevent="moveExerciseWithKey($event, workout, exercise.key, 1)"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        class="h-5 w-5"
                        aria-hidden="true"
                      >
                        <circle cx="9" cy="6" r="1.6" />
                        <circle cx="15" cy="6" r="1.6" />
                        <circle cx="9" cy="12" r="1.6" />
                        <circle cx="15" cy="12" r="1.6" />
                        <circle cx="9" cy="18" r="1.6" />
                        <circle cx="15" cy="18" r="1.6" />
                      </svg>
                    </AppButton>
                    <MuscleGroupPicker
                      :model-value="exercise.muscleGroup"
                      class="w-36"
                      @update:model-value="setMuscleGroup(exercise, $event)"
                    />
                    <RepRangeChip
                      :range="repRangeOf(exercise.exerciseId)"
                      :fallback="repGuidelines.globalRange"
                      :disabled="!exercise.exerciseId"
                      class="ml-auto"
                      @click="openRepRange(exercise.exerciseId)"
                    />
                    <AppButton
                      variant="ghost"
                      aria-label="Remove exercise"
                      @click="removeExercise(workout, exercise.key)"
                      >✕</AppButton
                    >
                  </div>

                  <div class="flex items-center gap-2 pl-9">
                    <ExercisePicker
                      :model-value="exercise.exerciseId"
                      :muscle-group="exercise.muscleGroup"
                      class="min-w-0 flex-1"
                      @update:model-value="setExercise(exercise, $event)"
                    />
                    <input
                      v-model.number="exercise.targetSets"
                      type="number"
                      min="1"
                      aria-label="Target sets"
                      class="field display h-11 w-14 px-1 text-center text-xl tabular-nums"
                    />
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5 pl-9">
                    <button
                      v-for="setNumber in setCount(exercise)"
                      :key="setNumber"
                      type="button"
                      class="eyebrow flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
                      :class="SET_TYPE_CLASSES[setTypeOf(exercise, setNumber)]"
                      :aria-label="`Set ${setNumber} type: ${SET_TYPE_NAME[setTypeOf(exercise, setNumber)]}. Press to change.`"
                      @click="cycleSetType(exercise, setNumber)"
                    >
                      <span>{{ setNumber }}</span>
                      <span v-if="SET_TYPE_TAG[setTypeOf(exercise, setNumber)]">{{
                        SET_TYPE_TAG[setTypeOf(exercise, setNumber)]
                      }}</span>
                    </button>

                    <button
                      v-if="exerciseIndex < workout.exercises.length - 1"
                      type="button"
                      class="eyebrow ml-auto flex h-9 items-center gap-1.5 rounded-full px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
                      :class="
                        isLinkedToNext(workout, exerciseIndex)
                          ? 'bg-volt font-semibold text-ink hover:bg-volt-dim'
                          : 'border border-dashed border-line text-mist hover:border-volt/60 hover:text-volt'
                      "
                      :aria-pressed="isLinkedToNext(workout, exerciseIndex)"
                      aria-label="Superset with the next exercise"
                      @click="toggleSupersetWithNext(workout.exercises, exerciseIndex)"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        class="h-3.5 w-3.5"
                        aria-hidden="true"
                      >
                        <path d="M12 4v16M7 15l5 5 5-5" />
                      </svg>
                      Superset
                    </button>
                  </div>
                </div>
              </div>
            </TransitionGroup>

            <AppButton variant="secondary" @click="addExercise(workout)">Add exercise</AppButton>
          </div>
        </template>

        <AppButton variant="secondary" :disabled="loading" @click="addWorkout">
          Add workout
        </AppButton>
      </div>

      <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

      <AppButton :disabled="saving || loading" @click="save">
        {{ saving ? 'Saving…' : 'Save mesocycle' }}
      </AppButton>
    </main>

    <RepRangeSheet
      v-model:open="repRangeSheetOpen"
      :title="repRangeTargetName"
      eyebrow="Rep range · this mesocycle"
      :description="`This range has priority over your global range of ${formatRepRange(repGuidelines.globalRange)} reps. It applies to this exercise in all weeks of the mesocycle.`"
      :initial-range="repRangeTargetRange ?? repGuidelines.globalRange"
      :reset-label="
        repRangeTargetRange
          ? `Use the global range (${formatRepRange(repGuidelines.globalRange)})`
          : ''
      "
      @save="saveRepRange"
      @reset="clearRepRange"
    />

    <AppConfirmDialog
      :open="showReplaceConfirm"
      title="Replace your current mesocycle?"
      message="This will end your current mesocycle. Continue?"
      @confirm="confirmReplace"
      @cancel="showReplaceConfirm = false"
    />
  </div>
</template>
