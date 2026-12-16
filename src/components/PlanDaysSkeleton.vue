<script setup lang="ts">
import AppSkeleton from '@/components/AppSkeleton.vue'

/**
 * The day cards of a plan while the plan loads. `edit` has the row layout of the
 * edit page. `build` has the row layout of the builder.
 */
withDefaults(
  defineProps<{ label: string; variant: 'edit' | 'build'; days?: number; rows?: number }>(),
  { days: 2, rows: 3 },
)
</script>

<template>
  <AppSkeleton
    :label="label"
    class="flex animate-fade-in flex-col"
    :class="variant === 'edit' ? 'gap-5' : 'gap-4'"
    data-testid="plan-days-skeleton"
  >
    <div
      v-for="day in days"
      :key="day"
      class="card flex flex-col gap-3 p-4"
      :style="{ '--bone-delay': `${day * 120}ms` }"
    >
      <template v-if="variant === 'edit'">
        <div class="flex items-baseline justify-between gap-3">
          <div class="display relative text-2xl">
            <span class="invisible">0</span>
            <div class="bone absolute inset-y-1.5 left-0 w-24 rounded-sm" />
          </div>
          <p class="eyebrow shrink-0 text-mist">Day {{ day }}</p>
        </div>
        <div class="flex flex-col divide-y divide-line">
          <div v-for="row in rows" :key="row" class="flex flex-col gap-2 py-3 first:pt-0">
            <div class="flex items-center gap-1">
              <div class="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center">
                <div class="bone h-4 w-2.5 rounded-sm" />
              </div>
              <div class="bone h-11 flex-1 rounded-xl border border-line" />
              <div class="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center">
                <div class="bone h-3.5 w-3.5 rounded-sm" />
              </div>
            </div>
            <div class="flex items-center gap-2 pl-9">
              <div class="bone h-11 w-32 rounded-xl border border-line" />
              <div class="bone h-9 w-28 rounded-full" />
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="flex items-center gap-2">
          <div class="bone h-[46px] flex-1 rounded-xl border border-line" />
          <div class="flex w-[76px] shrink-0 justify-center">
            <div class="bone h-3 w-12 rounded-sm" />
          </div>
        </div>
        <div class="flex flex-col">
          <div v-for="row in rows" :key="row" class="flex flex-col gap-2 py-1.5 pl-2">
            <div class="flex items-center gap-2">
              <div class="flex h-11 w-7 shrink-0 items-center justify-center">
                <div class="bone h-4 w-2.5 rounded-sm" />
              </div>
              <div class="bone h-11 w-36 min-w-0 rounded-xl border border-line" />
              <div class="bone ml-auto h-9 w-28 shrink-0 rounded-full" />
              <div class="flex w-9 shrink-0 justify-center">
                <div class="bone h-3.5 w-3.5 rounded-sm" />
              </div>
            </div>
            <div class="flex items-center gap-2 pl-9">
              <div class="bone h-11 flex-1 rounded-xl border border-line" />
              <div class="bone h-11 w-14 shrink-0 rounded-xl border border-line" />
            </div>
            <div class="flex items-center gap-1.5 pl-9">
              <div v-for="set in 2" :key="set" class="bone h-9 w-9 rounded-lg" />
            </div>
          </div>
        </div>
      </template>

      <div class="bone h-12 rounded-xl border border-line" />
    </div>
  </AppSkeleton>
</template>
