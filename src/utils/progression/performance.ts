import { PROGRESSION_CONFIG } from './config'
import type { Trend } from './types'

export interface PerformanceSet {
  weight: number | null
  reps: number | null
  rir: number | null
}

export interface SessionScore {
  /** Estimated strength of the best set: weight × (1 + (reps + RIR) / 30). */
  score: number
  /** Weight of the best set, used to decide whether two sessions are comparable. */
  topWeight: number
}

export interface TrendResult {
  trend: Trend
  /** Number of decreases in a row at the end of the history. */
  decreaseStreak: number
}

type PerformanceConfig = Pick<
  typeof PROGRESSION_CONFIG,
  'performanceTolerance' | 'comparableLoadRange' | 'stagnantSessions'
>

/**
 * Score one session of one exercise. Only sets with weight, reps and a
 * recorded RIR count, because a score without RIR is not comparable.
 * Bodyweight sets (weight 0) use a load of 1 so reps still count.
 */
export function scoreSession(sets: PerformanceSet[]): SessionScore | null {
  let best: SessionScore | null = null
  for (const set of sets) {
    if (set.weight === null || set.reps === null || set.rir === null) continue
    const load = set.weight > 0 ? set.weight : 1
    const score = load * (1 + (set.reps + set.rir) / 30)
    if (!best || score > best.score) best = { score, topWeight: set.weight }
  }
  return best
}

export function areComparable(
  a: SessionScore,
  b: SessionScore,
  range: number = PROGRESSION_CONFIG.comparableLoadRange,
): boolean {
  const larger = Math.max(a.topWeight, b.topWeight)
  if (larger === 0) return true
  return Math.abs(a.topWeight - b.topWeight) <= larger * range
}

type Step = 'up' | 'flat' | 'down'

function compare(previous: SessionScore, current: SessionScore, tolerance: number): Step {
  const change = (current.score - previous.score) / previous.score
  if (change > tolerance) return 'up'
  if (change < -tolerance) return 'down'
  return 'flat'
}

/**
 * Classify performance from the sessions of one exercise, oldest first.
 * Sessions without a score are ignored. Only the run of comparable sessions
 * at the end of the history is used: a non-comparable pair ends the run.
 */
export function performanceTrend(
  sessions: (SessionScore | null)[],
  config: PerformanceConfig = PROGRESSION_CONFIG,
): TrendResult {
  const scored = sessions.filter((session): session is SessionScore => session !== null)

  const steps: Step[] = []
  for (let index = scored.length - 1; index > 0; index--) {
    const current = scored[index]!
    const previous = scored[index - 1]!
    if (!areComparable(previous, current, config.comparableLoadRange)) break
    steps.unshift(compare(previous, current, config.performanceTolerance))
  }

  let decreaseStreak = 0
  for (let index = steps.length - 1; index >= 0 && steps[index] === 'down'; index--) {
    decreaseStreak++
  }

  const last = steps[steps.length - 1]
  if (last === undefined) return { trend: 'unknown', decreaseStreak }
  if (last === 'up') return { trend: 'improving', decreaseStreak }
  if (last === 'down') return { trend: 'decreasing', decreaseStreak }

  const needed = Math.max(1, config.stagnantSessions - 1)
  const recent = steps.slice(-needed)
  if (recent.length < needed) return { trend: 'unknown', decreaseStreak }
  return {
    trend: recent.every((step) => step !== 'up') ? 'stagnant' : 'unknown',
    decreaseStreak,
  }
}

/** Combine the trends of the exercises of one muscle group. */
export function combineTrends(trends: Trend[]): Trend {
  const known = trends.filter((trend) => trend !== 'unknown')
  if (known.length === 0) return 'unknown'

  const balance = known.reduce(
    (sum, trend) => sum + (trend === 'improving' ? 1 : trend === 'decreasing' ? -1 : 0),
    0,
  )
  if (balance > 0) return 'improving'
  if (balance < 0) return 'decreasing'
  return 'stagnant'
}
