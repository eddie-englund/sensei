import { watch } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import type { InsightRow } from '@/utils/insights'

interface InsightResult {
  rows: InsightRow[]
  error: Error | null
}

/** Cache key for the rows of all mesocycles. A mesocycle uses its ID. */
const ALL_KEY = 'all'

export const useInsightsStore = defineStore('insights', () => {
  const auth = useAuthStore()

  /** The rows of the last good request, for each mesocycle and for all time. */
  const cache = new Map<string, InsightRow[]>()
  /** Requests that are not complete. A second caller gets the same request. */
  const pending = new Map<string, Promise<InsightResult>>()

  // The rows belong to one user. Another user must not see them.
  watch(
    () => auth.user?.id,
    () => {
      cache.clear()
      pending.clear()
    },
  )

  /**
   * The rows from an earlier request, to show while a new request runs.
   * `null`: no earlier request gave these rows.
   */
  function cachedRows(mesocycleId: string | null): InsightRow[] | null {
    const own = cache.get(mesocycleId ?? ALL_KEY)
    if (own) return own
    if (mesocycleId === null) return null

    // The all-time rows contain the rows of each mesocycle.
    const all = cache.get(ALL_KEY)
    return all ? all.filter((row) => row.mesocycle_id === mesocycleId) : null
  }

  /**
   * Weekly statistics for each exercise. With a mesocycle ID, only that
   * mesocycle. Without one, every mesocycle of the user.
   */
  function fetchInsightRows(mesocycleId: string | null): Promise<InsightResult> {
    const key = mesocycleId ?? ALL_KEY
    const running = pending.get(key)
    if (running) return running

    const userId = auth.user?.id
    const request: Promise<InsightResult> = (async () => {
      const { data, error } = await supabase.rpc(
        'insights_weekly_exercise_stats',
        mesocycleId ? { p_mesocycle_id: mesocycleId } : {},
      )
      if (error) return { rows: [], error: new Error(error.message) }

      const rows = (data ?? []) as InsightRow[]
      // Do not keep the rows if the user changed during the request.
      if (auth.user?.id === userId) cache.set(key, rows)
      return { rows, error: null }
    })().finally(() => {
      if (pending.get(key) === request) pending.delete(key)
    })

    pending.set(key, request)
    return request
  }

  return { cachedRows, fetchInsightRows }
})
