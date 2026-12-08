<script setup lang="ts" generic="T extends string | number">
defineProps<{
  /** Accessible name of the group. */
  label: string
  options: readonly { value: T; label: string; count?: number }[]
  size?: 'md' | 'sm'
}>()

const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    role="group"
    :aria-label="label"
    class="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-line bg-surface p-1"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      class="flex items-center justify-center gap-2 rounded-lg px-2 font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
      :class="[
        size === 'sm' ? 'min-h-8 text-xs' : 'min-h-10 text-sm',
        model === option.value
          ? 'bg-volt text-ink'
          : 'text-mist hover:bg-surface-raised hover:text-chalk',
      ]"
      @click="model = option.value"
    >
      {{ option.label }}
      <span
        v-if="option.count !== undefined"
        class="font-mono text-xs tabular-nums"
        :class="model === option.value ? 'text-ink/60' : 'text-mist/70'"
      >
        {{ option.count }}
      </span>
    </button>
  </div>
</template>
