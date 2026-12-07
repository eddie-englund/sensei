import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TurnstileWidget from '../components/TurnstileWidget.vue'

const { load } = vi.hoisted(() => ({ load: vi.fn<() => Promise<unknown>>() }))

vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useScriptTag: () => ({ load }),
}))

type RenderOptions = Parameters<NonNullable<Window['turnstile']>['render']>[1]

const render = vi.fn<(container: HTMLElement, options: RenderOptions) => string>()
const reset = vi.fn<(widgetId: string) => void>()
const remove = vi.fn<(widgetId: string) => void>()

function mountWidget() {
  return mount(TurnstileWidget, { props: { siteKey: 'site-key', action: 'login' } })
}

function renderOptions(): RenderOptions {
  return render.mock.calls[0]![1]
}

beforeEach(() => {
  load.mockResolvedValue(undefined)
  render.mockReturnValue('widget-1')
  window.turnstile = { render, reset, remove }
})

afterEach(() => {
  vi.resetAllMocks()
  delete window.turnstile
})

describe('TurnstileWidget', () => {
  it('renders the widget with the site key and action', async () => {
    const wrapper = mountWidget()
    await flushPromises()

    expect(render).toHaveBeenCalledOnce()
    expect(render.mock.calls[0]![0]).toBe(wrapper.element)
    expect(renderOptions()).toMatchObject({ sitekey: 'site-key', action: 'login' })
  })

  it('emits the token, and clears it when the token expires', async () => {
    const wrapper = mountWidget()
    await flushPromises()

    renderOptions().callback!('token-1')
    renderOptions()['expired-callback']!()

    expect(wrapper.emitted('update:modelValue')).toEqual([['token-1'], ['']])
  })

  it('resets its own widget and clears the token', async () => {
    const wrapper = mountWidget()
    await flushPromises()
    renderOptions().callback!('token-1')

    wrapper.vm.reset()

    expect(reset).toHaveBeenCalledWith('widget-1')
    expect(wrapper.emitted('update:modelValue')).toEqual([['token-1'], ['']])
  })

  it('removes the widget on unmount', async () => {
    const wrapper = mountWidget()
    await flushPromises()

    wrapper.unmount()

    expect(remove).toHaveBeenCalledWith('widget-1')
  })

  it('emits error when the script does not load', async () => {
    load.mockRejectedValue(new Error('blocked'))
    const wrapper = mountWidget()
    await flushPromises()

    expect(render).not.toHaveBeenCalled()
    expect(wrapper.emitted('error')).toHaveLength(1)
  })

  it('emits error when the widget reports a failure', async () => {
    const wrapper = mountWidget()
    await flushPromises()

    renderOptions()['error-callback']!('110200')

    expect(wrapper.emitted('error')).toHaveLength(1)
  })
})
