import { describe, it, expect, afterEach } from 'vitest'
import { effectScope, reactive } from 'vue'
import { moveItem, useDragReorder } from '../useDragReorder'

const ROW_HEIGHT = 50

describe('moveItem', () => {
  it('moves an item down and up in place', () => {
    const list = ['a', 'b', 'c', 'd']
    moveItem(list, 0, 2)
    expect(list).toEqual(['b', 'c', 'a', 'd'])
    moveItem(list, 3, 0)
    expect(list).toEqual(['d', 'b', 'c', 'a'])
  })

  it('clamps the target and ignores an unknown source index', () => {
    const list = ['a', 'b', 'c']
    moveItem(list, 0, 99)
    expect(list).toEqual(['b', 'c', 'a'])
    moveItem(list, 1, -5)
    expect(list).toEqual(['c', 'b', 'a'])
    moveItem(list, -1, 0)
    moveItem(list, 7, 0)
    expect(list).toEqual(['c', 'b', 'a'])
  })
})

describe('useDragReorder', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** Renders rows in the order of `list`, each 50px high, with a handle. */
  function setup(keys: string[]) {
    const list = reactive(keys.map((key) => ({ key })))
    const container = document.createElement('div')
    container.setAttribute('data-reorder-list', '')
    document.body.append(container)

    const handles = new Map<string, HTMLElement>()
    for (const key of keys) {
      const row = document.createElement('div')
      row.dataset.reorderKey = key
      // The position follows the current order of the list, as a rendered list does.
      row.getBoundingClientRect = () => {
        const top = list.findIndex((item) => item.key === key) * ROW_HEIGHT
        return { top, height: ROW_HEIGHT } as DOMRect
      }
      const handle = document.createElement('button')
      row.append(handle)
      container.append(row)
      handles.set(key, handle)
    }

    const scope = effectScope()
    const reorder = scope.run(() => useDragReorder())!

    function pointerDown(key: string, button = 0) {
      const event = new MouseEvent('pointerdown', { button, cancelable: true })
      Object.defineProperty(event, 'currentTarget', { value: handles.get(key) })
      reorder.startDrag(event as PointerEvent, list, key)
      return event
    }

    function pointerMove(clientY: number) {
      window.dispatchEvent(new MouseEvent('pointermove', { clientY }))
    }

    const order = () => list.map((item) => item.key)

    return { list, reorder, scope, pointerDown, pointerMove, order }
  }

  it('reorders the list while the pointer moves and stops on pointerup', () => {
    const { reorder, scope, pointerDown, pointerMove, order } = setup(['a', 'b', 'c', 'd'])

    const down = pointerDown('d')
    expect(down.defaultPrevented).toBe(true)
    expect(reorder.draggingKey.value).toBe('d')

    // Above the middle of row "c" (100..150), below the middle of row "b".
    pointerMove(110)
    expect(order()).toEqual(['a', 'b', 'd', 'c'])

    // Above all rows.
    pointerMove(-20)
    expect(order()).toEqual(['d', 'a', 'b', 'c'])

    // Below the middle of the last row.
    pointerMove(190)
    expect(order()).toEqual(['a', 'b', 'c', 'd'])

    window.dispatchEvent(new MouseEvent('pointerup'))
    expect(reorder.draggingKey.value).toBeNull()

    pointerMove(-20)
    expect(order()).toEqual(['a', 'b', 'c', 'd'])
    scope.stop()
  })

  it('ignores buttons other than the primary button', () => {
    const { reorder, scope, pointerDown, pointerMove, order } = setup(['a', 'b'])

    pointerDown('b', 2)
    expect(reorder.draggingKey.value).toBeNull()
    pointerMove(-20)
    expect(order()).toEqual(['a', 'b'])
    scope.stop()
  })

  it('stops the drag on pointercancel', () => {
    const { reorder, scope, pointerDown } = setup(['a', 'b'])

    pointerDown('b')
    window.dispatchEvent(new MouseEvent('pointercancel'))
    expect(reorder.draggingKey.value).toBeNull()
    scope.stop()
  })

  it('moveBy moves an item by an offset and stays in bounds', () => {
    const { list, reorder, scope, order } = setup(['a', 'b', 'c'])

    reorder.moveBy(list, 'c', -1)
    expect(order()).toEqual(['a', 'c', 'b'])
    reorder.moveBy(list, 'a', -1)
    expect(order()).toEqual(['a', 'c', 'b'])
    reorder.moveBy(list, 'b', 1)
    expect(order()).toEqual(['a', 'c', 'b'])
    scope.stop()
  })
})
