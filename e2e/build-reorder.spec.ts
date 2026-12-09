import { test, expect, type Page } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { is_admin: false } }))
  await page.route('**/rest/v1/mesocycles*', (route) => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/exercises*', (route) =>
    route.fulfill({
      json: [
        { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
        { id: 'e-lat', name: 'Lat Pulldown', muscle_group: 'back', equipment: 'Cable' },
        { id: 'e-squat', name: 'Belt Squat', muscle_group: 'quads', equipment: 'Machine' },
      ],
    }),
  )
})

const rows = (page: Page) => page.locator('[data-reorder-key]')
const handles = (page: Page) => page.getByRole('button', { name: /^Reorder exercise/ })

async function pickExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function buildThreeExercises(page: Page) {
  await page.goto('/mesocycles/build')
  await pickExercise(page, 'Bench Press')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await pickExercise(page, 'Lat Pulldown')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await pickExercise(page, 'Belt Squat')
  await expect(rows(page)).toHaveText([/Bench Press/, /Lat Pulldown/, /Belt Squat/])
}

test('dragging the handle moves an exercise to a new position', async ({ page }) => {
  await buildThreeExercises(page)

  const handleBox = (await handles(page).nth(2).boundingBox())!
  const targetBox = (await rows(page).nth(1).boundingBox())!

  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2)
  await page.mouse.down()
  // Stop above the middle of the second row: the dragged row goes before it.
  await page.mouse.move(handleBox.x + handleBox.width / 2, targetBox.y + 4, { steps: 8 })
  await page.mouse.up()

  await expect(rows(page)).toHaveText([/Bench Press/, /Belt Squat/, /Lat Pulldown/])
})

test('the arrow keys move an exercise and keep the focus on its handle', async ({ page }) => {
  await buildThreeExercises(page)

  await handles(page).nth(0).focus()
  await page.keyboard.press('ArrowDown')
  await expect(rows(page)).toHaveText([/Lat Pulldown/, /Bench Press/, /Belt Squat/])
  await expect(handles(page).nth(1)).toBeFocused()

  await page.keyboard.press('ArrowDown')
  await expect(rows(page)).toHaveText([/Lat Pulldown/, /Belt Squat/, /Bench Press/])

  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(rows(page)).toHaveText([/Bench Press/, /Lat Pulldown/, /Belt Squat/])
})
