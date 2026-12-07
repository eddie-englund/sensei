<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'volt' | 'done' | 'muted' }>(), { tone: 'muted' })

const toneClasses = {
  volt: 'bg-volt text-ink',
  done: 'border border-volt/40 text-volt',
  muted: 'border border-line text-mist',
}
</script>

<template>
  <span
    class="eyebrow inline-flex shrink-0 items-center rounded-full px-2.5 py-1 font-semibold"
    :class="toneClasses[tone]"
  >
    <slot />
  </span>
</template>
