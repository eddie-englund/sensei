<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'

const props = defineProps<{
  exerciseName: string
  currentExerciseId: string
  hasLoggedSets: boolean
}>()

const emit = defineEmits<{
  swap: [{ newExerciseId: string; scope: 'week' | 'mesocycle' }]
}>()

const open = defineModel<boolean>('open', { default: false })

const selectedExerciseId = ref<string | null>(null)
const scope = ref<'week' | 'mesocycle'>('week')
const showConfirm = ref(false)

const canSwap = computed(
  () => selectedExerciseId.value !== null && selectedExerciseId.value !== props.currentExerciseId,
)

function close() {
  open.value = false
}

watch(open, (isOpen) => {
  if (isOpen) {
    selectedExerciseId.value = null
    scope.value = 'week'
    showConfirm.value = false
  }
})

function performSwap() {
  if (!selectedExerciseId.value) return
  emit('swap', { newExerciseId: selectedExerciseId.value, scope: scope.value })
  close()
}

function attemptSwap() {
  if (!canSwap.value) return
  if (props.hasLoggedSets) {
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

    <ExercisePicker v-model="selectedExerciseId" />

    <div class="flex flex-col">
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
