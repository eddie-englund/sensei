import { ref } from 'vue'
import { useEventListener } from '@vueuse/core'

interface KeyedItem {
  key: string
}

/** Moves one item of `list` in place. `to` is clamped to the list bounds. */
export function moveItem<T>(list: T[], from: number, to: number) {
  if (from < 0 || from >= list.length) return
  const target = Math.max(0, Math.min(list.length - 1, to))
  if (target === from) return
  const [item] = list.splice(from, 1)
  list.splice(target, 0, item!)
}

/**
 * Pointer and keyboard reordering for a vertical list of keyed items.
 *
 * Markup contract: the list element has `data-reorder-list`, each row has
 * `data-reorder-key="<item key>"`, and the drag handle is inside its row.
 * The list is reordered live while the pointer moves.
 */
export function useDragReorder() {
  const draggingKey = ref<string | null>(null)
  let active: { list: KeyedItem[]; container: HTMLElement } | null = null

  function startDrag(event: PointerEvent, list: KeyedItem[], key: string) {
    if (event.button !== 0) return
    const handle = event.currentTarget as HTMLElement
    const container = handle.closest<HTMLElement>('[data-reorder-list]')
    if (!container) return

    // Stops text selection and native drag while the row moves.
    event.preventDefault()
    active = { list, container }
    draggingKey.value = key
  }

  function onPointerMove(event: PointerEvent) {
    if (!active || draggingKey.value === null) return
    const key = draggingKey.value

    // The new index is the number of other rows whose middle is above the pointer.
    let target = 0
    for (const row of active.container.querySelectorAll<HTMLElement>('[data-reorder-key]')) {
      if (row.dataset.reorderKey === key) continue
      const rect = row.getBoundingClientRect()
      if (event.clientY > rect.top + rect.height / 2) target++
    }

    const from = active.list.findIndex((item) => item.key === key)
    moveItem(active.list, from, target)
  }

  function endDrag() {
    active = null
    draggingKey.value = null
  }

  useEventListener(window, 'pointermove', onPointerMove)
  useEventListener(window, ['pointerup', 'pointercancel'], endDrag)

  /** Moves the item one or more positions. Use for keyboard control. */
  function moveBy(list: KeyedItem[], key: string, offset: number) {
    const from = list.findIndex((item) => item.key === key)
    moveItem(list, from, from + offset)
  }

  return { draggingKey, startDrag, moveBy }
}
