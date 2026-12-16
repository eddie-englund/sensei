<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    /** The exercise, for the accessible names. */
    subject?: string
    min?: number
    max?: number
  }>(),
  { subject: '', min: 1, max: 20 },
)

const model = defineModel<number>({ required: true })

function change(delta: number) {
  model.value = Math.min(props.max, Math.max(props.min, model.value + delta))
}
</script>

<template>
  <div
    role="group"
    :aria-label="subject ? `Sets of ${subject}` : 'Sets'"
    class="inline-flex h-11 shrink-0 items-center rounded-xl border border-line bg-surface-raised"
  >
    <button
      type="button"
      :disabled="model <= min"
      aria-label="One set fewer"
      class="h-full w-10 rounded-l-xl text-xl text-mist outline-none transition-colors hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-30"
      @click="change(-1)"
    >
      −
    </button>
    <output class="flex min-w-11 items-baseline justify-center gap-1">
      <span class="display text-xl tabular-nums text-chalk">{{ model }}</span>
      <span class="text-xs text-mist">{{ model === 1 ? 'set' : 'sets' }}</span>
    </output>
    <button
      type="button"
      :disabled="model >= max"
      aria-label="One set more"
      class="h-full w-10 rounded-r-xl text-xl text-mist outline-none transition-colors hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-30"
      @click="change(1)"
    >
      +
    </button>
  </div>
</template>
