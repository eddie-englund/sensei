<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'
import SetStepper from '@/components/SetStepper.vue'

export type AddScope = 'workout' | 'workout_and_later'

const props = defineProps<{
  workoutName: string
  /** The exercises that the workout has now. An exercise can be added only one time. */
  presentExerciseIds: string[]
  /** The last week has no later weeks to choose. */
  isLastWeek: boolean
  busy?: boolean
  errorMessage?: string
}>()

const emit = defineEmits<{
  add: [{ exerciseId: string; sets: number; scope: AddScope }]
}>()

const open = defineModel<boolean>('open', { default: false })

const exerciseId = ref<string | null>(null)
const sets = ref(2)
const scope = ref<AddScope>('workout_and_later')

watch(open, (isOpen) => {
  if (!isOpen) return
  exerciseId.value = null
  sets.value = 2
  scope.value = 'workout_and_later'
})

const isPresent = computed(
  () => exerciseId.value !== null && props.presentExerciseIds.includes(exerciseId.value),
)

const scopeOptions: { value: AddScope; label: string }[] = [
  { value: 'workout_and_later', label: 'This week and all later weeks' },
  { value: 'workout', label: 'This week only' },
]

function add() {
  if (!exerciseId.value || isPresent.value) return
  emit('add', {
    exerciseId: exerciseId.value,
    sets: sets.value,
    scope: props.isLastWeek ? 'workout' : scope.value,
  })
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader title="Add exercise" :eyebrow="workoutName" @close="open = false" />

    <div class="flex items-center gap-2">
      <ExercisePicker v-model="exerciseId" class="min-w-0 flex-1" />
      <SetStepper v-model="sets" />
    </div>
    <p v-if="isPresent" class="-mt-2 text-sm text-ember" role="alert">
      This exercise is already in the workout.
    </p>

    <div v-if="!isLastWeek" class="flex flex-col" role="radiogroup" aria-label="Weeks to change">
      <label
        v-for="option in scopeOptions"
        :key="option.value"
        class="flex min-h-11 items-center gap-3 text-sm text-chalk"
      >
        <input v-model="scope" type="radio" :value="option.value" class="h-5 w-5 accent-volt" />
        {{ option.label }}
      </label>
    </div>

    <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

    <AppButton :disabled="!exerciseId || isPresent || busy" @click="add">
      {{ busy ? 'Adding…' : 'Add to workout' }}
    </AppButton>
  </AppBottomSheet>
</template>
