import { describe, it, expect, vi, afterEach } from 'vitest'
import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PublishTemplateSheet from '../components/PublishTemplateSheet.vue'
import { useMesocyclesStore, type MesocycleTemplate } from '../stores/mesocycles'

vi.mock('@/utils/supabase', () => ({ supabase: {} }))

const MESOCYCLE = { id: 'meso-1', name: 'Spring block', created_at: '2026-01-01T00:00:00Z' }
const TEMPLATE: MesocycleTemplate = {
  id: 'template-1',
  name: 'Coach block',
  description: 'For clients',
  source_mesocycle_id: 'meso-1',
  created_by: 'coach-1',
}

afterEach(() => {
  document.body.innerHTML = ''
})

async function mountSheet(template: MesocycleTemplate | null = null) {
  const pinia = createPinia()
  const store = useMesocyclesStore(pinia)
  const wrapper = mount(PublishTemplateSheet, {
    props: { open: false, mesocycle: MESOCYCLE, template },
    global: { plugins: [pinia] },
    attachTo: document.body,
  })
  await wrapper.setProps({ open: true })
  return { wrapper, store, body: new DOMWrapper(document.body) }
}

function button(body: DOMWrapper<Element>, text: string) {
  return body.findAll('button').find((candidate) => candidate.text() === text)!
}

describe('PublishTemplateSheet: publish', () => {
  it('starts with the mesocycle name and publishes the entered text', async () => {
    const { wrapper, store, body } = await mountSheet()
    const publish = vi.spyOn(store, 'publishAsTemplate').mockResolvedValue({ error: null })

    const name = body.find<HTMLInputElement>('#publish-template-name')
    expect(name.element.value).toBe('Spring block')

    await name.setValue('Coach block')
    await body.find('#publish-template-description').setValue('For clients')
    await body.find('form').trigger('submit')
    await flushPromises()

    expect(publish).toHaveBeenCalledWith('meso-1', 'Coach block', 'For clients')
    expect(wrapper.emitted('published')).toEqual([['meso-1']])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('does not publish without a name', async () => {
    const { store, body } = await mountSheet()
    const publish = vi.spyOn(store, 'publishAsTemplate')

    await body.find('#publish-template-name').setValue('   ')
    await body.find('form').trigger('submit')
    await flushPromises()

    expect(publish).not.toHaveBeenCalled()
    expect(body.find('[role="alert"]').text()).toBe('Name the template before you publish it.')
  })

  it('shows the error and stays open when the publish fails', async () => {
    const { wrapper, store, body } = await mountSheet()
    vi.spyOn(store, 'publishAsTemplate').mockResolvedValue({
      error: new Error('A template can use only app-wide exercises.'),
    })

    await body.find('form').trigger('submit')
    await flushPromises()

    expect(body.find('[role="alert"]').text()).toBe('A template can use only app-wide exercises.')
    expect(wrapper.emitted('published')).toBeUndefined()
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })
})

describe('PublishTemplateSheet: published mesocycle', () => {
  it('shows the template and no publish form', async () => {
    const { body } = await mountSheet(TEMPLATE)

    expect(body.text()).toContain('Published template')
    expect(body.text()).toContain('Coach block')
    expect(body.text()).toContain('For clients')
    expect(body.find('form').exists()).toBe(false)
  })

  it('removes the template only after the confirmation', async () => {
    const { wrapper, store, body } = await mountSheet(TEMPLATE)
    const unpublish = vi.spyOn(store, 'unpublishTemplate').mockResolvedValue({ error: null })

    await button(body, 'Remove template').trigger('click')
    expect(unpublish).not.toHaveBeenCalled()

    await button(body.find('[role="alertdialog"]'), 'Remove').trigger('click')
    await flushPromises()

    expect(unpublish).toHaveBeenCalledWith('template-1')
    expect(wrapper.emitted('unpublished')).toEqual([['meso-1']])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('keeps the template when the confirmation is cancelled', async () => {
    const { store, body } = await mountSheet(TEMPLATE)
    const unpublish = vi.spyOn(store, 'unpublishTemplate')

    await button(body, 'Remove template').trigger('click')
    await button(body.find('[role="alertdialog"]'), 'Cancel').trigger('click')

    expect(unpublish).not.toHaveBeenCalled()
    expect(body.find('[role="alertdialog"]').exists()).toBe(false)
  })
})
