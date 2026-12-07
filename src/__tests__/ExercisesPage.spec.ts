import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createFakeClient, createFakeDb, type FakeDb } from '../stores/__tests__/fakeSupabase'
import ExercisesPage from '../pages/exercises.vue'
import { useAuthStore } from '../stores/auth'

const fake = vi.hoisted(() => ({ db: null as unknown as FakeDb }))

vi.mock('@/utils/supabase', () => ({
  supabase: { from: (table: string) => createFakeClient(fake.db).from(table) },
}))

// the search box debounces; return the value at once so tests stay synchronous
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  refDebounced: <T>(source: T) => source,
}))

const body = new DOMWrapper(document.body)
let activeWrapper: VueWrapper | null = null

beforeEach(() => {
  fake.db = createFakeDb()
  fake.db.tables.exercises = [
    {
      id: 'ex-bench',
      name: 'Bench Press',
      muscle_group: 'chest',
      equipment: 'free-weight',
      secondary_muscle_groups: ['triceps', 'shoulders'],
      created_by: null,
    },
    {
      id: 'ex-row',
      name: 'Barbell Row',
      muscle_group: 'back',
      equipment: 'free-weight',
      secondary_muscle_groups: [],
      created_by: null,
    },
    {
      id: 'ex-mine',
      name: 'Zottman Curl',
      muscle_group: 'biceps',
      equipment: 'cable',
      secondary_muscle_groups: [],
      created_by: 'user-1',
    },
  ]
})

afterEach(() => {
  activeWrapper?.unmount()
  activeWrapper = null
  document.body.innerHTML = ''
})

async function mountPage({ isAdmin = false }: { isAdmin?: boolean } = {}) {
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'user-1' } }
  auth.isAdmin = isAdmin
  const wrapper = mount(ExercisesPage, { global: { plugins: [pinia] }, attachTo: document.body })
  activeWrapper = wrapper
  await flushPromises()
  return wrapper
}

function editButton(wrapper: VueWrapper, name: string) {
  return wrapper.find(`button[aria-label="Edit ${name}"]`)
}

function scopeButton(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button[aria-pressed]').find((b) => b.text().startsWith(label))!
}

describe('exercises page', () => {
  it('lists every exercise grouped by muscle group, in anatomical order', async () => {
    const wrapper = await mountPage()

    expect(wrapper.findAll('h2').map((h) => h.text())).toEqual(['Chest', 'Back', 'Biceps'])
    expect(wrapper.text()).toContain('Bench Press')
    expect(wrapper.text()).toContain('Free Weight · + Triceps, Shoulders')
    expect(wrapper.text()).toContain('Library · 3')
  })

  it('lets a non-admin edit only their own exercises', async () => {
    const wrapper = await mountPage({ isAdmin: false })

    expect(editButton(wrapper, 'Zottman Curl').exists()).toBe(true)
    expect(editButton(wrapper, 'Bench Press').exists()).toBe(false)
    expect(wrapper.findAll('.sr-only').filter((s) => s.text() === 'Read-only')).toHaveLength(2)
    expect(wrapper.text()).toContain('App-wide exercises are read-only')
  })

  it('lets an admin edit app-wide exercises too', async () => {
    const wrapper = await mountPage({ isAdmin: true })

    expect(editButton(wrapper, 'Bench Press').exists()).toBe(true)
    expect(editButton(wrapper, 'Zottman Curl').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Read-only')
  })

  it('filters by scope and shows the count of each scope', async () => {
    const wrapper = await mountPage()

    expect(scopeButton(wrapper, 'All').text()).toBe('All 3')
    expect(scopeButton(wrapper, 'App-wide').text()).toBe('App-wide 2')
    expect(scopeButton(wrapper, 'Mine').text()).toBe('Mine 1')

    await scopeButton(wrapper, 'Mine').trigger('click')
    expect(wrapper.text()).toContain('Zottman Curl')
    expect(wrapper.text()).not.toContain('Bench Press')

    await scopeButton(wrapper, 'App-wide').trigger('click')
    expect(wrapper.text()).toContain('Bench Press')
    expect(wrapper.text()).not.toContain('Zottman Curl')
  })

  it('filters by search text and shows an empty state with no match', async () => {
    const wrapper = await mountPage()

    await wrapper.find('input[type="search"]').setValue('row')
    expect(wrapper.text()).toContain('Barbell Row')
    expect(wrapper.text()).not.toContain('Bench Press')

    await wrapper.find('input[type="search"]').setValue('deadlift')
    expect(wrapper.text()).toContain('No exercise matches “deadlift”.')
  })

  it('opens the edit sheet with the exercise filled in, and saves changes', async () => {
    const wrapper = await mountPage()

    await editButton(wrapper, 'Zottman Curl').trigger('click')
    const nameInput = body.find<HTMLInputElement>('input[aria-label="Exercise name"]')
    expect(nameInput.element.value).toBe('Zottman Curl')

    await nameInput.setValue('Hammer Curl')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Save changes')!
      .trigger('click')
    await flushPromises()

    expect(fake.db.tables.exercises!.find((e) => e.id === 'ex-mine')!.name).toBe('Hammer Curl')
    expect(wrapper.text()).toContain('Hammer Curl')
  })

  it('deletes an exercise after confirmation', async () => {
    const wrapper = await mountPage()

    await editButton(wrapper, 'Zottman Curl').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Delete exercise')!
      .trigger('click')
    expect(body.find('[role="alertdialog"]').text()).toContain('Delete exercise?')

    await body
      .find('[role="alertdialog"]')
      .findAll('button')
      .find((b) => b.text() === 'Delete')!
      .trigger('click')
    await flushPromises()

    expect(fake.db.tables.exercises!.map((e) => e.id)).not.toContain('ex-mine')
    expect(wrapper.text()).not.toContain('Zottman Curl')
  })

  it('keeps the sheet open and explains why when the exercise is in use', async () => {
    const wrapper = await mountPage({ isAdmin: true })
    fake.db.failOn = { table: 'exercises', op: 'delete', code: '23503' }

    await editButton(wrapper, 'Bench Press').trigger('click')
    await body
      .findAll('button')
      .find((b) => b.text() === 'Delete exercise')!
      .trigger('click')
    await body
      .find('[role="alertdialog"]')
      .findAll('button')
      .find((b) => b.text() === 'Delete')!
      .trigger('click')
    await flushPromises()

    expect(body.find('[role="alert"]').text()).toContain('This exercise is in a mesocycle')
    expect(wrapper.text()).toContain('Bench Press')
  })
})
