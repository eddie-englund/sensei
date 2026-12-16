<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'

withDefaults(
  defineProps<{
    exerciseName: string
    feedbackAvailable?: boolean
    /** The rep range that applies to the exercise, for example "8–12". */
    repRangeLabel?: string
    /** False: it is the only exercise, or the workout is complete. */
    removable?: boolean
  }>(),
  { feedbackAvailable: false, repRangeLabel: '', removable: false },
)
const emit = defineEmits<{
  'view-history': []
  swap: []
  feedback: []
  'rep-range': []
  remove: []
}>()
const open = defineModel<boolean>('open', { default: false })

function close() {
  open.value = false
}

function chooseViewHistory() {
  close()
  emit('view-history')
}

function chooseFeedback() {
  close()
  emit('feedback')
}

function chooseRepRange() {
  close()
  emit('rep-range')
}

function chooseSwap() {
  close()
  emit('swap')
}

function chooseRemove() {
  close()
  emit('remove')
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="exerciseName" @close="close" />

    <AppSheetAction @click="chooseViewHistory"> View history </AppSheetAction>

    <AppSheetAction v-if="feedbackAvailable" @click="chooseFeedback">
      Feedback and joint pain
    </AppSheetAction>

    <AppSheetAction @click="chooseRepRange">
      Rep range
      <span v-if="repRangeLabel" class="display shrink-0 text-xl tabular-nums text-mist">
        {{ repRangeLabel }}
      </span>
    </AppSheetAction>

    <AppSheetAction @click="chooseSwap"> Swap exercise </AppSheetAction>

    <AppSheetAction v-if="removable" tone="danger" @click="chooseRemove">
      Remove exercise
    </AppSheetAction>
  </AppBottomSheet>
</template>
