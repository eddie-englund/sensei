<script setup lang="ts">
import { ref, watch } from 'vue'
import { useWorkoutsStore } from '@/stores/workouts'
import type { ExerciseHistoryEntry } from '@/stores/workouts'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSkeleton from '@/components/AppSkeleton.vue'

const props = defineProps<{
  exerciseId: string
  exerciseName: string
}>()

const open = defineModel<boolean>('open', { default: false })

const workouts = useWorkoutsStore()
const loading = ref(false)
const entries = ref<ExerciseHistoryEntry[]>([])

function close() {
  open.value = false
}

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    loading.value = true
    entries.value = await workouts.fetchExerciseHistory(props.exerciseId)
    loading.value = false
  },
  { immediate: true },
)

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="exerciseName" @close="close" />

    <AppSkeleton
      v-if="loading"
      label="Loading the history"
      class="flex flex-col gap-4 overflow-hidden [--bone-color:var(--color-line)]"
    >
      <div
        v-for="entry in 2"
        :key="entry"
        class="flex flex-col gap-1 rounded-xl border border-line bg-surface-raised p-4"
        :style="{ '--bone-delay': `${(entry - 1) * 120}ms` }"
      >
        <div class="bone my-0.5 h-3 w-40 rounded-sm" />
        <div class="bone mt-0.5 mb-1.5 h-3 w-20 rounded-sm" />
        <div v-for="set in 3" :key="set" class="bone my-1.5 h-4 w-24 rounded-sm" />
      </div>
    </AppSkeleton>

    <p v-else-if="entries.length === 0" class="text-sm text-mist">
      No sets logged yet for this exercise.
    </p>

    <div v-else class="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
      <div
        v-for="entry in entries"
        :key="entry.mesocycleWorkoutExerciseId"
        class="flex flex-col gap-1 rounded-xl border border-line bg-surface-raised p-4"
      >
        <p class="eyebrow text-volt">
          {{ entry.mesocycleName }} · Week {{ entry.weekNumber
          }}{{ entry.isDeload ? ' · Deload' : '' }}
        </p>
        <p class="mb-1 text-xs text-mist">{{ formatDate(entry.loggedAt) }}</p>
        <p
          v-for="set in entry.sets"
          :key="set.setNumber"
          class="display text-xl tabular-nums text-chalk"
        >
          {{ set.weight }} × {{ set.reps }}
        </p>
      </div>
    </div>
  </AppBottomSheet>
</template>
