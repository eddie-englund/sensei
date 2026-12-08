<script setup lang="ts">
import AppButton from '@/components/AppButton.vue'

withDefaults(defineProps<{ title: string; eyebrow?: string }>(), { eyebrow: '' })
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <div class="flex min-w-0 flex-col gap-1">
      <span v-if="eyebrow" class="eyebrow truncate text-volt">{{ eyebrow }}</span>
      <span class="display min-w-0 truncate text-2xl text-chalk">{{ title }}</span>
    </div>
    <AppButton variant="icon" aria-label="Close" class="-mr-2" @click="$emit('close')">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </AppButton>
  </div>
</template>
