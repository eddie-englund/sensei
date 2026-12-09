<script setup lang="ts">
import { ref } from 'vue'
import { MUSCLE_GROUPS, optionLabel } from '@/utils/exerciseOptions'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'

defineProps<{ modelValue: string | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const isOpen = ref(false)

function select(group: string) {
  emit('update:modelValue', group)
  isOpen.value = false
}
</script>

<template>
  <div>
    <button
      type="button"
      class="eyebrow flex h-11 w-full items-center justify-between gap-1.5 rounded-xl border px-3 transition-colors hover:border-volt/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt/50"
      :class="
        modelValue
          ? 'border-volt/40 bg-volt/10 font-semibold text-volt'
          : 'border-dashed border-line text-mist'
      "
      :aria-label="modelValue ? `Muscle group: ${optionLabel(modelValue)}` : 'Set muscle group'"
      @click="isOpen = true"
    >
      <span class="truncate">{{ modelValue ? optionLabel(modelValue) : 'Muscle' }}</span>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-3.5 w-3.5 shrink-0"
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>

    <AppBottomSheet v-model:open="isOpen">
      <AppSheetHeader title="Muscle group" eyebrow="This slot trains" @close="isOpen = false" />
      <div class="grid grid-cols-2 gap-2 overflow-y-auto">
        <button
          v-for="group in MUSCLE_GROUPS"
          :key="group"
          type="button"
          :aria-pressed="modelValue === group"
          class="min-h-12 rounded-xl border px-4 text-left text-base font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
          :class="
            modelValue === group
              ? 'border-volt bg-volt text-ink'
              : 'border-line bg-surface-raised text-chalk hover:border-volt/60 hover:text-volt'
          "
          @click="select(group)"
        >
          {{ optionLabel(group) }}
        </button>
      </div>
    </AppBottomSheet>
  </div>
</template>
