<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ value: number; max: number; label: string }>()

const percent = computed(() => {
  if (props.max <= 0) return 0
  return Math.min(100, Math.max(0, (props.value / props.max) * 100))
})
</script>

<template>
  <div
    role="progressbar"
    :aria-label="label"
    aria-valuemin="0"
    :aria-valuemax="max"
    :aria-valuenow="value"
    class="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised"
  >
    <div
      class="h-full rounded-full bg-volt shadow-[0_0_12px] shadow-volt/60 transition-[width] duration-500 ease-out"
      :style="{ width: `${percent}%` }"
    />
  </div>
</template>
