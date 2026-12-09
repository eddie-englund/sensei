<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'
import MuscleGroupPicker from '@/components/MuscleGroupPicker.vue'
import RepRangeChip from '@/components/RepRangeChip.vue'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import { useBuilderRepRanges } from '@/composables/useBuilderRepRanges'
import { DEFAULT_REP_RANGE } from '@/utils/repGuidelines'
import { useExerciseSlot } from '@/composables/useExerciseSlot'

interface BuilderExercise {
  key: string
  /** The muscle group that this row trains. The exercise list shows only this group. */
  muscleGroup: string | null
  exerciseId: string | null
  targetSets: number
}

interface BuilderWorkout {
  key: string
  name: string
  exercises: BuilderExercise[]
}

const router = useRouter()
const auth = useAuthStore()
const { setMuscleGroup, setExercise } = useExerciseSlot()

const name = ref('')
const description = ref('')
const weekCount = ref(4)
const saving = ref(false)
const errorMessage = ref('')

// The rep range of each exercise in this template. Empty: the template gives no range.
const {
  sheetOpen: repRangeSheetOpen,
  targetName: repRangeTargetName,
  targetRange: repRangeTargetRange,
  rangeOf: repRangeOf,
  openFor: openRepRange,
  saveTarget: saveRepRange,
  clearTarget: clearRepRange,
} = useBuilderRepRanges()

function newExercise(): BuilderExercise {
  return { key: crypto.randomUUID(), muscleGroup: null, exerciseId: null, targetSets: 2 }
}

function newWorkout(): BuilderWorkout {
  return { key: crypto.randomUUID(), name: '', exercises: [newExercise()] }
}

const workouts = ref<BuilderWorkout[]>([newWorkout()])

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
}

async function save() {
  errorMessage.value = ''

  if (!name.value.trim()) {
    errorMessage.value = 'Name your template before saving.'
    return
  }
  if (weekCount.value < 1) {
    errorMessage.value = 'A template needs at least one week.'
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

  await persistTemplate()
}

async function persistTemplate() {
  saving.value = true
  let templateId: string | null = null

  try {
    const { data: template, error: templateError } = await supabase
      .from('mesocycle_templates')
      .insert({
        name: name.value.trim(),
        description: description.value.trim() || null,
        created_by: auth.user!.id,
      })
      .select('id')
      .single()

    if (templateError || !template) throw templateError ?? new Error('Could not create template.')
    templateId = template.id

    const weekRows = Array.from({ length: weekCount.value }, (_, weekIndex) => ({
      mesocycle_template_id: templateId,
      week_number: weekIndex + 1,
      is_deload: weekIndex === weekCount.value - 1,
    }))

    const { data: insertedWeeks, error: weeksError } = await supabase
      .from('mesocycle_template_weeks')
      .insert(weekRows)
      .select('id,week_number')

    if (weeksError || !insertedWeeks) throw weeksError ?? new Error('Could not create weeks.')

    const weekIdByNumber = new Map<number, string>(
      insertedWeeks.map((week) => [week.week_number, week.id]),
    )

    const workoutRows = Array.from({ length: weekCount.value }, (_, weekIndex) =>
      workouts.value.map((workout, workoutIndex) => ({
        mesocycle_template_week_id: weekIdByNumber.get(weekIndex + 1),
        day_number: workoutIndex + 1,
        name: workout.name.trim() || `Day ${workoutIndex + 1}`,
      })),
    ).flat()

    const { data: insertedWorkouts, error: workoutsError } = await supabase
      .from('mesocycle_template_workouts')
      .insert(workoutRows)
      .select('id,mesocycle_template_week_id,day_number')

    if (workoutsError || !insertedWorkouts)
      throw workoutsError ?? new Error('Could not create workouts.')

    const workoutIdByKey = new Map<string, string>(
      insertedWorkouts.map((workout) => [
        `${workout.mesocycle_template_week_id}:${workout.day_number}`,
        workout.id,
      ]),
    )

    const exerciseRows = Array.from({ length: weekCount.value }, (_, weekIndex) => {
      const weekId = weekIdByNumber.get(weekIndex + 1)
      return workouts.value.flatMap((workout, workoutIndex) => {
        const workoutId = workoutIdByKey.get(`${weekId}:${workoutIndex + 1}`)
        return workout.exercises.map((exercise, exerciseIndex) => ({
          mesocycle_template_workout_id: workoutId,
          exercise_id: exercise.exerciseId,
          order_index: exerciseIndex,
          target_sets: exercise.targetSets,
          min_reps: repRangeOf(exercise.exerciseId)?.min ?? null,
          max_reps: repRangeOf(exercise.exerciseId)?.max ?? null,
        }))
      })
    }).flat()

    if (exerciseRows.length > 0) {
      const { error: exercisesError } = await supabase
        .from('mesocycle_template_workout_exercises')
        .insert(exerciseRows)

      if (exercisesError) throw exercisesError
    }

    router.push({ name: '/mesocycles/plan' })
  } catch (error) {
    if (templateId) {
      await supabase.from('mesocycle_templates').delete().eq('id', templateId)
    }
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not save template. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Build template" eyebrow="Coach tools" />

    <main class="flex flex-1 flex-col gap-6 px-5 py-4">
      <div class="flex flex-col gap-2">
        <label for="template-name" class="eyebrow text-mist">Template name</label>
        <input
          id="template-name"
          v-model="name"
          type="text"
          placeholder="e.g. Push Pull Legs — Spring block"
          class="field w-full px-4 py-3"
        />
      </div>

      <div class="flex flex-col gap-2">
        <label for="template-description" class="eyebrow text-mist">Description</label>
        <textarea
          id="template-description"
          v-model="description"
          rows="2"
          placeholder="What is this template for?"
          class="field w-full px-4 py-3"
        />
      </div>

      <div class="card flex flex-col gap-2 p-4">
        <label for="week-count" class="eyebrow text-mist">Total weeks</label>
        <input
          id="week-count"
          v-model.number="weekCount"
          type="number"
          min="1"
          class="field display h-14 w-24 px-3 text-center text-3xl tabular-nums text-volt"
        />
        <p class="text-sm text-mist">Week {{ weekCount }} will be a deload.</p>
      </div>

      <div class="flex flex-col gap-4">
        <p class="text-sm text-mist">
          These exercises repeat every week of the template, including the deload week. Anyone
          starting a mesocycle from this template can still change them. Set the muscle group of
          each row first. Then the exercise list shows only the exercises for that muscle group.
        </p>
        <p class="text-sm text-mist">
          Tap the <span class="text-chalk">rep range</span> chip of an exercise to recommend a rep
          range. A mesocycle started from this template gets the range. Without one, the global
          range of the user applies.
        </p>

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

          <div
            v-for="exercise in workout.exercises"
            :key="exercise.key"
            class="flex flex-col gap-2"
            data-exercise-row
          >
            <div class="flex items-center gap-2">
              <MuscleGroupPicker
                :model-value="exercise.muscleGroup"
                class="w-36"
                @update:model-value="setMuscleGroup(exercise, $event)"
              />
              <RepRangeChip
                :range="repRangeOf(exercise.exerciseId)"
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
            <div class="flex items-center gap-2">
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
          </div>

          <AppButton variant="secondary" @click="addExercise(workout)">Add exercise</AppButton>
        </div>

        <AppButton variant="secondary" @click="addWorkout">Add workout</AppButton>
      </div>

      <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

      <AppButton :disabled="saving" @click="save">
        {{ saving ? 'Saving…' : 'Save template' }}
      </AppButton>
    </main>

    <RepRangeSheet
      v-model:open="repRangeSheetOpen"
      :title="repRangeTargetName"
      eyebrow="Rep range · this template"
      description="A mesocycle started from this template gets this range for the exercise. The user can change it."
      :initial-range="repRangeTargetRange ?? DEFAULT_REP_RANGE"
      :reset-label="repRangeTargetRange ? 'Remove the range' : ''"
      @save="saveRepRange"
      @reset="clearRepRange"
    />
  </div>
</template>
