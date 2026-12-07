<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'

defineProps<{ exerciseName: string }>()
const emit = defineEmits<{ 'view-history': []; swap: [] }>()
const open = defineModel<boolean>('open', { default: false })

function close() {
  open.value = false
}

function chooseViewHistory() {
  close()
  emit('view-history')
}

function chooseSwap() {
  close()
  emit('swap')
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="exerciseName" @close="close" />

    <AppSheetAction @click="chooseViewHistory"> View history </AppSheetAction>

    <AppSheetAction @click="chooseSwap"> Swap exercise </AppSheetAction>
  </AppBottomSheet>
</template>
