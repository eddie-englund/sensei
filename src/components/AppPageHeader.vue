<script setup lang="ts">
/** `loading`: a title or an eyebrow that is empty gets a placeholder of the same height. */
defineProps<{ title: string; eyebrow?: string; loading?: boolean }>()
</script>

<template>
  <header class="flex items-end gap-2 px-5 pt-6 pb-4">
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <p v-if="eyebrow" class="eyebrow text-volt">{{ eyebrow }}</p>
      <div v-else-if="loading" class="flex h-4 items-center" aria-hidden="true">
        <div class="bone h-3 w-32 rounded-sm" />
      </div>
      <!-- The invisible letter gives the placeholder the height of a real title. -->
      <div v-if="loading && !title" class="display relative text-4xl" aria-hidden="true">
        <span class="invisible">0</span>
        <div class="bone absolute inset-y-0.5 left-0 w-44 max-w-full rounded-md" />
      </div>
      <h1 v-else class="display truncate text-4xl text-chalk">{{ title }}</h1>
    </div>
    <div v-if="$slots.default" class="-mr-2 -mb-1.5 flex shrink-0 items-center">
      <slot />
    </div>
  </header>
</template>
