<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '@/utils/supabase'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import RepRangesSkeleton from '@/components/RepRangesSkeleton.vue'
import RepRangeChip from '@/components/RepRangeChip.vue'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import { useExercisesStore } from '@/stores/exercises'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import { repRangeOfRow } from '@/composables/useBuilderRepRanges'
import { DEFAULT_REP_RANGE, formatRepRange, type RepRange } from '@/utils/repGuidelines'

type SourceRow = Record<string, unknown>

interface PlanExercise {
  exerciseId: string
  name: string
}

interface PlanDay {
  dayNumber: number
  name: string
  exercises: PlanExercise[]
}

/** The tables of the two kinds of plan. They have the same shape. */
const SOURCES = {
  mesocycle: {
    parentTable: 'mesocycles',
    weeksTable: 'mesocycle_weeks',
    weeksParentColumn: 'mesocycle_id',
    workoutsTable: 'mesocycle_workouts',
    workoutsParentColumn: 'mesocycle_week_id',
    exercisesTable: 'mesocycle_workout_exercises',
    exercisesParentColumn: 'mesocycle_workout_id',
  },
  template: {
    parentTable: 'mesocycle_templates',
    weeksTable: 'mesocycle_template_weeks',
    weeksParentColumn: 'mesocycle_template_id',
    workoutsTable: 'mesocycle_template_workouts',
    workoutsParentColumn: 'mesocycle_template_week_id',
    exercisesTable: 'mesocycle_template_workout_exercises',
    exercisesParentColumn: 'mesocycle_template_workout_id',
  },
} as const

const route = useRoute()
const router = useRouter()
const exercisesStore = useExercisesStore()
const repGuidelines = useRepGuidelinesStore()

const templateId = route.query.template as string | undefined
const mesocycleId = route.query.mesocycle as string | undefined
const kind = templateId ? 'template' : 'mesocycle'
const planId = templateId ?? mesocycleId ?? ''
const source = SOURCES[kind]

const loading = ref(true)
const planName = ref('')
const days = ref<PlanDay[]>([])
const errorMessage = ref('')

// A template holds its ranges on its exercise rows. The ranges of a mesocycle
// are in the rep guidelines store, which the workout page also reads.
const templateRanges = ref<Record<string, RepRange>>({})
const templateWorkoutIds = ref<string[]>([])
const ranges = computed(() =>
  kind === 'template' ? templateRanges.value : repGuidelines.exerciseRanges,
)

// A template has no global range of its own: each user has a different one.
const fallbackRange = computed(() => (kind === 'template' ? null : repGuidelines.globalRange))

const exerciseCount = computed(
  () => new Set(days.value.flatMap((day) => day.exercises.map((e) => e.exerciseId))).size,
)
const rangeCount = computed(
  () =>
    new Set(
      days.value.flatMap((day) =>
        day.exercises.filter((e) => ranges.value[e.exerciseId]).map((e) => e.exerciseId),
      ),
    ).size,
)

// All rails use one scale, so the ranges of the exercises can be compared.
const railScale = computed(() => {
  const highest = Math.max(
    fallbackRange.value?.max ?? 0,
    ...Object.values(ranges.value).map((range) => range.max),
  )
  return Math.max(30, highest + 5)
})

function railStyle(range: RepRange) {
  const left = ((range.min - 1) / railScale.value) * 100
  const right = (range.max / railScale.value) * 100
  return { left: `${left}%`, width: `${right - left}%` }
}

const sheetOpen = ref(false)
const target = ref<PlanExercise | null>(null)
const targetRange = computed(() => (target.value ? ranges.value[target.value.exerciseId] : null))

function openRange(exercise: PlanExercise) {
  errorMessage.value = ''
  target.value = exercise
  sheetOpen.value = true
}

async function load() {
  if (!planId) {
    loading.value = false
    return
  }

  await exercisesStore.fetchExercises()

  const { data: plan } = await supabase
    .from(source.parentTable)
    .select('name')
    .eq('id', planId)
    .single()
  planName.value = (plan?.name as string | undefined) ?? ''

  const { data: weeks } = await supabase
    .from(source.weeksTable)
    .select('id,week_number')
    .eq(source.weeksParentColumn, planId)
    .order('week_number')
  const weekNumberById = new Map<string, number>(
    (weeks ?? []).map((week: SourceRow) => [week.id as string, Number(week.week_number)]),
  )

  if (weekNumberById.size === 0) {
    loading.value = false
    return
  }

  const { data: workouts } = await supabase
    .from(source.workoutsTable)
    .select('*')
    .in(source.workoutsParentColumn, [...weekNumberById.keys()])
    .order('day_number')
  const workoutRows = (workouts ?? []) as SourceRow[]
  const workoutIds = workoutRows.map((workout) => workout.id as string)

  const { data: exercises } = await supabase
    .from(source.exercisesTable)
    .select('*')
    .in(source.exercisesParentColumn, workoutIds)
    .order('order_index')
  const exerciseRows = (exercises ?? []) as SourceRow[]

  // The weeks of a mesocycle can have different exercises after a swap. Show
  // each exercise of a day once, with the exercises of the first week first.
  const weekOf = (workout: SourceRow) =>
    weekNumberById.get(workout[source.workoutsParentColumn] as string) ?? 0
  const sortedWorkouts = [...workoutRows].sort((a, b) => weekOf(a) - weekOf(b))
  const dayByNumber = new Map<number, PlanDay>()

  for (const workout of sortedWorkouts) {
    const dayNumber = Number(workout.day_number)
    if (!dayByNumber.has(dayNumber)) {
      dayByNumber.set(dayNumber, { dayNumber, name: workout.name as string, exercises: [] })
    }
    const day = dayByNumber.get(dayNumber)!
    for (const row of exerciseRows) {
      const exerciseId = row.exercise_id as string
      if (row[source.exercisesParentColumn] !== workout.id) continue
      if (day.exercises.some((exercise) => exercise.exerciseId === exerciseId)) continue
      const exercise = exercisesStore.exercises.find((candidate) => candidate.id === exerciseId)
      day.exercises.push({ exerciseId, name: exercise?.name ?? 'Exercise' })
    }
  }

  days.value = [...dayByNumber.values()].sort((a, b) => a.dayNumber - b.dayNumber)

  if (kind === 'template') {
    templateWorkoutIds.value = workoutIds
    const next: Record<string, RepRange> = {}
    for (const row of exerciseRows) {
      const range = repRangeOfRow(row)
      if (range && !next[row.exercise_id as string]) next[row.exercise_id as string] = range
    }
    templateRanges.value = next
  } else {
    const exerciseIds = [...new Set(exerciseRows.map((row) => row.exercise_id as string))]
    await Promise.all([
      repGuidelines.fetchGlobal(),
      repGuidelines.fetchExerciseRanges(planId, exerciseIds),
    ])
  }

  loading.value = false
}

onMounted(load)

/** Writes the range on all rows of the exercise in the template. Null removes it. */
async function writeTemplateRange(exerciseId: string, range: RepRange | null) {
  const { data, error } = await supabase
    .from('mesocycle_template_workout_exercises')
    .update({ min_reps: range?.min ?? null, max_reps: range?.max ?? null })
    .eq('exercise_id', exerciseId)
    .in('mesocycle_template_workout_id', templateWorkoutIds.value)
    .select('id')

  if (error) return { error: new Error(error.message) }
  // Row level security hides the rows of other coaches: no error, but no changed row.
  if (!data?.length) return { error: new Error('You can change only your own templates.') }

  const next = { ...templateRanges.value }
  if (range) next[exerciseId] = { ...range }
  else delete next[exerciseId]
  templateRanges.value = next
  return { error: null }
}

async function applyRange(range: RepRange | null) {
  const exercise = target.value
  if (!exercise) return
  errorMessage.value = ''

  let result: { error: unknown }
  if (kind === 'template') {
    result = await writeTemplateRange(exercise.exerciseId, range)
  } else if (range) {
    result = await repGuidelines.saveExerciseRange({
      mesocycleId: planId,
      exerciseId: exercise.exerciseId,
      range,
    })
  } else {
    result = await repGuidelines.clearExerciseRange({
      mesocycleId: planId,
      exerciseId: exercise.exerciseId,
    })
  }

  if (result.error) {
    errorMessage.value =
      result.error instanceof Error && kind === 'template'
        ? result.error.message
        : `Could not save the rep range of ${exercise.name}. Try again.`
  }
}

const sheetDescription = computed(() =>
  kind === 'template'
    ? 'A mesocycle started from this template gets this range for the exercise. Mesocycles that are already started do not change.'
    : `This range has priority over your global range of ${formatRepRange(repGuidelines.globalRange)} reps. It applies to this exercise in all weeks of the mesocycle.`,
)

const resetLabel = computed(() => {
  if (!targetRange.value) return ''
  return kind === 'template'
    ? 'Remove the range'
    : `Use the global range (${formatRepRange(repGuidelines.globalRange)})`
})
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader
      title="Rep ranges"
      :eyebrow="planName || (loading ? '' : kind === 'template' ? 'Template' : 'Mesocycle')"
      :loading="loading"
    />

    <main class="flex flex-1 flex-col gap-6 px-5 py-4">
      <div v-if="loading || days.length > 0" class="card flex items-center gap-4 p-4">
        <div v-if="loading" class="bone h-11 w-16 shrink-0 rounded-md" aria-hidden="true" />
        <p v-else class="display text-5xl tabular-nums text-volt" data-range-count>
          {{ rangeCount }}<span class="text-2xl text-mist">/{{ exerciseCount }}</span>
        </p>
        <p class="text-sm leading-relaxed text-mist">
          <template v-if="kind === 'template'">
            exercises have a rep range. A mesocycle started from this template gets these ranges.
            For the other exercises, the global range of the user applies.
          </template>
          <template v-else>
            exercises have their own rep range. For the other exercises, your global range of
            <span
              v-if="loading"
              class="bone inline-block h-3 w-9 rounded-sm align-middle"
              aria-hidden="true"
            />
            <span v-else class="text-chalk">{{ formatRepRange(repGuidelines.globalRange) }}</span>
            reps applies.
          </template>
        </p>
      </div>

      <RepRangesSkeleton v-if="loading" />

      <template v-else-if="days.length === 0">
        <p class="text-sm text-mist">This plan has no exercises.</p>
        <AppButton variant="secondary" @click="router.push({ name: '/mesocycles/plan' })">
          Back to the plan page
        </AppButton>
      </template>

      <template v-else>
        <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

        <section
          v-for="day in days"
          :key="day.dayNumber"
          class="card flex flex-col p-4"
          :aria-label="day.name"
        >
          <div class="flex items-baseline justify-between gap-3 pb-1">
            <h2 class="display truncate text-2xl text-chalk">{{ day.name }}</h2>
            <p class="eyebrow shrink-0 text-mist">Day {{ day.dayNumber }}</p>
          </div>

          <div
            v-for="exercise in day.exercises"
            :key="exercise.exerciseId"
            class="flex items-center gap-3 border-t border-line py-3 last:pb-0"
            data-exercise-row
          >
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <p class="truncate font-semibold text-chalk">{{ exercise.name }}</p>
              <!-- The rails of all exercises use one scale: the list reads as a chart. -->
              <div
                class="relative h-1.5 overflow-hidden rounded-full bg-surface-raised"
                aria-hidden="true"
              >
                <span
                  v-if="ranges[exercise.exerciseId] ?? fallbackRange"
                  class="absolute inset-y-0 rounded-full transition-[left,width] duration-300 ease-out"
                  :class="ranges[exercise.exerciseId] ? 'bg-volt' : 'bg-mist/35'"
                  :style="railStyle((ranges[exercise.exerciseId] ?? fallbackRange)!)"
                />
              </div>
            </div>
            <!-- A fixed width: the rails of all rows have the same length. -->
            <div class="flex w-32 shrink-0 justify-end">
              <RepRangeChip
                :range="ranges[exercise.exerciseId] ?? null"
                :fallback="fallbackRange"
                :subject="exercise.name"
                @click="openRange(exercise)"
              />
            </div>
          </div>
        </section>

        <AppButton @click="router.push({ name: '/mesocycles/plan' })">Done</AppButton>
      </template>
    </main>

    <RepRangeSheet
      v-model:open="sheetOpen"
      :title="target?.name ?? ''"
      :eyebrow="kind === 'template' ? 'Rep range · this template' : 'Rep range · this mesocycle'"
      :description="sheetDescription"
      :initial-range="targetRange ?? fallbackRange ?? DEFAULT_REP_RANGE"
      :reset-label="resetLabel"
      @save="applyRange"
      @reset="applyRange(null)"
    />
  </div>
</template>
