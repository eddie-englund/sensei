import { describe, it, expect, afterEach } from 'vitest'
import { mount, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import RemoveSetScopeSheet from '../components/RemoveSetScopeSheet.vue'

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

function mountSheet(props: { open: boolean; setNumber?: number }) {
  const wrapper = mount(RemoveSetScopeSheet, {
    props: { setNumber: 3, ...props },
  })
  activeWrapper = wrapper
  return wrapper
}

describe('RemoveSetScopeSheet', () => {
  it('renders nothing when closed', () => {
    mountSheet({ open: false })
    expect(body.find('section').exists()).toBe(false)
  })

  it('shows the set number and both scope choices', () => {
    mountSheet({ open: true, setNumber: 3 })

    expect(body.text()).toContain('Remove set 3')
    expect(body.findAll('button').some((b) => b.text() === 'Remove from this week only')).toBe(true)
    expect(
      body
        .findAll('button')
        .some((b) => b.text() === 'Remove from this week and all following weeks'),
    ).toBe(true)
  })

  it('emits remove with "week" and closes when choosing this week only', async () => {
    const wrapper = mountSheet({ open: true })
    const button = body.findAll('button').find((b) => b.text() === 'Remove from this week only')!
    await button.trigger('click')

    expect(wrapper.emitted('remove')).toEqual([['week']])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('emits remove with "mesocycle" and closes when choosing all following weeks', async () => {
    const wrapper = mountSheet({ open: true })
    const button = body
      .findAll('button')
      .find((b) => b.text() === 'Remove from this week and all following weeks')!
    await button.trigger('click')

    expect(wrapper.emitted('remove')).toEqual([['mesocycle']])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('closes on Escape without emitting remove', async () => {
    const wrapper = mountSheet({ open: true })
    await body.find('section').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(wrapper.emitted('remove')).toBeUndefined()
  })
})
