<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'default' | 'danger'; disabled?: boolean }>(), {
  tone: 'default',
  disabled: false,
})

const toneClasses = {
  default: 'text-chalk hover:border-volt/50 hover:text-volt',
  danger: 'font-medium text-ember hover:border-ember/50',
}
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    class="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised px-4 py-3 text-left text-base outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40"
    :class="toneClasses[tone]"
  >
    <slot />
  </button>
</template>
