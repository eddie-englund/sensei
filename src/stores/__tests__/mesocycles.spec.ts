import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMesocyclesStore } from '../mesocycles'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: Record<string, unknown>) => unknown>(),
  templates: [] as Record<string, unknown>[],
  deleted: [] as Record<string, unknown>[],
  deleteError: null as { message: string } | null,
  deletedIds: [] as string[],
}))

vi.mock('@/utils/supabase', () => ({
  supabase: {
    rpc: (name: string, args: Record<string, unknown>) => mocks.rpc(name, args),
    from: () => {
      let isDelete = false
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        delete: () => {
          isDelete = true
          return chain
        },
        eq: (_column: string, value: string) => {
          if (isDelete) mocks.deletedIds.push(value)
          return chain
        },
        then: (resolve: (value: { data: unknown; error: unknown }) => void) =>
          resolve(
            isDelete
              ? { data: mocks.deleteError ? null : mocks.deleted, error: mocks.deleteError }
              : { data: mocks.templates, error: null },
          ),
      }
      return chain
    },
  },
}))

const TEMPLATE = {
  id: 'template-1',
  name: 'Coach block',
  description: null,
  source_mesocycle_id: 'meso-1',
  created_by: 'coach-1',
}

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.rpc.mockReset()
  mocks.templates = []
  mocks.deleted = []
  mocks.deleteError = null
  mocks.deletedIds = []
})

describe('mesocycles store: publish as template', () => {
  it('sends the trimmed name and description, then loads the templates again', async () => {
    mocks.rpc.mockResolvedValue({ data: 'template-1', error: null })
    mocks.templates = [TEMPLATE]
    const store = useMesocyclesStore()

    const result = await store.publishAsTemplate('meso-1', '  Coach block ', ' For clients ')

    expect(mocks.rpc).toHaveBeenCalledWith('publish_mesocycle_as_template', {
      p_mesocycle_id: 'meso-1',
      p_name: 'Coach block',
      p_description: 'For clients',
    })
    expect(result.error).toBeNull()
    expect(store.templates).toEqual([TEMPLATE])
  })

  it('sends null for an empty description', async () => {
    mocks.rpc.mockResolvedValue({ data: 'template-1', error: null })

    await useMesocyclesStore().publishAsTemplate('meso-1', 'Coach block', '   ')

    expect(mocks.rpc.mock.calls[0]![1].p_description).toBeNull()
  })

  it('returns the error of the database', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: 'Only a coach can publish a template.' },
    })

    const result = await useMesocyclesStore().publishAsTemplate('meso-1', 'Coach block', '')

    expect(result.error?.message).toBe('Only a coach can publish a template.')
  })
})

describe('mesocycles store: unpublish template', () => {
  it('deletes the template and loads the templates again', async () => {
    mocks.deleted = [{ id: 'template-1' }]
    const store = useMesocyclesStore()
    store.templates = [TEMPLATE]

    const result = await store.unpublishTemplate('template-1')

    expect(mocks.deletedIds).toEqual(['template-1'])
    expect(result.error).toBeNull()
    expect(store.templates).toEqual([])
  })

  it('returns an error when no row was deleted', async () => {
    const result = await useMesocyclesStore().unpublishTemplate('template-1')

    expect(result.error?.message).toBe('You can remove only your own templates.')
  })

  it('returns the error of the database', async () => {
    mocks.deleteError = { message: 'boom' }

    const result = await useMesocyclesStore().unpublishTemplate('template-1')

    expect(result.error?.message).toBe('boom')
  })
})
