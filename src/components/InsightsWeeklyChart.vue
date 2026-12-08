<script setup lang="ts">
import { computed } from 'vue'
import { barY, defineChart } from '@tanstack/charts'
import { scaleBand } from '@tanstack/charts/scales/band'
import { scaleLinear } from '@tanstack/charts/scales/linear'
import { tooltip } from '@tanstack/charts/tooltip'
import { Chart } from '@tanstack/charts/vue'
import { CHART_COLORS, CHART_HOST_CLASS, CHART_THEME } from '@/utils/chartTheme'
import { formatCompact, formatCount, type WeekPoint, type WeeklyMetric } from '@/utils/insights'

const props = defineProps<{ weeks: WeekPoint[]; metric: WeeklyMetric }>()

const METRIC_LABELS: Record<WeeklyMetric, string> = {
  sets: 'sets',
  reps: 'reps',
  volume: 'volume',
}

const ARIA_LABELS: Record<WeeklyMetric, string> = {
  sets: 'Sets for each week',
  reps: 'Reps for each week',
  volume: 'Volume for each week',
}

const definition = computed(() => {
  const weeks = props.weeks
  const metric = props.metric
  const labels = new Map(weeks.map((week) => [week.key, week.label]))

  return defineChart({
    marks: [
      barY(weeks, {
        id: 'weekly-load',
        x: 'key',
        y: metric,
        // A deload week is grey. The tooltip and the table also name it.
        fill: (week) => (week.isDeload ? CHART_COLORS.mist : CHART_COLORS.volt),
        radius: { end: 4 },
        maxThickness: 36,
        inset: 1,
      }),
    ],
    scales: {
      x: {
        scale: () => scaleBand<string>().padding(0.28),
        axis: {
          line: false,
          ticks: { size: 0, padding: 8, format: (key) => labels.get(key) ?? key },
          tickLabels: { thin: { minGap: 14 }, fontSize: 11 },
        },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: true,
        axis: {
          line: false,
          ticks: { count: 4, size: 0, format: (value) => formatCompact(value) },
          tickLabels: { fontSize: 11 },
        },
      },
    },
    theme: CHART_THEME,
    tooltip: {
      use: tooltip,
      format: (point) => {
        const week = point.datum
        const suffix = week.isDeload ? ' · Deload' : ''
        return `${week.title}${suffix}\n${formatCount(week[metric])} ${METRIC_LABELS[metric]}`
      },
    },
  })
})
</script>

<template>
  <Chart
    :definition="definition"
    :aria-label="ARIA_LABELS[metric]"
    :height="220"
    :class="CHART_HOST_CLASS"
  />
</template>
