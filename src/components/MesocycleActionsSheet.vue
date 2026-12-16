<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkoutsStore } from '@/stores/workouts'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'

withDefaults(defineProps<{ showEditLength?: boolean }>(), { showEditLength: false })
const emit = defineEmits<{ 'edit-length': [] }>()
const open = defineModel<boolean>('open', { default: false })

const router = useRouter()
const workouts = useWorkoutsStore()

const ending = ref(false)
const errorMessage = ref('')
const showEndConfirm = ref(false)
const showEndConfirmFinal = ref(false)

function close() {
  open.value = false
}

watch(open, async (isOpen) => {
  if (!isOpen) return
  errorMessage.value = ''
  // Some call sites (e.g. an in-progress workout page) never need
  // activeMesocycle for their own rendering, so it may not be loaded yet.
  if (!workouts.activeMesocycle) await workouts.fetchActiveMesocycle()
})

function chooseEditLength() {
  close()
  emit('edit-length')
}

function chooseEditExercises() {
  if (!workouts.activeMesocycle) return
  close()
  router.push({ name: '/mesocycles/edit', query: { mesocycle: workouts.activeMesocycle.id } })
}

function confirmEndFirst() {
  showEndConfirm.value = false
  showEndConfirmFinal.value = true
}

async function confirmEndFinal() {
  showEndConfirmFinal.value = false
  ending.value = true
  errorMessage.value = ''

  const { error } = await workouts.endMesocycle()

  ending.value = false

  if (error) {
    errorMessage.value = error.message || 'Could not end mesocycle.'
    return
  }

  close()
  router.push({ name: '/' })
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader title="Mesocycle options" @close="close" />

    <AppSheetAction :disabled="!workouts.activeMesocycle" @click="chooseEditExercises">
      Edit exercises
    </AppSheetAction>

    <AppSheetAction v-if="showEditLength" @click="chooseEditLength">
      Edit mesocycle length
    </AppSheetAction>

    <AppSheetAction tone="danger" :disabled="ending" @click="showEndConfirm = true">
      {{ ending ? 'Ending…' : 'End mesocycle' }}
    </AppSheetAction>

    <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>
  </AppBottomSheet>

  <AppConfirmDialog
    :open="showEndConfirm"
    title="End mesocycle early?"
    :message="`End ${workouts.activeMesocycle?.name ?? 'this mesocycle'} now? Any remaining workouts in it will be left incomplete.`"
    confirm-label="End mesocycle"
    danger
    @confirm="confirmEndFirst"
    @cancel="showEndConfirm = false"
  />

  <AppConfirmDialog
    :open="showEndConfirmFinal"
    title="Are you sure?"
    message="This can't be undone. You won't be able to log any more sets in this mesocycle."
    confirm-label="Yes, end it"
    danger
    @confirm="confirmEndFinal"
    @cancel="showEndConfirmFinal = false"
  />
</template>
