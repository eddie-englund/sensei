<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'

defineProps<{
  setNumber: number
}>()

const emit = defineEmits<{
  remove: ['week' | 'mesocycle']
}>()

const open = defineModel<boolean>('open', { default: false })

function close() {
  open.value = false
}

function chooseWeek() {
  close()
  emit('remove', 'week')
}

function chooseMesocycle() {
  close()
  emit('remove', 'mesocycle')
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="`Remove set ${setNumber}`" @close="close" />

    <AppSheetAction tone="danger" @click="chooseWeek"> Remove from this week only </AppSheetAction>

    <AppSheetAction tone="danger" @click="chooseMesocycle">
      Remove from this week and all following weeks
    </AppSheetAction>
  </AppBottomSheet>
</template>
