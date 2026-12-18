<script setup lang="ts">
// Links an exercise row with the next row, or removes that link.
defineProps<{ linked: boolean }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="eyebrow flex h-9 items-center gap-1.5 rounded-full px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
    :class="
      linked
        ? 'bg-volt font-semibold text-ink hover:bg-volt-dim'
        : 'border border-dashed border-line text-mist hover:border-volt/60 hover:text-volt'
    "
    :aria-pressed="linked"
    aria-label="Superset with the next exercise"
    @click="$emit('toggle')"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="h-3.5 w-3.5"
      aria-hidden="true"
    >
      <path d="M12 4v16M7 15l5 5 5-5" />
    </svg>
    Superset
  </button>
</template>
