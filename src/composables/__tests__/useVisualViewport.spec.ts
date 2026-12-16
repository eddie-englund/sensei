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

afterEach(() => {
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
})
