import { test, expect } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { is_admin: false } }))
  await page.route('**/rest/v1/mesocycles*', (route) => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/exercises*', (route) =>
    route.fulfill({
      json: [
        { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'free-weight' },
        { id: 'e-hack', name: 'Hack Squat', muscle_group: 'quads', equipment: 'machine' },
        { id: 'e-ext', name: 'Leg Extension', muscle_group: 'quads', equipment: 'machine' },
        { id: 'e-lat', name: 'Lat Pulldown', muscle_group: 'back', equipment: 'cable' },
      ],
    }),
  )
})

test('a slot with a muscle group shows only the exercises of that muscle group', async ({
  page,
}) => {
  await page.goto('/mesocycles/build')

  await page.getByRole('button', { name: 'Set muscle group' }).click()
  await page.getByRole('button', { name: 'Quads', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Muscle group: Quads' })).toBeVisible()

  await page.getByRole('button', { name: 'Select exercise' }).click()
  await expect(page.getByRole('button', { name: 'Hack Squat', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Leg Extension', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bench Press', exact: true })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Lat Pulldown', exact: true })).toBeHidden()

  await page.getByRole('button', { name: 'Leg Extension', exact: true }).click()
  await expect(page.locator('[data-reorder-key]')).toHaveText(/Leg Extension/)
})

test('the exercise sheet keeps its height and its custom exercise button during a search', async ({
  page,
}) => {
  await page.goto('/mesocycles/build')
  await page.getByRole('button', { name: 'Select exercise' }).click()

  const sheet = page.locator('[data-exercise-sheet]')
  const addCustom = page.getByRole('button', { name: 'Add custom exercise' })
  // Measure after the sheet has moved into position.
  await sheet.evaluate((element) =>
    Promise.all(
      element
        .closest('section')!
        .getAnimations()
        .map((animation) => animation.finished),
    ),
  )
  const heightBefore = (await sheet.boundingBox())!.height
  const addCustomBefore = (await addCustom.boundingBox())!

  await page.getByLabel('Search exercises').fill('no such exercise')
  await expect(page.getByText('No exercises found.')).toBeVisible()

  expect((await sheet.boundingBox())!.height).toBeCloseTo(heightBefore, 1)
  expect((await addCustom.boundingBox())!.y).toBeCloseTo(addCustomBefore.y, 1)
  await expect(addCustom).toBeInViewport()
})

test('a change of the muscle group removes an exercise of a different muscle group', async ({
  page,
}) => {
  await page.goto('/mesocycles/build')
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name: 'Bench Press', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Muscle group: Chest' })).toBeVisible()

  await page.getByRole('button', { name: 'Muscle group: Chest' }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()

  await expect(page.getByRole('button', { name: 'Select exercise' })).toBeVisible()
  await expect(page.getByText('Bench Press')).toBeHidden()
})
