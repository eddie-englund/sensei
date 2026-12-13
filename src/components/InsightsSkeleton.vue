<script setup lang="ts">
import type { InsightScope } from '@/utils/insights'

/**
 * The shape of the insights page while the numbers load. The layout is the
 * same as the layout of the loaded page, so the page does not move when the
 * numbers come. The titles are the real titles. Only the data is a placeholder.
 */
defineProps<{ scope: InsightScope }>()

const TILE_LABELS = ['Sets', 'Reps', 'Volume'] as const

/** Bar heights in percent. The shape is a mesocycle: load goes up, then a deload week. */
const GHOST_BARS = [38, 50, 47, 61, 70, 78, 90, 34] as const

/** One row for each muscle group: width of the name, width of the bar. */
const GHOST_MUSCLES = [
  { name: 'w-16', share: 100 },
  { name: 'w-24', share: 81 },
  { name: 'w-14', share: 63 },
  { name: 'w-20', share: 46 },
  { name: 'w-12', share: 28 },
] as const

/** Width of the name in each exercise row. */
const GHOST_EXERCISES = ['w-32', 'w-40', 'w-28', 'w-36', 'w-24', 'w-32'] as const

/** Position of each horizontal grid line in a chart, in percent from the top. */
const GRID_LINES = [0, 33.3, 66.6, 100] as const

const GHOST_LINE = 'M3 84 L16.5 71 L30 74 L43.5 58 L57 50 L70.5 53 L84 35 L97 22'
</script>

<template>
  <div role="status" class="flex animate-fade-in flex-col gap-4" data-testid="insights-skeleton">
    <span class="sr-only">Loading your insights</span>

    <div aria-hidden="true" class="flex flex-col gap-4">
      <!-- Time range -->
      <div
        v-if="scope === 'all'"
        class="grid grid-cols-4 gap-1 rounded-xl border border-line bg-surface p-1"
      >
        <div v-for="n in 4" :key="n" class="bone h-8 rounded-lg" />
      </div>

      <!-- Totals -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div
          class="col-span-2 flex flex-col justify-between gap-3 rounded-2xl border border-volt/40 bg-volt/10 px-4 py-4 shadow-[0_0_36px_-16px] shadow-volt [--bone-color:color-mix(in_oklab,var(--color-volt)_16%,transparent)] sm:col-span-1"
        >
          <p class="eyebrow text-volt">Strength</p>
          <div class="flex h-12 items-center sm:h-10">
            <div class="bone h-10 w-28 rounded-md sm:h-8 sm:w-20" />
          </div>
          <!-- The real note goes to two lines in a narrow tile. The hidden text
               keeps the same height. -->
          <div class="relative">
            <p class="invisible font-mono text-xs">Est. 1RM vs first week</p>
            <div class="bone absolute top-0.5 left-0 h-3 w-36 max-w-full rounded-sm sm:w-24" />
          </div>
        </div>

        <div
          v-for="(label, index) in TILE_LABELS"
          :key="label"
          class="card flex flex-col justify-between gap-3 px-4 py-4 [--bone-delay:80ms]"
          :class="index === 2 ? 'col-span-2 sm:col-span-1' : ''"
        >
          <p class="eyebrow text-mist">{{ label }}</p>
          <div class="flex h-10 items-center">
            <div class="bone h-8 w-16 rounded-md" />
          </div>
          <div class="bone my-0.5 h-3 w-20 rounded-sm" />
        </div>
      </div>

      <div class="-mt-1 flex h-4 items-center [--bone-delay:80ms]">
        <div class="bone h-3 w-44 rounded-sm" />
      </div>

      <!-- Week to week -->
      <div class="card flex flex-col gap-4 px-4 py-4 [--bone-delay:160ms]">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div class="flex flex-col gap-1">
            <p class="display text-2xl text-chalk">Week to week</p>
            <p class="eyebrow text-mist">Logged sets</p>
          </div>
          <div
            class="grid w-full grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1 sm:w-64"
          >
            <div v-for="n in 3" :key="n" class="bone h-8 rounded-lg" />
          </div>
        </div>

        <div class="flex h-[220px] flex-col gap-2 pl-7">
          <div class="relative flex-1">
            <div
              v-for="top in GRID_LINES"
              :key="top"
              class="absolute inset-x-0 border-t border-line/70"
              :style="{ top: `${top}%` }"
            />
            <div class="absolute inset-0 flex items-end justify-around gap-2 px-1">
              <div
                v-for="(height, index) in GHOST_BARS"
                :key="index"
                class="bone w-full max-w-9 origin-bottom animate-bar-grow rounded-t-sm"
                :style="{
                  height: `${height}%`,
                  animationDelay: `${index * 45}ms`,
                  '--bone-delay': `${160 + index * 70}ms`,
                }"
              />
            </div>
          </div>
          <div class="flex justify-around gap-2 px-1">
            <div v-for="(_, index) in GHOST_BARS" :key="index" class="flex w-full max-w-9">
              <div class="bone mx-auto h-2 w-5 rounded-sm" />
            </div>
          </div>
        </div>

        <div class="flex h-8 items-center">
          <div class="bone h-3 w-36 rounded-sm" />
        </div>
      </div>

      <!-- Strength -->
      <div class="card flex flex-col gap-4 px-4 py-4 [--bone-delay:240ms]">
        <div class="flex flex-col gap-1">
          <p class="display text-2xl text-chalk">Strength gained</p>
          <p class="eyebrow text-mist">Est. one-rep max vs first week</p>
        </div>

        <div class="flex h-[200px] flex-col gap-2 pl-7">
          <div class="relative flex-1">
            <div
              v-for="top in GRID_LINES"
              :key="top"
              class="absolute inset-x-0 border-t border-line/70"
              :style="{ top: `${top}%` }"
            />
            <!-- The trend line draws itself from left to right, then pulses. -->
            <div class="absolute inset-0 animate-wipe [animation-delay:120ms]">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                class="h-full w-full animate-pulse"
              >
                <defs>
                  <linearGradient id="ghost-strength-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="var(--color-mist)" stop-opacity="0.16" />
                    <stop offset="1" stop-color="var(--color-mist)" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <path :d="`${GHOST_LINE} L97 100 L3 100 Z`" fill="url(#ghost-strength-fill)" />
                <path
                  :d="GHOST_LINE"
                  fill="none"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  vector-effect="non-scaling-stroke"
                  class="stroke-mist/45"
                />
              </svg>
            </div>
          </div>
          <div class="flex justify-around gap-2 px-1">
            <div v-for="n in 8" :key="n" class="bone h-2 w-5 rounded-sm" />
          </div>
        </div>

        <p class="text-xs leading-relaxed text-mist">
          Each exercise is compared with its own last result, then the changes are averaged. Deload
          weeks are not counted.
        </p>
      </div>

      <div class="grid gap-4 md:grid-cols-2">
        <!-- Muscle groups -->
        <div class="card flex flex-col gap-4 px-4 py-4 [--bone-delay:320ms]">
          <div class="flex flex-col gap-1">
            <p class="display text-2xl text-chalk">Sets by muscle</p>
            <p class="eyebrow text-mist">Total · average for each week</p>
          </div>
          <ul class="flex flex-col gap-3">
            <li v-for="muscle in GHOST_MUSCLES" :key="muscle.name" class="flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-3">
                <div class="bone my-1 h-3 rounded-sm" :class="muscle.name" />
                <div class="bone h-3 w-20 rounded-sm" />
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-surface-raised">
                <div class="h-full rounded-full bg-line" :style="{ width: `${muscle.share}%` }" />
              </div>
            </li>
          </ul>
        </div>

        <!-- Exercises -->
        <div class="card flex flex-col gap-4 px-4 py-4 [--bone-delay:400ms]">
          <div class="flex flex-col gap-1">
            <p class="display text-2xl text-chalk">Exercise progress</p>
            <p class="eyebrow text-mist">First week → latest week</p>
          </div>
          <ul class="flex flex-col">
            <li
              v-for="(width, index) in GHOST_EXERCISES"
              :key="index"
              class="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0"
            >
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <div class="bone my-1 h-3 max-w-full rounded-sm" :class="width" />
                <div class="bone my-0.5 h-3 w-28 rounded-sm" />
              </div>
              <div class="bone h-[26px] w-14 shrink-0 rounded-full" />
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>
