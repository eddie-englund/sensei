import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'

const session = { access_token: 'token', user: { id: 'user-1', email: 'lifter@example.com' } }

const mocks = vi.hoisted(() => ({
  verifyOtp: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: Error | null }>>(),
  signInWithPasskey:
    vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: Error | null }>>(),
  isAdmin: false,
}))

vi.mock('@/utils/supabase', () => ({
  supabase: {
    auth: { verifyOtp: mocks.verifyOtp, signInWithPasskey: mocks.signInWithPasskey },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { is_admin: mocks.isAdmin } }),
        }),
      }),
    }),
  },
}))

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.verifyOtp.mockReset()
  mocks.signInWithPasskey.mockReset()
  mocks.isAdmin = false
})

describe('verifyEmailCode', () => {
  it('sends the email and the code as an email OTP', async () => {
    mocks.verifyOtp.mockResolvedValue({ data: { session }, error: null })

    await useAuthStore().verifyEmailCode('lifter@example.com', '123456')

    expect(mocks.verifyOtp).toHaveBeenCalledWith({
      email: 'lifter@example.com',
      token: '123456',
      type: 'email',
    })
  })

  it('signs the user in before it returns', async () => {
    mocks.verifyOtp.mockResolvedValue({ data: { session }, error: null })
    mocks.isAdmin = true
    const auth = useAuthStore()

    const { error } = await auth.verifyEmailCode('lifter@example.com', '123456')

    expect(error).toBeNull()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isAdmin).toBe(true)
  })

  it('keeps the user signed out when the code is wrong', async () => {
    const failure = new Error('Token has expired or is invalid')
    mocks.verifyOtp.mockResolvedValue({ data: { session: null }, error: failure })
    const auth = useAuthStore()

    const { error } = await auth.verifyEmailCode('lifter@example.com', '000000')

    expect(error).toBe(failure)
    expect(auth.isAuthenticated).toBe(false)
  })
})

describe('signInWithPasskey', () => {
  it('sends the captcha token and signs the user in', async () => {
    mocks.signInWithPasskey.mockResolvedValue({ data: { session }, error: null })
    const auth = useAuthStore()

    const { error } = await auth.signInWithPasskey('captcha-token')

    expect(mocks.signInWithPasskey).toHaveBeenCalledWith({
      options: { captchaToken: 'captcha-token' },
    })
    expect(error).toBeNull()
    expect(auth.user?.email).toBe('lifter@example.com')
  })

  it('keeps the user signed out when the browser prompt fails', async () => {
    const failure = new Error('The operation was cancelled')
    mocks.signInWithPasskey.mockResolvedValue({ data: null, error: failure })
    const auth = useAuthStore()

    const { error } = await auth.signInWithPasskey()

    expect(error).toBe(failure)
    expect(auth.isAuthenticated).toBe(false)
  })
})
