<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useInsightsStore } from '@/stores/insights'
import { useWorkoutsStore } from '@/stores/workouts'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import AppSegmentedControl from '@/components/AppSegmentedControl.vue'
import InsightsSkeleton from '@/components/InsightsSkeleton.vue'
import InsightsStrengthChart from '@/components/InsightsStrengthChart.vue'
import InsightsWeeklyChart from '@/components/InsightsWeeklyChart.vue'
import {
  buildWeeks,
  exerciseProgress,
  filterToRecentWeeks,
  formatCompact,
  formatCount,
  formatDecimal,
  formatSignedPercent,
  muscleGroupBreakdown,
  summarize,
  type InsightRow,
  type InsightScope,
  type WeeklyMetric,
} from '@/utils/insights'

const props = defineProps<{ scope: InsightScope }>()

const router = useRouter()
const insights = useInsightsStore()
const workouts = useWorkoutsStore()

/**
 * The rows of an earlier visit, if the store has them. Then the page shows
 * them immediately and gets new rows in the background. For the mesocycle page
 * this is possible only when the active mesocycle is already known.
 */
const cachedAtStart =
  props.scope === 'all'
    ? insights.cachedRows(null)
    : workouts.activeMesocycle
      ? insights.cachedRows(workouts.activeMesocycle.id)
      : null

/** True while there is nothing to show. The page shows the skeleton. */
const loading = ref(cachedAtStart === null)
/** The skeleton was on the screen. The content then replaces it with no entry animation. */
const hadSkeleton = loading.value
const errorMessage = ref('')
const rows = ref<InsightRow[]>(cachedAtStart ?? [])
const metric = ref<WeeklyMetric>('sets')
/** Number of calendar weeks to show on the all-time page. 0: no limit. */
const range = ref(0)
const showAllExercises = ref(false)

const scopeOptions = [
  { value: 'mesocycle', label: 'This mesocycle' },
  { value: 'all', label: 'All time' },
] as const

const metricOptions = [
  { value: 'sets', label: 'Sets' },
  { value: 'reps', label: 'Reps' },
  { value: 'volume', label: 'Volume' },
] as const

const rangeOptions = [
  { value: 12, label: '12 wk' },
  { value: 26, label: '6 mo' },
  { value: 52, label: '1 yr' },
  { value: 0, label: 'All' },
] as const

const METRIC_HINTS: Record<WeeklyMetric, string> = {
  sets: 'Logged sets',
  reps: 'Logged reps',
  volume: 'Weight × reps',
}

const EXERCISE_PREVIEW_COUNT = 6

const scopeModel = computed<InsightScope>({
  get: () => props.scope,
  set: (value) => {
    if (value === props.scope) return
    router.push({ name: value === 'all' ? '/insights/' : '/insights/mesocycle' })
  },
})

const noMesocycle = computed(() => props.scope === 'mesocycle' && !workouts.activeMesocycle)

const visibleRows = computed(() =>
  props.scope === 'all' ? filterToRecentWeeks(rows.value, range.value || null) : rows.value,
)
const weeks = computed(() => buildWeeks(visibleRows.value, props.scope))
const summary = computed(() => summarize(weeks.value))
const muscleGroups = computed(() => muscleGroupBreakdown(visibleRows.value, props.scope))
const exercises = computed(() => exerciseProgress(visibleRows.value, props.scope))
const shownExercises = computed(() =>
  showAllExercises.value ? exercises.value : exercises.value.slice(0, EXERCISE_PREVIEW_COUNT),
)
const strengthWeeks = computed(() => weeks.value.filter((week) => week.strength !== null))
const hasDeload = computed(() => weeks.value.some((week) => week.isDeload))

const eyebrow = computed(() =>
  props.scope === 'all' ? 'All mesocycles' : workouts.activeMesocycle?.name,
)

const weekWord = computed(() => (summary.value.weeksTrained === 1 ? 'week' : 'weeks'))

const tiles = computed(() => [
  {
    label: 'Sets',
    value: formatCompact(summary.value.sets),
    note: `${formatDecimal(summary.value.setsPerWeek)} / week`,
  },
  {
    label: 'Reps',
    value: formatCompact(summary.value.reps),
    note: `${formatCompact(Math.round(summary.value.repsPerWeek))} / week`,
  },
  {
    label: 'Volume',
    value: formatCompact(summary.value.volume),
    note: `${formatCompact(Math.round(summary.value.volumePerWeek))} / week`,
  },
])

onMounted(async () => {
  let mesocycleId: string | null = null

  if (props.scope === 'mesocycle') {
    if (!workouts.activeMesocycle) await workouts.fetchActiveMesocycle()
    if (!workouts.activeMesocycle) {
      loading.value = false
      return
    }
    mesocycleId = workouts.activeMesocycle.id
  }

  if (loading.value) {
    const cached = insights.cachedRows(mesocycleId)
    if (cached) {
      rows.value = cached
      loading.value = false
    }
  }

  const result = await insights.fetchInsightRows(mesocycleId)
  if (!result.error) {
    rows.value = result.rows
  } else if (loading.value) {
    // With rows from an earlier visit on the screen, a failed refresh changes nothing.
    errorMessage.value = 'Could not load your insights. Try again.'
  }
  loading.value = false
})
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Insights" :eyebrow="eyebrow" />

    <div class="px-5">
      <AppSegmentedControl v-model="scopeModel" label="Period" :options="scopeOptions" />
    </div>

    <!-- After the skeleton, the content must not rise in: it is already in position. -->
    <main
      class="flex flex-1 flex-col gap-4 px-5 pt-5 pb-8"
      :class="hadSkeleton ? '[&_.animate-rise]:animate-none' : ''"
    >
      <InsightsSkeleton v-if="loading" :scope="scope" />

      <p v-else-if="errorMessage" role="alert" class="text-sm text-ember">{{ errorMessage }}</p>

      <div
        v-else-if="noMesocycle"
        class="card flex animate-rise flex-col items-start gap-4 px-5 py-6"
      >
        <div class="flex flex-col gap-2">
          <p class="display text-3xl text-chalk">No active mesocycle</p>
          <p class="text-sm leading-relaxed text-mist">
            Plan a mesocycle to see its weekly numbers here. The numbers of your past mesocycles are
            on the All time page.
          </p>
        </div>
        <AppButton @click="router.push({ name: '/mesocycles/plan' })">Plan mesocycle</AppButton>
      </div>

      <div
        v-else-if="rows.length === 0"
        class="card flex animate-rise flex-col gap-2 px-5 py-6"
        data-testid="insights-empty"
      >
        <p class="display text-3xl text-chalk">No sets logged yet</p>
        <p class="text-sm leading-relaxed text-mist">
          Log your first set. Your sets, reps, volume and strength for each week then show here.
        </p>
      </div>

      <template v-else>
        <AppSegmentedControl
          v-if="scope === 'all'"
          v-model="range"
          label="Time range"
          size="sm"
          :options="rangeOptions"
        />

        <!-- Totals -->
        <section aria-label="Totals" class="grid animate-rise grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            class="relative col-span-2 flex flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-volt/40 bg-volt/10 px-4 py-4 shadow-[0_0_36px_-16px] shadow-volt sm:col-span-1"
            data-testid="tile-strength"
          >
            <p class="eyebrow text-volt">Strength</p>
            <p class="display text-5xl tabular-nums text-chalk sm:text-4xl">
              {{ summary.strength === null ? '—' : formatSignedPercent(summary.strength) }}
            </p>
            <p class="font-mono text-xs text-mist">
              {{ summary.strength === null ? 'Needs 2 weeks' : 'Est. 1RM vs first week' }}
            </p>
          </div>

          <div
            v-for="(tile, index) in tiles"
            :key="tile.label"
            class="card flex flex-col justify-between gap-3 px-4 py-4"
            :class="index === 2 ? 'col-span-2 sm:col-span-1' : ''"
            :data-testid="`tile-${tile.label.toLowerCase()}`"
          >
            <p class="eyebrow text-mist">{{ tile.label }}</p>
            <p class="display text-4xl tabular-nums text-chalk">{{ tile.value }}</p>
            <p class="font-mono text-xs text-mist">{{ tile.note }}</p>
          </div>
        </section>

        <p class="eyebrow -mt-1 text-mist">
          {{ summary.weeksTrained }} {{ weekWord }} with logged sets
        </p>

        <!-- Week to week -->
        <section class="card flex animate-rise flex-col gap-4 px-4 py-4 [animation-delay:60ms]">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="flex flex-col gap-1">
              <h2 class="display text-2xl text-chalk">Week to week</h2>
              <p class="eyebrow text-mist">{{ METRIC_HINTS[metric] }}</p>
            </div>
            <AppSegmentedControl
              v-model="metric"
              label="Metric"
              size="sm"
              class="w-full sm:w-64"
              :options="metricOptions"
            />
          </div>

          <InsightsWeeklyChart :weeks="weeks" :metric="metric" />

          <p v-if="hasDeload" class="eyebrow flex items-center gap-2 text-mist">
            <span class="h-2.5 w-2.5 rounded-xs bg-mist" aria-hidden="true" />
            Grey bar: deload week
          </p>

          <details class="group">
            <summary
              class="eyebrow flex min-h-8 w-fit items-center gap-1.5 rounded-lg text-mist outline-none transition-colors hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="h-3.5 w-3.5 transition-transform group-open:rotate-90"
                aria-hidden="true"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
              Show the numbers
            </summary>
            <div class="mt-2 overflow-x-auto">
              <table class="w-full text-right font-mono text-xs tabular-nums text-chalk">
                <thead>
                  <tr class="eyebrow text-mist">
                    <th scope="col" class="py-1.5 pr-3 text-left font-medium">Week</th>
                    <th scope="col" class="px-2 py-1.5 font-medium">Sets</th>
                    <th scope="col" class="px-2 py-1.5 font-medium">Reps</th>
                    <th scope="col" class="px-2 py-1.5 font-medium">Volume</th>
                    <th scope="col" class="py-1.5 pl-2 font-medium">Strength</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="week in weeks" :key="week.key" class="border-t border-line">
                    <th scope="row" class="py-1.5 pr-3 text-left font-normal whitespace-nowrap">
                      {{ week.title }}
                      <span v-if="week.isDeload" class="text-mist"> · Deload</span>
                    </th>
                    <td class="px-2 py-1.5">{{ formatCount(week.sets) }}</td>
                    <td class="px-2 py-1.5">{{ formatCount(week.reps) }}</td>
                    <td class="px-2 py-1.5">{{ formatCount(week.volume) }}</td>
                    <td class="py-1.5 pl-2">
                      {{ week.strength === null ? '—' : formatSignedPercent(week.strength) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <!-- Strength -->
        <section class="card flex animate-rise flex-col gap-4 px-4 py-4 [animation-delay:120ms]">
          <div class="flex flex-col gap-1">
            <h2 class="display text-2xl text-chalk">Strength gained</h2>
            <p class="eyebrow text-mist">Est. one-rep max vs first week</p>
          </div>

          <InsightsStrengthChart v-if="strengthWeeks.length >= 2" :weeks="weeks" />
          <p v-else class="text-sm leading-relaxed text-mist">
            Log weighted sets in two weeks or more to see your strength trend.
          </p>

          <p class="text-xs leading-relaxed text-mist">
            Each exercise is compared with its own last result, then the changes are averaged.
            Deload weeks are not counted.
          </p>
        </section>

        <div class="grid gap-4 md:grid-cols-2">
          <!-- Muscle groups -->
          <section class="card flex animate-rise flex-col gap-4 px-4 py-4 [animation-delay:180ms]">
            <div class="flex flex-col gap-1">
              <h2 class="display text-2xl text-chalk">Sets by muscle</h2>
              <p class="eyebrow text-mist">Total · average for each week</p>
            </div>
            <ul class="flex flex-col gap-3">
              <li
                v-for="group in muscleGroups"
                :key="group.muscleGroup"
                class="flex flex-col gap-1.5"
              >
                <div class="flex items-baseline justify-between gap-3">
                  <span class="text-sm font-semibold capitalize text-chalk">
                    {{ group.muscleGroup }}
                  </span>
                  <span class="font-mono text-xs tabular-nums text-mist">
                    <span class="text-chalk">{{ formatCount(group.sets) }}</span>
                    · {{ formatDecimal(group.setsPerWeek) }}/wk
                  </span>
                </div>
                <div
                  class="h-1.5 overflow-hidden rounded-full bg-surface-raised"
                  aria-hidden="true"
                >
                  <div
                    class="h-full rounded-full bg-volt"
                    :style="{ width: `${Math.max(2, group.share * 100)}%` }"
                  />
                </div>
              </li>
            </ul>
          </section>

          <!-- Exercises -->
          <section class="card flex animate-rise flex-col gap-4 px-4 py-4 [animation-delay:240ms]">
            <div class="flex flex-col gap-1">
              <h2 class="display text-2xl text-chalk">Exercise progress</h2>
              <p class="eyebrow text-mist">First week → latest week</p>
            </div>
            <ul class="flex flex-col">
              <li
                v-for="exercise in shownExercises"
                :key="exercise.exerciseId"
                class="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0"
              >
                <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="truncate text-sm font-semibold text-chalk">{{ exercise.name }}</span>
                  <span class="font-mono text-xs tabular-nums text-mist">
                    {{ formatDecimal(exercise.first) }} → {{ formatDecimal(exercise.latest) }}
                    {{ exercise.measure === 'e1rm' ? 'est. 1RM' : 'reps' }}
                  </span>
                </div>
                <span
                  class="eyebrow shrink-0 rounded-full border px-2.5 py-1 font-semibold tabular-nums"
                  :class="
                    exercise.changePercent !== null && exercise.changePercent > 0
                      ? 'border-volt/40 text-volt'
                      : 'border-line text-mist'
                  "
                >
                  {{
                    exercise.changePercent === null
                      ? 'New'
                      : formatSignedPercent(exercise.changePercent)
                  }}
                </span>
              </li>
            </ul>
            <AppButton
              v-if="exercises.length > EXERCISE_PREVIEW_COUNT"
              variant="ghost"
              class="self-start"
              @click="showAllExercises = !showAllExercises"
            >
              {{ showAllExercises ? 'Show fewer' : `Show all ${exercises.length} exercises` }}
            </AppButton>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>
