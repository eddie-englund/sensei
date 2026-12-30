import { computed, ref } from 'vue'
import { useEventListener } from '@vueuse/core'

/**
 * Tracks the visual viewport: the part of the page that the user can see.
 * On mobile, the on-screen keyboard makes the visual viewport smaller, but
 * `position: fixed` elements stay sized to the layout viewport and go under
 * the keyboard. Use `style` on a fixed overlay to keep it above the keyboard.
 *
 * iOS can also leave the layout viewport above the visible area after the
 * keyboard closes (for example when a system alert closes the keyboard). Then
 * an element with `position: fixed; bottom: 0` stays in the middle of the
 * screen. Use `bottomStyle` on such an element to keep it on the bottom edge.
 */
export function useVisualViewport() {
  const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
  const height = ref<number | null>(null)
  const offsetTop = ref(0)
  const layoutHeight = ref(0)

  function update() {
    if (!viewport) return
    height.value = viewport.height
    offsetTop.value = viewport.offsetTop
    layoutHeight.value = document.documentElement.clientHeight
  }

  update()
  useEventListener(viewport, 'resize', update, { passive: true })
  useEventListener(viewport, 'scroll', update, { passive: true })
  // iOS does not always send a visual viewport event when the keyboard closes.
  // These events read the viewport again, so a wrong position does not stay.
  useEventListener(window, ['resize', 'scroll', 'focusout', 'pageshow'], update, { passive: true })
  useEventListener(document, 'visibilitychange', update, { passive: true })

  /** Inline style that pins a fixed element to the visible area. */
  const style = computed(() =>
    height.value === null
      ? {}
      : { top: `${offsetTop.value}px`, bottom: 'auto', height: `${height.value}px` },
  )

  /**
   * The distance in px from the bottom of the layout viewport down to the
   * bottom of the visible area. It is 0 in the usual case, and when the
   * keyboard is open (the visible area then ends above the layout viewport).
   */
  const bottomGap = computed(() => {
    if (height.value === null) return 0
    const gap = Math.round(offsetTop.value + height.value - layoutHeight.value)
    return gap > 1 ? gap : 0
  })

  /** Inline style that keeps a `fixed bottom-0` element on the bottom edge. */
  const bottomStyle = computed(() =>
    bottomGap.value === 0 ? {} : { transform: `translateY(${bottomGap.value}px)` },
  )

  return { height, offsetTop, style, bottomGap, bottomStyle }
}
