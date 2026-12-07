import { describe, it, expect, vi, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import LoginPage from '../pages/login.vue'
import TurnstileWidget from '../components/TurnstileWidget.vue'

const { signInWithOtp } = vi.hoisted(() => ({
  signInWithOtp:
    vi.fn<
      (credentials: {
        email: string
        options: { captchaToken?: string }
      }) => Promise<{ error: { message: string } | null }>
    >(),
}))

vi.mock('@/utils/supabase', () => ({
  supabase: { auth: { signInWithOtp } },
}))

const widgetReset = vi.fn<() => void>()

const TurnstileStub = defineComponent({
  name: 'TurnstileWidget',
  props: { siteKey: String, action: String, modelValue: String },
  emits: ['update:modelValue', 'error'],
  setup(_props, { expose }) {
    expose({ reset: widgetReset })
    return () => h('div', { 'data-test': 'turnstile' })
  },
})

function mountLogin() {
  setActivePinia(createPinia())
  return mount(LoginPage, {
    global: { stubs: { TurnstileWidget: TurnstileStub } },
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('login page with Turnstile', () => {
  it('keeps submit disabled until the widget gives a token', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key')
    const wrapper = mountLogin()
    const widget = wrapper.findComponent(TurnstileWidget)

    expect(widget.props()).toMatchObject({ siteKey: 'site-key', action: 'login' })
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    await wrapper.get('input[type="email"]').setValue('lifter@example.com')
    await wrapper.get('form').trigger('submit')
    expect(signInWithOtp).not.toHaveBeenCalled()

    await widget.vm.$emit('update:modelValue', 'token-1')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('sends the token and shows the confirmation', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key')
    signInWithOtp.mockResolvedValue({ error: null })
    const wrapper = mountLogin()

    await wrapper.get('input[type="email"]').setValue('lifter@example.com')
    await wrapper.findComponent(TurnstileWidget).vm.$emit('update:modelValue', 'token-1')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(signInWithOtp).toHaveBeenCalledOnce()
    expect(signInWithOtp.mock.calls[0]![0]).toMatchObject({
      email: 'lifter@example.com',
      options: { captchaToken: 'token-1' },
    })
    expect(wrapper.text()).toContain('Link sent')
  })

  it('resets the widget after a failed request', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key')
    signInWithOtp.mockResolvedValue({ error: { message: 'captcha verification process failed' } })
    const wrapper = mountLogin()

    await wrapper.get('input[type="email"]').setValue('lifter@example.com')
    await wrapper.findComponent(TurnstileWidget).vm.$emit('update:modelValue', 'token-1')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(widgetReset).toHaveBeenCalledOnce()
    expect(wrapper.get('[role="alert"]').text()).toBe('captcha verification process failed')
  })

  it('shows a message when the widget fails', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key')
    const wrapper = mountLogin()

    await wrapper.findComponent(TurnstileWidget).vm.$emit('error')

    expect(wrapper.get('[role="alert"]').text()).toContain('security check did not load')
  })

  it('works without a widget when no site key is set', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
    signInWithOtp.mockResolvedValue({ error: null })
    const wrapper = mountLogin()

    expect(wrapper.find('[data-test="turnstile"]').exists()).toBe(false)

    await wrapper.get('input[type="email"]').setValue('lifter@example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(signInWithOtp.mock.calls[0]![0].options.captchaToken).toBeUndefined()
    expect(wrapper.text()).toContain('Link sent')
  })
})
