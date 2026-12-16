import { test, expect, type Locator, type Page } from '@playwright/test'
import { holdApi, mockAuthedSession } from './support/mockSupabase'
import { mockManageApi } from './support/mockManage'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockAuthedSession(page)
  await mockManageApi(page, { isAdmin: false })
})

/** The top left corner. A font that loads late changes it, so wait for the fonts. */
async function cornerOf(page: Page, locator: Locator) {
  await expect(locator).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const box = await locator.boundingBox()
  return { x: Math.round(box!.x), y: Math.round(box!.y) }
}

test('the Today page and the workout page show one skeleton, then the workout', async ({
  page,
}) => {
  const release = await holdApi(page)
  await page.goto('/')

  const skeleton = page.getByTestId('workout-skeleton')
  await expect(skeleton).toContainText('Loading your workout')
  const progress = await cornerOf(page, page.getByText('Sets logged'))
  const card = await cornerOf(page, skeleton.locator('.card').first())
  const set = await cornerOf(page, skeleton.locator('[data-ghost-set]').first())

  release()
  await expect(page).toHaveURL(/\/workouts\/open-day$/)
  await expect(page.getByRole('heading', { name: 'Push' })).toBeVisible()
  await expect(skeleton).toHaveCount(0)
  expect(await cornerOf(page, page.getByText('Sets logged'))).toEqual(progress)
  expect(await cornerOf(page, page.getByRole('article').first())).toEqual(card)
  expect(await cornerOf(page, page.getByRole('button', { name: 'Set 1' }))).toEqual(set)
})

test('the workout list keeps its layout when the workouts come', async ({ page }) => {
  const release = await holdApi(page)
  await page.goto('/workouts/list')

  const skeleton = page.getByTestId('workout-list-skeleton')
  const week = await cornerOf(page, skeleton.getByText('Week 1'))

  release()
  await expect(page.getByRole('button', { name: /Push/ }).first()).toBeVisible()
  await expect(skeleton).toHaveCount(0)
  expect(await cornerOf(page, page.getByRole('heading', { name: 'Week 1' }))).toEqual(week)
})

test('the exercise library keeps its layout and shows no count of 0', async ({ page }) => {
  const release = await holdApi(page)
  await page.goto('/exercises')

  const skeleton = page.getByTestId('exercises-skeleton')
  const chest = await cornerOf(page, skeleton.getByText('Chest'))
  await expect(page.getByRole('button', { name: 'All', exact: true })).toBeVisible()

  release()
  await expect(page.getByText('Bench Press')).toBeVisible()
  await expect(skeleton).toHaveCount(0)
  expect(await cornerOf(page, page.getByRole('heading', { name: 'Chest' }))).toEqual(chest)
})

test('the plan page does not say that there are no templates while they load', async ({ page }) => {
  const release = await holdApi(page)
  await page.goto('/mesocycles/plan')

  await expect(page.getByTestId('templates-skeleton')).toBeVisible()
  await expect(page.getByTestId('mesocycles-skeleton')).toBeVisible()
  await expect(page.getByText('No templates available yet.')).toHaveCount(0)
  const blank = await cornerOf(page, page.getByText('Blank mesocycle'))

  release()
  await expect(page.getByText('Coach block')).toBeVisible()
  await expect(page.getByTestId('mesocycles-skeleton')).toHaveCount(0)
  expect(await cornerOf(page, page.getByText('Blank mesocycle'))).toEqual(blank)
})

test('the rep range page keeps its layout when the ranges come', async ({ page }) => {
  // This page asks for the list of workouts, not for one workout.
  await page.route('**/rest/v1/mesocycle_workouts*', (route) =>
    route.fulfill({
      json: [{ id: 'done-day', day_number: 1, name: 'Push', mesocycle_week_id: 'week-1' }],
    }),
  )
  await page.route('**/rest/v1/mesocycle_workout_exercises*', (route) =>
    route.fulfill({ json: [{ exercise_id: 'ex-bench', mesocycle_workout_id: 'done-day' }] }),
  )
  await page.route('**/rest/v1/mesocycle_weeks*', (route) =>
    route.fulfill({ json: [{ id: 'week-1', week_number: 1 }] }),
  )
  const release = await holdApi(page)
  await page.goto('/mesocycles/rep-ranges?mesocycle=meso-manage')

  const skeleton = page.getByTestId('rep-ranges-skeleton')
  const day = await cornerOf(page, skeleton.locator('.card').first())
  const row = await cornerOf(page, skeleton.locator('.border-t').first())

  release()
  await expect(page.getByText('Bench Press')).toBeVisible()
  await expect(skeleton).toHaveCount(0)
  expect(await cornerOf(page, page.getByRole('region', { name: 'Push' }))).toEqual(day)
  expect(await cornerOf(page, page.locator('[data-exercise-row]').first())).toEqual(row)
})

for (const { name, url } of [
  { name: 'edit page', url: '/mesocycles/edit?mesocycle=meso-manage' },
  { name: 'builder', url: '/mesocycles/build' },
]) {
  test(`the ${name} shows the skeleton of the days, then the form`, async ({ page }) => {
    const release = await holdApi(page)
    await page.goto(url)

    const skeleton = page.getByTestId('plan-days-skeleton')
    await expect(skeleton).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add exercise' })).toHaveCount(0)

    release()
    await expect(page.getByRole('button', { name: 'Add exercise' })).toBeVisible()
    await expect(skeleton).toHaveCount(0)
  })
}
