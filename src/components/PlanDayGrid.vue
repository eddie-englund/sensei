<script setup lang="ts">
import { computed } from 'vue'
import type { PlanDayState } from '@/utils/planEdits'

/** A small map of a mesocycle: one column for each week, one cell for each day. */
const props = withDefaults(defineProps<{ days: PlanDayState[]; size?: 'sm' | 'md' }>(), {
  size: 'sm',
})

const weeks = computed(() => {
  const map = new Map<number, PlanDayState[]>()
  for (const day of props.days) map.set(day.week, [...(map.get(day.week) ?? []), day])
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([week, days]) => ({ week, days: days.sort((a, b) => a.day - b.day) }))
})

const cellClass = {
  completed: 'bg-mist/50',
  changed: 'bg-volt shadow-[0_0_8px_-1px] shadow-volt/70',
  kept: 'border border-dashed border-chalk/70',
  same: 'border border-line bg-surface-raised',
}
</script>

<template>
  <div class="flex" :class="size === 'md' ? 'gap-1.5' : 'gap-1'" aria-hidden="true">
    <div
      v-for="{ week, days: weekDays } in weeks"
      :key="week"
      class="flex flex-col"
      :class="size === 'md' ? 'max-w-9 flex-1 gap-1.5' : 'gap-1'"
    >
      <span
        v-for="day in weekDays"
        :key="day.day"
        class="transition-colors duration-300"
        :class="[cellClass[day.state], size === 'md' ? 'h-3 rounded' : 'h-2 w-2.5 rounded-xs']"
        :data-day-state="day.state"
      />
    </div>
  </div>
</template>
