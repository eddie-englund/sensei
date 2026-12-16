import { computed, ref } from 'vue'
import { useEventListener } from '@vueuse/core'

/**
 * Tracks the visual viewport: the part of the page that the user can see.
 * On mobile, the on-screen keyboard makes the visual viewport smaller, but
 * `position: fixed` elements stay sized to the layout viewport and go under
 * the keyboard. Use `style` on a fixed overlay to keep it above the keyboard.
 */
export function useVisualViewport() {
  const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
  const height = ref<number | null>(null)
  const offsetTop = ref(0)

  function update() {
    if (!viewport) return
    height.value = viewport.height
    offsetTop.value = viewport.offsetTop
  }

  update()
  useEventListener(viewport, 'resize', update, { passive: true })
  useEventListener(viewport, 'scroll', update, { passive: true })

  /** Inline style that pins a fixed element to the visible area. */
  const style = computed(() =>
    height.value === null
      ? {}
      : { top: `${offsetTop.value}px`, bottom: 'auto', height: `${height.value}px` },
  )

  return { height, offsetTop, style }
}
