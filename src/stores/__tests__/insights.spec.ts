import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { Session } from '@supabase/supabase-js'
import { useAuthStore } from '../auth'
import { useInsightsStore } from '../insights'

const rpc = vi.fn<(name: string, args: Record<string, unknown>) => unknown>()

vi.mock('@/utils/supabase', () => ({
  supabase: { rpc: (name: string, args: Record<string, unknown>) => rpc(name, args) },
}))

beforeEach(() => {
  setActivePinia(createPinia())
  rpc.mockReset()
})

describe('insights store', () => {
  it('asks for one mesocycle when an ID is given', async () => {
    const rows = [{ exercise_id: 'bench', sets: 3 }]
    rpc.mockResolvedValue({ data: rows, error: null })

    const result = await useInsightsStore().fetchInsightRows('meso-1')

    expect(rpc).toHaveBeenCalledWith('insights_weekly_exercise_stats', {
      p_mesocycle_id: 'meso-1',
    })
    expect(result).toEqual({ rows, error: null })
  })

  it('asks for all mesocycles when no ID is given', async () => {
    rpc.mockResolvedValue({ data: [], error: null })

    await useInsightsStore().fetchInsightRows(null)

    expect(rpc).toHaveBeenCalledWith('insights_weekly_exercise_stats', {})
  })

  it('returns no rows and the error when the request fails', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })

    const result = await useInsightsStore().fetchInsightRows(null)

    expect(result.rows).toEqual([])
    expect(result.error?.message).toBe('boom')
  })

  describe('rows of an earlier request', () => {
    const benchA = { mesocycle_id: 'meso-a', exercise_id: 'bench', sets: 3 }
    const squatB = { mesocycle_id: 'meso-b', exercise_id: 'squat', sets: 5 }

    it('has no rows before the first request', () => {
      const store = useInsightsStore()

      expect(store.cachedRows(null)).toBeNull()
      expect(store.cachedRows('meso-a')).toBeNull()
    })

    it('keeps the rows of each request', async () => {
      const store = useInsightsStore()
      rpc.mockResolvedValueOnce({ data: [benchA], error: null })
      await store.fetchInsightRows('meso-a')

      expect(store.cachedRows('meso-a')).toEqual([benchA])
      expect(store.cachedRows('meso-b')).toBeNull()
      expect(store.cachedRows(null)).toBeNull()
    })

    it('takes the rows of a mesocycle from the all-time rows', async () => {
      const store = useInsightsStore()
      rpc.mockResolvedValueOnce({ data: [benchA, squatB], error: null })
      await store.fetchInsightRows(null)

      expect(store.cachedRows('meso-b')).toEqual([squatB])
      expect(store.cachedRows('meso-none')).toEqual([])
    })

    it('keeps the old rows when a new request fails', async () => {
      const store = useInsightsStore()
      rpc.mockResolvedValueOnce({ data: [benchA], error: null })
      await store.fetchInsightRows(null)
      rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      await store.fetchInsightRows(null)

      expect(store.cachedRows(null)).toEqual([benchA])
    })

    it('makes one request when two callers ask at the same time', async () => {
      const store = useInsightsStore()
      rpc.mockResolvedValue({ data: [benchA], error: null })

      const [first, second] = await Promise.all([
        store.fetchInsightRows(null),
        store.fetchInsightRows(null),
      ])
      expect(rpc).toHaveBeenCalledTimes(1)
      expect(second).toBe(first)

      await store.fetchInsightRows(null)
      expect(rpc).toHaveBeenCalledTimes(2)
    })

    it('removes the rows when the user changes', async () => {
      const auth = useAuthStore()
      auth.session = { user: { id: 'user-a' } } as Session
      const store = useInsightsStore()
      rpc.mockResolvedValueOnce({ data: [benchA], error: null })
      await store.fetchInsightRows(null)
      expect(store.cachedRows(null)).toEqual([benchA])

      auth.session = null
      await nextTick()

      expect(store.cachedRows(null)).toBeNull()
    })
  })
})
