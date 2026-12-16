<script setup lang="ts">
import AppSkeleton from '@/components/AppSkeleton.vue'

/** Rows of the plan page while they load: a mesocycle or a template in each row. */
withDefaults(
  defineProps<{
    label: string
    rows?: number
    /** The second line, when it is the same for all rows. */
    detail?: string
    /** Number of small buttons at the end of each row. */
    stubs?: number
  }>(),
  { rows: 3, detail: '', stubs: 0 },
)

const NAME_WIDTHS = ['w-36', 'w-28', 'w-44'] as const
</script>

<template>
  <AppSkeleton :label="label" class="flex animate-fade-in flex-col gap-2">
    <div
      v-for="row in rows"
      :key="row"
      class="card flex items-stretch"
      :style="{ '--bone-delay': `${(row - 1) * 80}ms` }"
    >
      <div class="min-w-0 flex-1 px-4 py-3.5">
        <div class="flex h-6 items-center">
          <div
            class="bone h-4 max-w-full rounded-sm"
            :class="NAME_WIDTHS[(row - 1) % NAME_WIDTHS.length]"
          />
        </div>
        <p v-if="detail" class="text-sm text-mist">{{ detail }}</p>
        <div v-else class="flex h-5 items-center">
          <div class="bone h-3 w-52 max-w-full rounded-sm" />
        </div>
      </div>
      <div
        v-for="stub in stubs"
        :key="stub"
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-2.5 border-l border-dashed border-line"
      >
        <div class="bone h-4 w-5 rounded-sm" />
        <div class="bone h-2.5 w-8 rounded-sm" />
      </div>
    </div>
  </AppSkeleton>
</template>
