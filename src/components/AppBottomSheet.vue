<script setup lang="ts">
import { onKeyStroke } from '@vueuse/core'
import { useVisualViewport } from '@/composables/useVisualViewport'

const open = defineModel<boolean>('open', { default: false })

withDefaults(defineProps<{ maxWidthClass?: string }>(), { maxWidthClass: 'sm:max-w-sm' })

// Keep the sheet in the visible area, so the on-screen keyboard does not cover it.
const { style: viewportStyle } = useVisualViewport()

onKeyStroke('Escape', () => {
  open.value = false
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-ink/80 backdrop-blur-sm sm:items-center"
      :style="viewportStyle"
      @click.self="open = false"
    >
      <section
        :class="maxWidthClass"
        class="flex max-h-[85%] w-full animate-sheet-up flex-col gap-4 rounded-t-3xl border-t border-line bg-surface px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_-24px_60px_-20px] shadow-ink sm:rounded-3xl sm:border sm:pt-5"
      >
        <span class="mx-auto h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <slot />
      </section>
    </div>
  </Teleport>
</template>
