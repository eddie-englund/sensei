<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import type { SetMarker } from '@/stores/workouts'

const props = defineProps<{
  setNumber: number
  isSkipped: boolean
  isLogged: boolean
  isTrailingSet: boolean
  marker: SetMarker | null
}>()

const emit = defineEmits<{
  skip: []
  unskip: []
  remove: []
  'set-marker': [SetMarker | null]
}>()

const open = defineModel<boolean>('open', { default: false })

function close() {
  open.value = false
}

function chooseSkip() {
  close()
  emit('skip')
}

function chooseUnskip() {
  close()
  emit('unskip')
}

function chooseRemove() {
  close()
  emit('remove')
}

function chooseMarker(marker: SetMarker) {
  close()
  emit('set-marker', marker)
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="`Set ${setNumber}`" @close="close" />

    <AppSheetAction v-if="!props.isLogged && !props.isSkipped" @click="chooseSkip">
      Skip set
    </AppSheetAction>

    <AppSheetAction v-if="props.isSkipped" @click="chooseUnskip"> Unskip set </AppSheetAction>

    <AppSheetAction
      v-if="props.isTrailingSet && !props.isLogged"
      tone="danger"
      @click="chooseRemove"
    >
      Remove set
    </AppSheetAction>

    <AppSheetAction @click="chooseMarker('myrep')">
      Myrep
      <svg
        v-if="props.marker === 'myrep'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5 text-volt"
      >
        <path d="M5 13l4 4L19 7" />
      </svg>
    </AppSheetAction>

    <AppSheetAction @click="chooseMarker('myrep_match')">
      Myrep match
      <svg
        v-if="props.marker === 'myrep_match'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5 text-volt"
      >
        <path d="M5 13l4 4L19 7" />
      </svg>
    </AppSheetAction>
  </AppBottomSheet>
</template>
