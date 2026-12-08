import type { MuscleGroup } from '@/utils/progression/types'

/** One row of `insights_weekly_exercise_stats`: an exercise in one week. */
export interface InsightRow {
  mesocycle_id: string
  mesocycle_name: string
  week_number: number
  is_deload: boolean
  /** Monday of the calendar week, as YYYY-MM-DD. */
  week_start: string
  exercise_id: string
  exercise_name: string
  muscle_group: MuscleGroup
  sets: number
  reps: number
  /** Sum of weight x reps. */
  volume: number
  top_weight: number | null
  top_reps: number | null
  /** Best estimated one-rep max of the week. Null when no set had a weight. */
  best_e1rm: number | null
}

/** `mesocycle`: one bar for each mesocycle week. `all`: one bar for each calendar week. */
export type InsightScope = 'mesocycle' | 'all'

export type WeeklyMetric = 'sets' | 'reps' | 'volume'

export interface WeekPoint {
  /** Unique and sortable. The week number or the ISO date of the Monday. */
  key: string
  /** Short axis label, for example "W3" or "3 Mar". */
  label: string
  /** Long name for tooltips and tables, for example "Week 3" or "Week of 3 Mar 2026". */
  title: string
  isDeload: boolean
  sets: number
  reps: number
  volume: number
  /**
   * Change of estimated strength from the first week, in percent.
   * Null in a deload week and in a week with no weighted set.
   */
  strength: number | null
}

export interface InsightSummary {
  sets: number
  reps: number
  volume: number
  /** Weeks with one logged set or more. */
  weeksTrained: number
  setsPerWeek: number
  repsPerWeek: number
  volumePerWeek: number
  /** Latest strength change in percent. Null when it cannot be calculated. */
  strength: number | null
}

export interface MuscleGroupStat {
  muscleGroup: MuscleGroup
  sets: number
  setsPerWeek: number
  /** Share of the largest muscle group, 0 to 1. Used for the bar length. */
  share: number
}

export interface ExerciseProgress {
  exerciseId: string
  name: string
  muscleGroup: MuscleGroup
  /** `e1rm`: estimated one-rep max. `reps`: best reps of a set, for exercises without weight. */
  measure: 'e1rm' | 'reps'
  first: number
  latest: number
  best: number
  /** Latest compared with first, in percent. Null when there is only one week. */
  changePercent: number | null
  sets: number
}

const MS_PER_DAY = 86_400_000

function parseDay(day: string): number {
  return Date.parse(`${day}T00:00:00Z`)
}

function formatDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const longDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function bucketKey(row: InsightRow, scope: InsightScope): string {
  return scope === 'mesocycle' ? String(row.week_number).padStart(3, '0') : row.week_start
}

function emptyPoint(key: string, scope: InsightScope): WeekPoint {
  if (scope === 'mesocycle') {
    const weekNumber = Number(key)
    return {
      key,
      label: `W${weekNumber}`,
      title: `Week ${weekNumber}`,
      isDeload: false,
      sets: 0,
      reps: 0,
      volume: 0,
      strength: null,
    }
  }
  const ms = parseDay(key)
  return {
    key,
    label: shortDate.format(ms),
    title: `Week of ${longDate.format(ms)}`,
    isDeload: false,
    sets: 0,
    reps: 0,
    volume: 0,
    strength: null,
  }
}

/** Every key from the first week to the last week, so that a missed week shows as a gap. */
function continuousKeys(keys: string[], scope: InsightScope): string[] {
  if (keys.length === 0) return []
  const sorted = [...keys].sort()
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!
  const result: string[] = []

  if (scope === 'mesocycle') {
    for (let week = Number(first); week <= Number(last); week++) {
      result.push(String(week).padStart(3, '0'))
    }
    return result
  }

  for (let ms = parseDay(first); ms <= parseDay(last); ms += 7 * MS_PER_DAY) {
    result.push(formatDay(ms))
  }
  return result
}

/**
 * Keeps the rows of the last `weeks` calendar weeks. The count starts at the
 * latest week that has data. `null` keeps all rows.
 */
export function filterToRecentWeeks(rows: InsightRow[], weeks: number | null): InsightRow[] {
  if (weeks === null || rows.length === 0) return rows
  const latest = Math.max(...rows.map((row) => parseDay(row.week_start)))
  const cutoff = latest - (weeks - 1) * 7 * MS_PER_DAY
  return rows.filter((row) => parseDay(row.week_start) >= cutoff)
}

/**
 * Adds the rows together into one point for each week.
 *
 * Strength is a chained index. For each week, each exercise is compared with
 * its own last known estimated one-rep max. The geometric mean of those ratios
 * moves the index. Thus an exercise that is new, or that is not done in a week,
 * does not move the index. Deload weeks are ignored, because the load is low on
 * purpose.
 */
export function buildWeeks(rows: InsightRow[], scope: InsightScope): WeekPoint[] {
  const points = new Map<string, WeekPoint>()
  const e1rmByWeek = new Map<string, Map<string, number>>()
  const deloadFlags = new Map<string, boolean[]>()

  for (const row of rows) {
    const key = bucketKey(row, scope)
    let point = points.get(key)
    if (!point) {
      point = emptyPoint(key, scope)
      points.set(key, point)
      e1rmByWeek.set(key, new Map())
      deloadFlags.set(key, [])
    }
    point.sets += row.sets
    point.reps += row.reps
    point.volume += row.volume
    deloadFlags.get(key)!.push(row.is_deload)

    if (row.best_e1rm !== null && row.best_e1rm > 0) {
      const exercises = e1rmByWeek.get(key)!
      exercises.set(row.exercise_id, Math.max(exercises.get(row.exercise_id) ?? 0, row.best_e1rm))
    }
  }

  for (const [key, flags] of deloadFlags) {
    points.get(key)!.isDeload = flags.every(Boolean)
  }

  const lastKnown = new Map<string, number>()
  let index = 1
  let started = false

  return continuousKeys([...points.keys()], scope).map((key) => {
    const point = points.get(key) ?? emptyPoint(key, scope)
    const exercises = e1rmByWeek.get(key)
    if (point.isDeload || !exercises || exercises.size === 0) return point

    let logSum = 0
    let compared = 0
    for (const [exerciseId, e1rm] of exercises) {
      const previous = lastKnown.get(exerciseId)
      if (previous !== undefined) {
        logSum += Math.log(e1rm / previous)
        compared++
      }
      lastKnown.set(exerciseId, e1rm)
    }

    if (compared > 0) index *= Math.exp(logSum / compared)
    // The first week with weights is the baseline: 0 percent.
    if (compared > 0 || !started) point.strength = (index - 1) * 100
    started = true
    return point
  })
}

export function summarize(weeks: WeekPoint[]): InsightSummary {
  const sets = weeks.reduce((sum, week) => sum + week.sets, 0)
  const reps = weeks.reduce((sum, week) => sum + week.reps, 0)
  const volume = weeks.reduce((sum, week) => sum + week.volume, 0)
  const weeksTrained = weeks.filter((week) => week.sets > 0).length
  const divisor = Math.max(1, weeksTrained)
  const strengthPoints = weeks.filter((week) => week.strength !== null)

  return {
    sets,
    reps,
    volume,
    weeksTrained,
    setsPerWeek: sets / divisor,
    repsPerWeek: reps / divisor,
    volumePerWeek: volume / divisor,
    strength:
      strengthPoints.length >= 2 ? strengthPoints[strengthPoints.length - 1]!.strength : null,
  }
}

/** Sets for each muscle group, largest first. Only the primary muscle group of an exercise counts. */
export function muscleGroupBreakdown(rows: InsightRow[], scope: InsightScope): MuscleGroupStat[] {
  const totals = new Map<MuscleGroup, number>()
  const weeks = new Set<string>()
  for (const row of rows) {
    totals.set(row.muscle_group, (totals.get(row.muscle_group) ?? 0) + row.sets)
    weeks.add(bucketKey(row, scope))
  }

  const divisor = Math.max(1, weeks.size)
  const largest = Math.max(1, ...totals.values())

  return [...totals.entries()]
    .map(([muscleGroup, sets]) => ({
      muscleGroup,
      sets,
      setsPerWeek: sets / divisor,
      share: sets / largest,
    }))
    .sort((a, b) => b.sets - a.sets || a.muscleGroup.localeCompare(b.muscleGroup))
}

/**
 * First, latest and best result for each exercise. Deload weeks are ignored
 * when the exercise also has a week that is not a deload week.
 * Order: largest gain first, then exercises with only one week.
 */
export function exerciseProgress(rows: InsightRow[], scope: InsightScope): ExerciseProgress[] {
  const byExercise = new Map<string, InsightRow[]>()
  for (const row of rows) {
    const list = byExercise.get(row.exercise_id)
    if (list) list.push(row)
    else byExercise.set(row.exercise_id, [row])
  }

  const result: ExerciseProgress[] = []

  for (const exerciseRows of byExercise.values()) {
    const head = exerciseRows[0]!
    const weighted = exerciseRows.some((row) => row.best_e1rm !== null && row.best_e1rm > 0)
    const measure = weighted ? 'e1rm' : 'reps'
    const valueOf = (row: InsightRow) => (weighted ? row.best_e1rm : row.top_reps)

    const training = exerciseRows.filter((row) => !row.is_deload)
    const source = training.length > 0 ? training : exerciseRows

    // Best value of each week, in week order.
    const byWeek = new Map<string, number>()
    for (const row of source) {
      const value = valueOf(row)
      if (value === null || value <= 0) continue
      const key = bucketKey(row, scope)
      byWeek.set(key, Math.max(byWeek.get(key) ?? 0, value))
    }
    const values = [...byWeek.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, value]) => value)
    if (values.length === 0) continue

    const first = values[0]!
    const latest = values[values.length - 1]!

    result.push({
      exerciseId: head.exercise_id,
      name: head.exercise_name,
      muscleGroup: head.muscle_group,
      measure,
      first,
      latest,
      best: Math.max(...values),
      changePercent: values.length >= 2 ? (latest / first - 1) * 100 : null,
      sets: exerciseRows.reduce((sum, row) => sum + row.sets, 0),
    })
  }

  return result.sort((a, b) => {
    if (a.changePercent === null && b.changePercent === null) return a.name.localeCompare(b.name)
    if (a.changePercent === null) return 1
    if (b.changePercent === null) return -1
    return b.changePercent - a.changePercent || a.name.localeCompare(b.name)
  })
}

const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 })

/** Full number with thousands separators, for example "12,480". */
export function formatCount(value: number): string {
  return integer.format(value)
}

/** Short number for tiles and axes, for example "12.5K". Small numbers stay complete. */
export function formatCompact(value: number): string {
  return Math.abs(value) < 10_000 ? integer.format(value) : compact.format(value)
}

/** Number with one decimal at most, for example "92.5". */
export function formatDecimal(value: number): string {
  return oneDecimal.format(value)
}

/** Signed percent, for example "+4.2%" or "−1.5%". */
export function formatSignedPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded === 0) return '0%'
  return `${rounded > 0 ? '+' : '−'}${oneDecimal.format(Math.abs(rounded))}%`
}
