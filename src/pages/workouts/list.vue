<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkoutsStore } from '@/stores/workouts'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import MesocycleLengthSheet from '@/components/MesocycleLengthSheet.vue'
import MesocycleActionsSheet from '@/components/MesocycleActionsSheet.vue'
import CoachUpdateSheet from '@/components/CoachUpdateSheet.vue'
import WorkoutListSkeleton from '@/components/WorkoutListSkeleton.vue'

const router = useRouter()
const workouts = useWorkoutsStore()
const loading = ref(true)
const lengthSheetOpen = ref(false)
const actionsSheetOpen = ref(false)

const statusLabel: Record<string, string> = {
  complete: 'Done',
  current: 'Current',
  upcoming: 'Upcoming',
}

const statusTone: Record<string, 'volt' | 'done' | 'muted'> = {
  complete: 'done',
  current: 'volt',
  upcoming: 'muted',
}

onMounted(async () => {
  if (!workouts.activeMesocycle) {
    await workouts.fetchActiveMesocycle()
  }
  if (workouts.activeMesocycle && workouts.structure.length === 0) {
    await workouts.fetchActiveMesocycleStructure()
  }
  loading.value = false
})

function goToWorkout(id: string) {
  router.push({ name: '/workouts/[id]', params: { id } })
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Workouts" :eyebrow="workouts.activeMesocycle?.name" :loading="loading">
      <AppButton
        v-if="workouts.activeMesocycle"
        variant="icon"
        aria-label="Mesocycle insights"
        @click="router.push({ name: '/insights/mesocycle' })"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M4 20h16M7 20v-6M12 20V9M17 20V4" />
        </svg>
      </AppButton>
      <AppButton
        v-if="workouts.activeMesocycle"
        variant="icon"
        aria-label="Mesocycle options"
        @click="actionsSheetOpen = true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h10M18 18h2" />
          <circle cx="16" cy="6" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="16" cy="18" r="2" />
        </svg>
      </AppButton>
    </AppPageHeader>

    <MesocycleActionsSheet
      v-model:open="actionsSheetOpen"
      show-edit-length
      @edit-length="lengthSheetOpen = true"
    />
    <MesocycleLengthSheet v-model:open="lengthSheetOpen" />
    <CoachUpdateSheet :mesocycle-id="loading ? null : (workouts.activeMesocycle?.id ?? null)" />

    <main class="flex flex-1 flex-col gap-7 px-5 py-4">
      <WorkoutListSkeleton v-if="loading" />

      <template v-else>
        <section
          v-for="week in workouts.weekSummaries"
          :key="week.weekNumber"
          class="flex flex-col gap-2.5"
        >
          <div class="flex items-baseline justify-between">
            <h2 class="display text-2xl text-chalk">
              Week {{ week.weekNumber }}{{ week.isDeload ? ' · Deload' : '' }}
            </h2>
            <span class="eyebrow tabular-nums text-mist">
              {{ week.workouts.filter((w) => w.status === 'complete').length }}/{{
                week.workouts.length
              }}
            </span>
          </div>
          <div class="flex flex-col gap-2">
            <button
              v-for="workout in week.workouts"
              :key="workout.id"
              type="button"
              class="flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
              :class="
                workout.status === 'current'
                  ? 'border-volt bg-volt/10 shadow-[0_0_28px_-12px] shadow-volt'
                  : 'border-line bg-surface hover:border-volt/60'
              "
              @click="goToWorkout(workout.id)"
            >
              <span
                class="display w-8 text-xl tabular-nums"
                :class="workout.status === 'upcoming' ? 'text-mist/60' : 'text-volt'"
                aria-hidden="true"
              >
                D{{ workout.dayNumber }}
              </span>
              <span
                class="min-w-0 flex-1 truncate font-semibold"
                :class="workout.status === 'upcoming' ? 'text-chalk/70' : 'text-chalk'"
              >
                {{ workout.name }}
              </span>
              <AppBadge :tone="statusTone[workout.status]">
                {{ statusLabel[workout.status] }}
              </AppBadge>
            </button>
          </div>
        </section>

        <p v-if="workouts.weekSummaries.length === 0" class="text-sm text-mist">No workouts yet.</p>
      </template>
    </main>
  </div>
</template>
