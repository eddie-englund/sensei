<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'

defineProps<{
  exerciseName: string
  hasLoggedSets: boolean
  /** The last week has no later weeks to choose. */
  isLastWeek: boolean
  busy?: boolean
  errorMessage?: string
}>()

defineEmits<{ remove: ['workout' | 'workout_and_later'] }>()

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="`Remove ${exerciseName}`" @close="open = false" />

    <p
      v-if="hasLoggedSets"
      class="rounded-xl border border-ember/50 bg-ember/10 px-4 py-3 text-sm text-chalk"
    >
      The sets that you logged for this exercise in this workout are deleted too.
    </p>

    <AppSheetAction tone="danger" :disabled="busy" @click="$emit('remove', 'workout')">
      Remove from this week only
    </AppSheetAction>
    <AppSheetAction
      v-if="!isLastWeek"
      tone="danger"
      :disabled="busy"
      @click="$emit('remove', 'workout_and_later')"
    >
      Remove from this week and all later weeks
    </AppSheetAction>

    <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>
  </AppBottomSheet>
</template>
