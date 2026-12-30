import { describe, it, expect, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { useVisualViewport } from '../useVisualViewport'

class FakeVisualViewport extends EventTarget {
  height = 800
  offsetTop = 0
}

const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')

function setViewport(viewport: FakeVisualViewport | undefined) {
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
}

function mountComposable() {
  let result!: ReturnType<typeof useVisualViewport>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useVisualViewport()
        return () => h('div')
      },
    }),
  )
  return { wrapper, result }
}

function setLayoutHeight(value: number) {
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value })
}

afterEach(() => {
  delete (document.documentElement as { clientHeight?: number }).clientHeight
  if (original) Object.defineProperty(window, 'visualViewport', original)
  else delete (window as { visualViewport?: unknown }).visualViewport
})

describe('useVisualViewport', () => {
  it('returns an empty style when the browser has no visual viewport', () => {
    setViewport(undefined)
    const { result } = mountComposable()
    expect(result.style.value).toEqual({})
  })

  it('pins to the visible area and follows keyboard resizes', async () => {
    const viewport = new FakeVisualViewport()
    setViewport(viewport)
    const { result } = mountComposable()
    expect(result.style.value).toEqual({ top: '0px', bottom: 'auto', height: '800px' })

    viewport.height = 450
    viewport.offsetTop = 120
    viewport.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(result.style.value).toEqual({ top: '120px', bottom: 'auto', height: '450px' })

    viewport.offsetTop = 60
    viewport.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(result.style.value.top).toBe('60px')
  })

  it('gives no bottom style in the usual case and when the keyboard is open', async () => {
    const viewport = new FakeVisualViewport()
    setViewport(viewport)
    setLayoutHeight(800)
    const { result } = mountComposable()
    expect(result.bottomStyle.value).toEqual({})

    // Keyboard open: the visible area ends above the bottom of the layout viewport.
    viewport.height = 450
    viewport.offsetTop = 120
    viewport.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(result.bottomGap.value).toBe(0)
    expect(result.bottomStyle.value).toEqual({})
  })

  it('moves a bottom element down when the layout viewport stays above the visible area', async () => {
    const viewport = new FakeVisualViewport()
    setViewport(viewport)
    setLayoutHeight(800)
    const { result } = mountComposable()

    // The keyboard closed, but iOS did not move the layout viewport back.
    viewport.offsetTop = 300
    viewport.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(result.bottomGap.value).toBe(300)
    expect(result.bottomStyle.value).toEqual({ transform: 'translateY(300px)' })

    viewport.offsetTop = 0
    viewport.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(result.bottomStyle.value).toEqual({})
  })

  it('reads the viewport again on focusout, when iOS sends no viewport event', async () => {
    const viewport = new FakeVisualViewport()
    setViewport(viewport)
    setLayoutHeight(800)
    const { result } = mountComposable()

    viewport.offsetTop = 200
    window.dispatchEvent(new Event('focusout'))
    await nextTick()
    expect(result.bottomGap.value).toBe(200)
  })
})
