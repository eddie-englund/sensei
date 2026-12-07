<script setup lang="ts">
import { watch } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkoutsStore } from '@/stores/workouts'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'

const props = defineProps<{
  currentWorkoutId: string | null
}>()

const open = defineModel<boolean>('open', { default: false })

const router = useRouter()
const workouts = useWorkoutsStore()

function close() {
  open.value = false
}

async function ensureStructureLoaded() {
  if (!workouts.activeMesocycle) await workouts.fetchActiveMesocycle()
  if (workouts.activeMesocycle && workouts.structure.length === 0) {
    await workouts.fetchActiveMesocycleStructure()
  }
}

watch(open, (isOpen) => {
  if (isOpen) ensureStructureLoaded()
})

function goToWorkout(id: string) {
  if (id !== props.currentWorkoutId) {
    router.push({ name: '/workouts/[id]', params: { id } })
  }
  close()
}

const statusPillClass: Record<string, string> = {
  complete: 'border border-volt/40 bg-volt/10 text-volt',
  current: 'bg-volt text-ink',
  upcoming: 'border border-line bg-surface-raised text-mist',
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader title="Jump to workout" @close="close" />

    <div class="-mx-1 flex flex-1 flex-col gap-5 overflow-y-auto px-1 py-1">
      <div
        v-for="week in workouts.weekSummaries"
        :key="week.weekNumber"
        class="flex flex-col gap-2"
      >
        <h2 class="eyebrow text-mist">
          Week {{ week.weekNumber }}{{ week.isDeload ? ' · Deload' : '' }}
        </h2>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="workout in week.workouts"
            :key="workout.id"
            type="button"
            :aria-label="`Week ${week.weekNumber} Day ${workout.dayNumber} — ${workout.status}`"
            class="display h-12 min-w-14 rounded-xl px-3 text-xl tabular-nums transition-colors"
            :class="[
              statusPillClass[workout.status],
              workout.id === currentWorkoutId
                ? 'ring-2 ring-chalk ring-offset-2 ring-offset-surface'
                : '',
            ]"
            @click="goToWorkout(workout.id)"
          >
            D{{ workout.dayNumber }}
          </button>
        </div>
      </div>

      <p v-if="workouts.weekSummaries.length === 0" class="text-sm text-mist">No workouts yet.</p>
    </div>
  </AppBottomSheet>
</template>
