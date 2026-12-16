<script setup lang="ts">
import AppSkeleton from '@/components/AppSkeleton.vue'

/**
 * The days of the rep range page while they load. As on the loaded page, the
 * rails read as a chart. They draw themselves from left to right.
 */

/** Each row: width of the name, position and width of the range in percent. */
const GHOST_DAYS = [
  [
    { name: 'w-36', left: 13, width: 20 },
    { name: 'w-28', left: 23, width: 27 },
    { name: 'w-32', left: 23, width: 17 },
    { name: 'w-24', left: 37, width: 30 },
  ],
  [
    { name: 'w-28', left: 10, width: 17 },
    { name: 'w-36', left: 23, width: 27 },
    { name: 'w-24', left: 33, width: 33 },
  ],
] as const
</script>

<template>
  <AppSkeleton
    label="Loading the rep ranges"
    class="flex animate-fade-in flex-col gap-6"
    data-testid="rep-ranges-skeleton"
  >
    <div
      v-for="(rows, dayIndex) in GHOST_DAYS"
      :key="dayIndex"
      class="card flex flex-col p-4"
      :style="{ '--bone-delay': `${(dayIndex + 1) * 120}ms` }"
    >
      <div class="flex items-baseline justify-between gap-3 pb-1">
        <div class="display relative text-2xl">
          <span class="invisible">0</span>
          <div class="bone absolute inset-y-1.5 left-0 w-24 rounded-sm" />
        </div>
        <p class="eyebrow shrink-0 text-mist">Day {{ dayIndex + 1 }}</p>
      </div>

      <div
        v-for="(row, rowIndex) in rows"
        :key="rowIndex"
        class="flex items-center gap-3 border-t border-line py-3 last:pb-0"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div class="flex h-6 items-center">
            <div class="bone h-4 max-w-full rounded-sm" :class="row.name" />
          </div>
          <div class="relative h-1.5 overflow-hidden rounded-full bg-surface-raised">
            <div
              class="absolute inset-y-0 animate-wipe rounded-full bg-mist/25"
              :style="{
                left: `${row.left}%`,
                width: `${row.width}%`,
                animationDelay: `${(dayIndex * 4 + rowIndex) * 60}ms`,
              }"
            />
          </div>
        </div>
        <div class="flex w-32 shrink-0 justify-end">
          <div class="bone h-9 w-28 rounded-full" />
        </div>
      </div>
    </div>
  </AppSkeleton>
</template>
