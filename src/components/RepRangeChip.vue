<script setup lang="ts">
import { computed } from 'vue'
import { formatRepRange, type RepRange } from '@/utils/repGuidelines'

const props = withDefaults(
  defineProps<{
    /** The range set for the exercise. Null: no range is set. */
    range: RepRange | null
    /** The range that applies when no range is set, for example the global range. */
    fallback?: RepRange | null
    /** The exercise, for the accessible name. */
    subject?: string
    disabled?: boolean
  }>(),
  { fallback: null, subject: '', disabled: false },
)

const shown = computed(() => props.range ?? props.fallback)

const label = computed(() => {
  const subject = props.subject ? `Rep range of ${props.subject}` : 'Rep range'
  if (props.range) return `${subject}: ${formatRepRange(props.range)} reps. Press to change.`
  if (props.fallback) {
    return `${subject}: not set, the global range of ${formatRepRange(props.fallback)} reps applies. Press to set.`
  }
  return `${subject}: not set. Press to set.`
})
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :aria-label="label"
    :data-rep-range="range ? formatRepRange(range) : ''"
    class="eyebrow inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40"
    :class="
      range
        ? 'border-volt/50 bg-volt/10 font-semibold text-volt hover:bg-volt/20'
        : 'border-dashed border-line text-mist enabled:hover:border-volt/60 enabled:hover:text-volt'
    "
  >
    <!-- A small copy of the rail in the rep range sheet: filled when a range is set. -->
    <span class="relative h-1 w-4 rounded-full bg-current/25" aria-hidden="true">
      <span v-if="range" class="absolute inset-y-0 right-1 left-1 rounded-full bg-current" />
    </span>
    {{ shown ? `${formatRepRange(shown)} reps` : 'Rep range' }}
  </button>
</template>
