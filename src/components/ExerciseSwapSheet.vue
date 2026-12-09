<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'
import { useExerciseSlot } from '@/composables/useExerciseSlot'

type SwapScope = 'week' | 'mesocycle' | 'later'

const props = withDefaults(
  defineProps<{
    exerciseName: string
    currentExerciseId: string
    hasLoggedSets: boolean
    /** Why the app recommends a swap. Adds the "later weeks only" scope. */
    recommendation?: string | null
  }>(),
  { recommendation: null },
)

const emit = defineEmits<{
  swap: [{ newExerciseId: string; scope: SwapScope }]
}>()

const open = defineModel<boolean>('open', { default: false })

const selectedExerciseId = ref<string | null>(null)
const scope = ref<SwapScope>('week')
const showConfirm = ref(false)

const { muscleGroupOf } = useExerciseSlot()

/** The picker shows the exercises of the same muscle group first. */
const muscleGroup = computed(() => muscleGroupOf(props.currentExerciseId) ?? null)

const canSwap = computed(
  () => selectedExerciseId.value !== null && selectedExerciseId.value !== props.currentExerciseId,
)

function close() {
  open.value = false
}

watch(
  open,
  (isOpen) => {
    if (isOpen) {
      selectedExerciseId.value = null
      scope.value = props.recommendation ? 'later' : 'week'
      showConfirm.value = false
    }
  },
  { immediate: true },
)

function performSwap() {
  if (!selectedExerciseId.value) return
  emit('swap', { newExerciseId: selectedExerciseId.value, scope: scope.value })
  close()
}

function attemptSwap() {
  if (!canSwap.value) return
  // A swap from later weeks keeps the sets logged this week.
  if (props.hasLoggedSets && scope.value !== 'later') {
    showConfirm.value = true
    return
  }
  performSwap()
}

function confirmSwap() {
  showConfirm.value = false
  performSwap()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="`Swap ${exerciseName}`" @close="close" />

    <p
      v-if="recommendation"
      class="rounded-xl border border-ember/50 bg-ember/10 px-4 py-3 text-sm text-chalk"
    >
      {{ recommendation }}
    </p>

    <ExercisePicker v-model="selectedExerciseId" :muscle-group="muscleGroup" allow-all-muscles />

    <div class="flex flex-col">
      <label v-if="recommendation" class="flex min-h-11 items-center gap-3 text-sm text-chalk">
        <input v-model="scope" type="radio" value="later" class="h-5 w-5 accent-volt" />
        Later weeks only
      </label>
      <label class="flex min-h-11 items-center gap-3 text-sm text-chalk">
        <input v-model="scope" type="radio" value="week" class="h-5 w-5 accent-volt" />
        This week only
      </label>
      <label class="flex min-h-11 items-center gap-3 text-sm text-chalk">
        <input v-model="scope" type="radio" value="mesocycle" class="h-5 w-5 accent-volt" />
        This week and the rest of the mesocycle
      </label>
    </div>

    <AppButton :disabled="!canSwap" @click="attemptSwap">Swap exercise</AppButton>
  </AppBottomSheet>

  <AppConfirmDialog
    :open="showConfirm"
    title="Swap exercise?"
    message="Sets already logged for this exercise will be cleared."
    confirm-label="Swap exercise"
    danger
    @confirm="confirmSwap"
    @cancel="showConfirm = false"
  />
</template>
