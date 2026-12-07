<script setup lang="ts">
import AppButton from '@/components/AppButton.vue'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
  }>(),
  { confirmLabel: 'Continue', cancelLabel: 'Cancel', danger: false },
)

defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[60] animate-fade-in bg-ink/80 backdrop-blur-sm"
      @click="$emit('cancel')"
    />
    <div
      v-if="open"
      role="alertdialog"
      aria-modal="true"
      class="fixed inset-x-4 top-1/3 z-[70] flex animate-sheet-up flex-col gap-5 rounded-3xl border border-line bg-surface p-5 shadow-[0_24px_60px_-20px] shadow-ink sm:inset-x-auto sm:left-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2"
    >
      <div class="flex flex-col gap-2">
        <p class="display text-2xl text-chalk">{{ title }}</p>
        <p class="text-sm leading-relaxed text-mist">{{ message }}</p>
      </div>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" @click="$emit('cancel')">{{ cancelLabel }}</AppButton>
        <AppButton :variant="danger ? 'danger' : 'primary'" @click="$emit('confirm')">
          {{ confirmLabel }}
        </AppButton>
      </div>
    </div>
  </Teleport>
</template>
