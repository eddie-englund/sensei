import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import type { InsightRow } from '@/utils/insights'

export const useInsightsStore = defineStore('insights', () => {
  /**
   * Weekly statistics for each exercise. With a mesocycle ID, only that
   * mesocycle. Without one, every mesocycle of the user.
   */
  async function fetchInsightRows(
    mesocycleId: string | null,
  ): Promise<{ rows: InsightRow[]; error: Error | null }> {
    const { data, error } = await supabase.rpc(
      'insights_weekly_exercise_stats',
      mesocycleId ? { p_mesocycle_id: mesocycleId } : {},
    )

    if (error) return { rows: [], error: new Error(error.message) }
    return { rows: (data ?? []) as InsightRow[], error: null }
  }

  return { fetchInsightRows }
})
