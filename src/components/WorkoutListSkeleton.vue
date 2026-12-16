<script setup lang="ts">
import AppSkeleton from '@/components/AppSkeleton.vue'

/**
 * The shape of the workout list while it loads. The weeks and the days always
 * count up from 1, so their numbers are real. One row has the volt frame of the
 * current workout.
 */
const GHOST_WEEKS = 3
/** Width of the name in each row of a week. */
const GHOST_WORKOUTS = ['w-24', 'w-32', 'w-20', 'w-28'] as const
</script>

<template>
  <AppSkeleton
    label="Loading your workouts"
    class="flex animate-fade-in flex-col gap-7"
    data-testid="workout-list-skeleton"
  >
    <div
      v-for="week in GHOST_WEEKS"
      :key="week"
      class="flex flex-col gap-2.5"
      :style="{ '--bone-delay': `${(week - 1) * 120}ms` }"
    >
      <div class="flex items-baseline justify-between">
        <p class="display text-2xl text-chalk">Week {{ week }}</p>
        <div class="bone h-3 w-8 rounded-sm" />
      </div>
      <div class="flex flex-col gap-2">
        <div
          v-for="(width, index) in GHOST_WORKOUTS"
          :key="index"
          class="flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3"
          :class="
            week === 1 && index === 0
              ? 'border-volt/40 bg-volt/10 [--bone-color:color-mix(in_oklab,var(--color-volt)_16%,transparent)]'
              : 'border-line bg-surface'
          "
        >
          <span class="display w-8 text-xl tabular-nums text-mist/40">D{{ index + 1 }}</span>
          <div class="flex min-w-0 flex-1">
            <div class="bone h-4 rounded-sm" :class="width" />
          </div>
          <div class="bone h-[26px] w-20 shrink-0 rounded-full" />
        </div>
      </div>
    </div>
  </AppSkeleton>
</template>
