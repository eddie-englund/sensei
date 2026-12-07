<script setup lang="ts">
defineProps<{ title: string; eyebrow?: string }>()
</script>

<template>
  <header class="flex items-end gap-2 px-5 pt-6 pb-4">
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <p v-if="eyebrow" class="eyebrow text-volt">{{ eyebrow }}</p>
      <h1 class="display truncate text-4xl text-chalk">{{ title }}</h1>
    </div>
    <div v-if="$slots.default" class="-mr-2 -mb-1.5 flex shrink-0 items-center">
      <slot />
    </div>
  </header>
</template>
