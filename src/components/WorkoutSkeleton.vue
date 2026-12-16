<script setup lang="ts">
import AppSkeleton from '@/components/AppSkeleton.vue'

/**
 * The shape of a workout while it loads. The "Today" page and the workout page
 * both show it, so the move from the first page to the second is not visible.
 */

/** `hasProgress`: false when the page shows the real progress already. */
withDefaults(defineProps<{ hasProgress?: boolean }>(), { hasProgress: true })

/** One card for each exercise: width of the name, number of sets. */
const GHOST_EXERCISES = [
  { name: 'w-36', sets: 3 },
  { name: 'w-44', sets: 3 },
  { name: 'w-28', sets: 2 },
] as const
</script>

<template>
  <AppSkeleton
    label="Loading your workout"
    class="flex flex-1 flex-col"
    data-testid="workout-skeleton"
  >
    <div v-if="hasProgress" class="flex flex-col gap-2 border-b border-line px-5 py-3">
      <div class="flex items-baseline justify-between">
        <span class="eyebrow text-mist">Sets logged</span>
        <!-- The invisible text gives the placeholder the height of the real number. -->
        <div class="display relative text-xl">
          <span class="invisible">00/00</span>
          <div class="bone absolute inset-x-0 inset-y-1.5 rounded-sm" />
        </div>
      </div>
      <div class="bone h-1.5 rounded-full" />
    </div>

    <div class="flex flex-col gap-4 px-5 py-5">
      <div
        v-for="(exercise, index) in GHOST_EXERCISES"
        :key="index"
        class="card flex flex-col gap-3 p-4"
        :style="{ '--bone-delay': `${(index + 1) * 80}ms` }"
      >
        <div class="flex items-start gap-3">
          <span class="display pt-1 text-2xl tabular-nums text-mist/30">0{{ index + 1 }}</span>
          <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-[26px] items-center gap-2">
              <div class="bone h-4 max-w-full rounded-sm" :class="exercise.name" />
              <div class="bone h-[26px] w-20 shrink-0 rounded-full" />
            </div>
            <div class="flex h-7 items-center">
              <div class="bone h-3 w-16 rounded-sm" />
            </div>
          </div>
        </div>

        <div v-for="set in exercise.sets" :key="set" class="flex items-center gap-2">
          <div
            class="flex h-12 w-16 shrink-0 flex-col items-start justify-center gap-2 rounded-xl border border-line px-2.5"
            data-ghost-set
          >
            <div class="bone h-2.5 w-10 rounded-sm" />
            <div class="bone h-2 w-8 rounded-sm" />
          </div>
          <div class="bone h-12 flex-1 rounded-xl border border-line" />
          <div class="bone h-12 flex-1 rounded-xl border border-line" />
          <div class="h-12 w-12 shrink-0 rounded-xl border border-line" />
        </div>

        <div class="-mb-1 flex h-9 items-center">
          <div class="bone h-3 w-16 rounded-sm" />
        </div>
      </div>
    </div>
  </AppSkeleton>
</template>
