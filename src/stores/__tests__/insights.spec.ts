import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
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
})
