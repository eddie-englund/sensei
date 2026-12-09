import { describe, it, expect, afterEach } from 'vitest'
import { mount, DOMWrapper, type VueWrapper } from '@vue/test-utils'
import RepRangeSheet from '../components/RepRangeSheet.vue'

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

function mountSheet(props: Record<string, unknown> = {}) {
  const wrapper = mount(RepRangeSheet, {
    props: { open: true, title: 'Rep guidelines', initialRange: { min: 5, max: 20 }, ...props },
  })
  activeWrapper = wrapper
  return wrapper
}

function button(label: string) {
  return body.findAll('button').find((b) => b.text() === label)!
}

function values() {
  return [
    body.find<HTMLInputElement>('#rep-range-min').element.value,
    body.find<HTMLInputElement>('#rep-range-max').element.value,
  ]
}

describe('RepRangeSheet', () => {
  it('renders nothing when closed', () => {
    mountSheet({ open: false })
    expect(body.find('#rep-range-min').exists()).toBe(false)
  })

  it('shows the initial range', () => {
    mountSheet({ initialRange: { min: 8, max: 12 }, eyebrow: 'All exercises' })
    expect(values()).toEqual(['8', '12'])
    expect(body.text()).toContain('All exercises')
  })

  it('emits the edited range and closes', async () => {
    const wrapper = mountSheet()

    await body.find('#rep-range-min').setValue('8')
    await body.find('#rep-range-max').setValue('12')
    await button('Save').trigger('click')

    expect(wrapper.emitted('save')).toEqual([[{ min: 8, max: 12 }]])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('changes the numbers with the step buttons', async () => {
    const wrapper = mountSheet()

    await body.find('[aria-label="Increase minimum"]').trigger('click')
    await body.find('[aria-label="Decrease maximum"]').trigger('click')
    await button('Save').trigger('click')

    expect(wrapper.emitted('save')).toEqual([[{ min: 6, max: 19 }]])
  })

  it('moves the other limit when a step crosses it', async () => {
    mountSheet({ initialRange: { min: 10, max: 10 } })

    await body.find('[aria-label="Increase minimum"]').trigger('click')
    expect(values()).toEqual(['11', '11'])

    await body.find('[aria-label="Decrease maximum"]').trigger('click')
    expect(values()).toEqual(['10', '10'])
  })

  it('does not step below 1', async () => {
    mountSheet({ initialRange: { min: 1, max: 5 } })
    const decrease = body.find<HTMLButtonElement>('[aria-label="Decrease minimum"]')
    expect(decrease.element.disabled).toBe(true)
  })

  it('blocks the save when the maximum is below the minimum', async () => {
    const wrapper = mountSheet()

    await body.find('#rep-range-min').setValue('12')
    await body.find('#rep-range-max').setValue('8')

    expect(body.find('[role="alert"]').text()).toBe('The maximum must not be below the minimum.')
    expect((button('Save').element as HTMLButtonElement).disabled).toBe(true)
    await button('Save').trigger('click')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('blocks the save when a field is empty or out of the limits', async () => {
    mountSheet()

    await body.find('#rep-range-min').setValue('')
    expect(body.find('[role="alert"]').text()).toBe('Enter the two numbers.')

    await body.find('#rep-range-min').setValue('5')
    await body.find('#rep-range-max').setValue('101')
    expect(body.find('[role="alert"]').text()).toBe('Use whole numbers from 1 to 100.')
  })

  it('shows the reset action only with a label, and emits reset', async () => {
    mountSheet()
    expect(button('Use the global range (5–20)')).toBeUndefined()
    activeWrapper!.unmount()

    const wrapper = mountSheet({ resetLabel: 'Use the global range (5–20)' })
    await button('Use the global range (5–20)').trigger('click')

    expect(wrapper.emitted('reset')).toEqual([[]])
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('reads the initial range again each time it opens', async () => {
    const wrapper = mountSheet({ open: false })
    await wrapper.setProps({ initialRange: { min: 3, max: 6 }, open: true })
    expect(values()).toEqual(['3', '6'])
  })
})
