import { test, expect, type Page } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'

const USER_ID = '00000000-0000-0000-0000-000000000001'

interface ExerciseRow {
  id: string
  name: string
  muscle_group: string
  equipment: string
  secondary_muscle_groups: string[]
  created_by: string | null
}

function idFilter(url: string) {
  return new URL(url).searchParams.get('id')?.replace(/^eq\./, '') ?? null
}

/** Mocks the exercises table. An id in `inUse` fails to delete like a foreign key would. */
async function mockExercisesApi(page: Page, options: { isAdmin: boolean; inUse?: string[] }) {
  const rows: ExerciseRow[] = [
    {
      id: 'ex-bench',
      name: 'Bench Press',
      muscle_group: 'chest',
      equipment: 'free-weight',
      secondary_muscle_groups: ['triceps'],
      created_by: null,
    },
    {
      id: 'ex-squat',
      name: 'Back Squat',
      muscle_group: 'quads',
      equipment: 'free-weight',
      secondary_muscle_groups: ['glutes'],
      created_by: null,
    },
    {
      id: 'ex-mine',
      name: 'Zottman Curl',
      muscle_group: 'biceps',
      equipment: 'free-weight',
      secondary_muscle_groups: [],
      created_by: USER_ID,
    },
  ]

  await page.route('**/rest/v1/profiles*', (route) =>
    route.fulfill({ json: { is_admin: options.isAdmin } }),
  )

  await page.route('**/rest/v1/exercises*', async (route) => {
    const request = route.request()
    const id = idFilter(request.url())

    if (request.method() === 'PATCH') {
      const row = rows.find((r) => r.id === id)!
      Object.assign(row, request.postDataJSON())
      return route.fulfill({ json: row })
    }

    if (request.method() === 'DELETE') {
      if (id && options.inUse?.includes(id)) {
        return route.fulfill({
          status: 409,
          json: { code: '23503', message: 'violates foreign key constraint', details: null },
        })
      }
      const index = rows.findIndex((r) => r.id === id)
      const [removed] = rows.splice(index, 1)
      return route.fulfill({ json: [{ id: removed!.id }] })
    }

    return route.fulfill({ json: [...rows].sort((a, b) => a.name.localeCompare(b.name)) })
  })
}

test('a user sees app-wide exercises as read-only and edits their own', async ({ page }) => {
  await mockAuthedSession(page)
  await mockExercisesApi(page, { isAdmin: false })

  await page.goto('/exercises')
  await expect(page.getByRole('heading', { name: 'Exercises' })).toBeVisible()
  await expect(page.getByText('Bench Press')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit Bench Press' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Edit Zottman Curl' }).click()
  await page.getByLabel('Exercise name').fill('Hammer Curl')
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page.getByRole('button', { name: 'Edit Hammer Curl' })).toBeVisible()

  await page.getByRole('button', { name: /^Mine/ }).click()
  await expect(page.getByText('Bench Press')).toHaveCount(0)
  await expect(page.getByText('Hammer Curl')).toBeVisible()
})

test('a user deletes their own exercise after confirmation', async ({ page }) => {
  await mockAuthedSession(page)
  await mockExercisesApi(page, { isAdmin: false })

  await page.goto('/exercises')
  await page.getByRole('button', { name: 'Edit Zottman Curl' }).click()
  await page.getByRole('button', { name: 'Delete exercise' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()

  await expect(page.getByText('Zottman Curl')).toHaveCount(0)
})

test('an admin edits an app-wide exercise and cannot delete one in use', async ({ page }) => {
  await mockAuthedSession(page)
  await mockExercisesApi(page, { isAdmin: true, inUse: ['ex-bench'] })

  await page.goto('/exercises')
  await page.getByRole('button', { name: 'Edit Bench Press' }).click()
  await page.getByRole('button', { name: 'Delete exercise' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()

  await expect(page.getByRole('alert')).toContainText('This exercise is in a mesocycle')

  await page.getByLabel('Exercise name').fill('Flat Bench Press')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('button', { name: 'Edit Flat Bench Press' })).toBeVisible()
})

async function openPlanPage(page: Page) {
  await mockAuthedSession(page)
  await mockExercisesApi(page, { isAdmin: false })
  await page.route('**/rest/v1/mesocycles*', (route) => route.fulfill({ json: null }))
  await page.route('**/rest/v1/mesocycle_templates*', (route) => route.fulfill({ json: [] }))
  await page.goto('/mesocycles/plan')
  await expect(page.getByRole('heading', { name: 'Plan mesocycle' })).toBeVisible()
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the account sheet links to the exercise library', async ({ page }) => {
    await openPlanPage(page)

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: 'Account' })
      .click()
    await page.getByRole('button', { name: 'Exercises' }).click()

    await expect(page).toHaveURL(/\/exercises$/)
    await expect(page.getByRole('heading', { name: 'Exercises' })).toBeVisible()
  })
})

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the sidebar links to the exercise library', async ({ page }) => {
    await openPlanPage(page)

    await page.getByRole('complementary').getByRole('button', { name: 'Exercises' }).click()

    await expect(page).toHaveURL(/\/exercises$/)
    await expect(page.getByRole('heading', { name: 'Exercises' })).toBeVisible()
  })
})
