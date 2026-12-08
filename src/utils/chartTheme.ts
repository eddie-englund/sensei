/**
 * Paint for charts. The values are the CSS variables of the Tailwind theme in
 * `src/assets/main.css`, so the charts follow the palette of the app.
 */
export const CHART_COLORS = {
  volt: 'var(--color-volt)',
  mist: 'var(--color-mist)',
  line: 'var(--color-line)',
  chalk: 'var(--color-chalk)',
  ink: 'var(--color-ink)',
} as const

export const CHART_THEME = {
  foreground: CHART_COLORS.mist,
  muted: CHART_COLORS.mist,
  grid: CHART_COLORS.line,
  background: 'transparent',
}

/** Tailwind classes for the chart host: tooltip look and axis font. */
export const CHART_HOST_CLASS =
  'font-mono text-mist [--ts-chart-tooltip-background:var(--color-surface-raised)] [--ts-chart-tooltip-color:var(--color-chalk)] [--ts-chart-tooltip-border:1px_solid_var(--color-line)] [--ts-chart-tooltip-border-radius:0.75rem] [--ts-chart-tooltip-shadow:0_12px_32px_-8px_rgb(0_0_0/0.7)] [--ts-chart-tooltip-padding:0.5rem_0.75rem]'
