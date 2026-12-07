import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePasskeysStore } from '../passkeys'

const phone = { id: 'pk-1', friendly_name: 'iCloud Keychain', created_at: '2026-12-01T10:00:00Z' }
const laptop = { id: 'pk-2', friendly_name: '1Password', created_at: '2026-12-05T10:00:00Z' }

const mocks = vi.hoisted(() => ({
  list: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: Error | null }>>(),
  remove: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: Error | null }>>(),
  registerPasskey: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: Error | null }>>(),
}))

vi.mock('@/utils/supabase', () => ({
  supabase: {
    auth: {
      registerPasskey: mocks.registerPasskey,
      passkey: { list: mocks.list, delete: mocks.remove },
    },
  },
}))

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.list.mockReset().mockResolvedValue({ data: [phone], error: null })
  mocks.remove.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.registerPasskey.mockReset().mockResolvedValue({ data: laptop, error: null })
})

describe('passkeys store', () => {
  it('loads the passkeys of the user', async () => {
    const store = usePasskeysStore()

    await store.load()

    expect(store.passkeys).toEqual([phone])
    expect(store.loading).toBe(false)
  })

  it('keeps the list when the load fails', async () => {
    const store = usePasskeysStore()
    await store.load()
    const failure = new Error('network')
    mocks.list.mockResolvedValue({ data: null, error: failure })

    const { error } = await store.load()

    expect(error).toBe(failure)
    expect(store.passkeys).toEqual([phone])
  })

  it('adds a registered passkey to the list', async () => {
    const store = usePasskeysStore()
    await store.load()

    const { error } = await store.register()

    expect(error).toBeNull()
    expect(store.passkeys).toEqual([phone, laptop])
  })

  it('does not change the list when the user closes the browser prompt', async () => {
    const failure = new Error('The operation was cancelled')
    mocks.registerPasskey.mockResolvedValue({ data: null, error: failure })
    const store = usePasskeysStore()
    await store.load()

    const { error } = await store.register()

    expect(error).toBe(failure)
    expect(store.passkeys).toEqual([phone])
  })

  it('removes a passkey', async () => {
    const store = usePasskeysStore()
    await store.load()

    await store.remove('pk-1')

    expect(mocks.remove).toHaveBeenCalledWith({ passkeyId: 'pk-1' })
    expect(store.passkeys).toEqual([])
  })

  it('keeps a passkey that the server did not remove', async () => {
    mocks.remove.mockResolvedValue({ data: null, error: new Error('nope') })
    const store = usePasskeysStore()
    await store.load()

    await store.remove('pk-1')

    expect(store.passkeys).toEqual([phone])
  })
})
