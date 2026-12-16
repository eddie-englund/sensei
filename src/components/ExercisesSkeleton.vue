<script setup lang="ts">
import { MUSCLE_GROUPS, optionLabel } from '@/utils/exerciseOptions'
import AppSkeleton from '@/components/AppSkeleton.vue'

/**
 * The shape of the exercise library while it loads. The sections come in the
 * order of MUSCLE_GROUPS, so the titles are the real titles.
 */

/** The rows of each section: width of the name, width of the details. */
const GHOST_SECTIONS = [
  [
    { name: 'w-36', details: 'w-16' },
    { name: 'w-44', details: 'w-40' },
    { name: 'w-32', details: 'w-20' },
    { name: 'w-40', details: 'w-28' },
  ],
  [
    { name: 'w-28', details: 'w-32' },
    { name: 'w-40', details: 'w-20' },
    { name: 'w-36', details: 'w-24' },
  ],
  [
    { name: 'w-44', details: 'w-20' },
    { name: 'w-32', details: 'w-36' },
  ],
] as const

const sections = GHOST_SECTIONS.map((rows, index) => ({ group: MUSCLE_GROUPS[index]!, rows }))
</script>

<template>
  <AppSkeleton
    label="Loading the exercises"
    class="flex animate-fade-in flex-col gap-7"
    data-testid="exercises-skeleton"
  >
    <div
      v-for="(section, index) in sections"
      :key="section.group"
      class="flex flex-col gap-2.5"
      :style="{ '--bone-delay': `${index * 120}ms` }"
    >
      <div class="flex items-baseline gap-3">
        <p class="display text-2xl text-chalk">{{ optionLabel(section.group) }}</p>
        <span class="h-px flex-1 translate-y-[-0.3rem] bg-line" />
        <div class="bone h-3 w-5 rounded-sm" />
      </div>
      <div class="card divide-y divide-line overflow-hidden">
        <div
          v-for="(row, rowIndex) in section.rows"
          :key="rowIndex"
          class="flex min-h-16 items-center gap-3 py-3 pr-3 pl-4"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex h-6 items-center">
              <div class="bone h-4 max-w-full rounded-sm" :class="row.name" />
            </div>
            <div class="flex h-4 items-center">
              <div class="bone h-3 max-w-full rounded-sm" :class="row.details" />
            </div>
          </div>
          <div class="bone h-4 w-4 shrink-0 rounded-sm" />
        </div>
      </div>
    </div>
  </AppSkeleton>
</template>
