<script setup lang="ts">
/**
 * The frame of a skeleton. A screen reader gets only the label. The blocks in
 * the slot are for the eye. The class at the call site sets the layout of the
 * blocks: the frame adds no boxes between itself and the slot.
 */
defineProps<{ label: string }>()
</script>

<template>
  <div role="status">
    <span class="sr-only">{{ label }}</span>
    <div aria-hidden="true" class="contents">
      <slot />
    </div>
  </div>
</template>
