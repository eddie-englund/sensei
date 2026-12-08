<script setup lang="ts">
import { computed } from 'vue'
import { areaY, crosshair, defineChart, lineY } from '@tanstack/charts'
import { scaleLinear } from '@tanstack/charts/scales/linear'
import { scalePoint } from '@tanstack/charts/scales/point'
import { tooltip } from '@tanstack/charts/tooltip'
import { Chart } from '@tanstack/charts/vue'
import { CHART_COLORS, CHART_HOST_CLASS, CHART_THEME } from '@/utils/chartTheme'
import { formatSignedPercent, type WeekPoint } from '@/utils/insights'

const props = defineProps<{ weeks: WeekPoint[] }>()

const definition = computed(() => {
  // Weeks without a value (deload weeks, missed weeks) are not drawn. The line
  // connects the weeks on each side.
  const points = props.weeks.flatMap((week) =>
    week.strength === null ? [] : [{ ...week, strength: week.strength }],
  )
  const labels = new Map(points.map((week) => [week.key, week.label]))

  return defineChart({
    marks: [
      areaY(points, { id: 'strength-area', x: 'key', y: 'strength', fill: 'url(#strength-fill)' }),
      lineY(points, {
        id: 'strength-line',
        x: 'key',
        y: 'strength',
        stroke: CHART_COLORS.volt,
        strokeWidth: 2,
        points: points.length <= 16,
      }),
      crosshair({ x: true, y: false }),
    ],
    scales: {
      x: {
        scale: () => scalePoint<string>().padding(0.3),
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
          ticks: { count: 4, size: 0, format: (value) => formatSignedPercent(value) },
          tickLabels: { fontSize: 11 },
        },
      },
    },
    gradients: [
      {
        id: 'strength-fill',
        x1: 0,
        y1: 1,
        x2: 0,
        y2: 0,
        stops: [
          { offset: 0, color: CHART_COLORS.volt, opacity: 0 },
          { offset: 1, color: CHART_COLORS.volt, opacity: 0.28 },
        ],
      },
    ],
    theme: CHART_THEME,
    focus: 'nearest-x',
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip: {
      use: tooltip,
      format: (point) =>
        `${point.datum.title}\n${formatSignedPercent(point.datum.strength)} strength`,
    },
  })
})
</script>

<template>
  <Chart
    :definition="definition"
    aria-label="Estimated strength change for each week"
    :height="200"
    :class="CHART_HOST_CLASS"
  />
</template>
