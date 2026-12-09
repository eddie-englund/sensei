import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import AccountSheet from '../components/AccountSheet.vue'
import { useRepGuidelinesStore } from '../stores/repGuidelines'

vi.mock('@/stores/passkeys', () => ({ passkeysSupported: () => false }))

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

function button(label: string) {
  return body.findAll('button').find((b) => b.text().startsWith(label))!
}

async function mountSheet(saveError: Error | null = null) {
  const pinia = createPinia()
  const repGuidelines = useRepGuidelinesStore(pinia)
  const fetchSpy = vi.spyOn(repGuidelines, 'fetchGlobal').mockResolvedValue()
  const saveSpy = vi.spyOn(repGuidelines, 'saveGlobal').mockImplementation(async (range) => {
    if (saveError) return { error: saveError }
    repGuidelines.globalRange = range
    return { error: null }
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })

  const wrapper = mount(AccountSheet, {
    props: { open: false },
    global: { plugins: [pinia, router] },
  })
  activeWrapper = wrapper
  await wrapper.setProps({ open: true })
  await flushPromises()
  return { wrapper, repGuidelines, fetchSpy, saveSpy }
}

describe('AccountSheet — rep guidelines', () => {
  it('loads and shows the global range', async () => {
    const { fetchSpy } = await mountSheet()
    expect(fetchSpy).toHaveBeenCalled()
    expect(button('Rep guidelines').text()).toContain('5–20')
  })

  it('opens the rep range sheet and saves the new global range', async () => {
    const { wrapper, saveSpy } = await mountSheet()

    await button('Rep guidelines').trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    await wrapper.setProps({ open: false })

    await body.find('#rep-range-min').setValue('6')
    await body.find('#rep-range-max').setValue('15')
    await button('Save').trigger('click')
    await flushPromises()

    expect(saveSpy).toHaveBeenCalledWith({ min: 6, max: 15 })

    await wrapper.setProps({ open: true })
    expect(button('Rep guidelines').text()).toContain('6–15')
  })

  it('resets the global range to the default', async () => {
    const { wrapper, repGuidelines, saveSpy } = await mountSheet()
    repGuidelines.globalRange = { min: 8, max: 12 }

    await button('Rep guidelines').trigger('click')
    await wrapper.setProps({ open: false })
    await button('Reset to 5–20').trigger('click')
    await flushPromises()

    expect(saveSpy).toHaveBeenCalledWith({ min: 5, max: 20 })
  })

  it('opens the account sheet again with an error when the save fails', async () => {
    const { wrapper } = await mountSheet(new Error('offline'))

    await button('Rep guidelines').trigger('click')
    await wrapper.setProps({ open: false })
    await button('Save').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('update:open')).toEqual([[false], [true]])
    await wrapper.setProps({ open: true })
    expect(body.find('[role="alert"]').text()).toBe('Could not save the rep guidelines. Try again.')
  })
})
