import { test, expect } from '@playwright/test'
import {
  MESOCYCLE_ID,
  insightRequests,
  mockAuthedSession,
  mockInsightsApi,
  mockWorkoutsApi,
} from './support/mockSupabase'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await mockWorkoutsApi(page)
})

test('all-time insights show totals and charts for every mesocycle', async ({ page }) => {
  await mockInsightsApi(page)
  await page.goto('/insights')

  await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible()
  await expect(page.getByText('All mesocycles')).toBeVisible()
  await expect(page.getByRole('button', { name: 'All time' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // 5 + 3 + 4 sets.
  await expect(page.getByTestId('tile-sets')).toContainText('12')
  await expect(page.getByTestId('tile-reps')).toContainText('79')
  await expect(page.getByTestId('tile-strength')).toContainText('+10%')

  // One bar for each calendar week: 22 Dec, 29 Dec (no training), 5 Jan, 12 Jan.
  const weeklyChart = page.getByRole('img', { name: 'Sets for each week' })
  await expect(weeklyChart).toBeVisible()
  await expect(weeklyChart.locator('.ts-chart__bar path')).toHaveCount(4)
  await expect(page.getByRole('img', { name: 'Estimated strength change' })).toBeVisible()

  await expect(page.getByText('Back Squat')).toBeVisible()
  await expect(page.getByText('Bench Press')).toBeVisible()
  expect(insightRequests).toEqual([null])
})

test('the weekly chart changes to reps and the table shows the numbers', async ({ page }) => {
  await mockInsightsApi(page)
  await page.goto('/insights/mesocycle')

  await page.getByRole('button', { name: 'Reps', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Reps for each week' })).toBeVisible()

  await page.getByText('Show the numbers').click()
  const weekTwo = page.getByRole('row', { name: /Week 2/ })
  await expect(weekTwo).toContainText('30')
  await expect(weekTwo).toContainText('+10%')
})

test('the period control moves between the mesocycle page and the all-time page', async ({
  page,
}) => {
  await mockInsightsApi(page)
  await page.goto('/insights')
  await expect(page.getByTestId('tile-sets')).toContainText('12')

  await page.getByRole('button', { name: 'This mesocycle' }).click()

  await expect(page).toHaveURL(/\/insights\/mesocycle$/)
  await expect(page.getByText('Test Meso')).toBeVisible()
  await expect(page.getByTestId('tile-sets')).toContainText('7')
  await expect(page.getByRole('group', { name: 'Time range' })).toHaveCount(0)
  // The page shows the rows it has, then asks for new rows in the background.
  await expect.poll(() => insightRequests).toEqual([null, MESOCYCLE_ID])
})

test('a skeleton holds the layout while the numbers load', async ({ page }) => {
  const release = await mockInsightsApi(page, { hold: true })
  await page.goto('/insights')

  const skeleton = page.getByTestId('insights-skeleton')
  await expect(skeleton).toBeVisible()
  await expect(skeleton).toContainText('Loading your insights')
  await expect(page.getByTestId('tile-sets')).toHaveCount(0)

  // The loaded page must not move: the first card of the skeleton and of the
  // loaded page are in the same position. A font that loads late changes the
  // line breaks, so the fonts must be ready before each measurement.
  await page.evaluate(() => document.fonts.ready)
  const placeholder = await skeleton.getByText('Week to week').boundingBox()

  release()
  await expect(page.getByTestId('tile-sets')).toContainText('12')
  await expect(skeleton).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  const heading = await page.getByRole('heading', { name: 'Week to week' }).boundingBox()
  expect(heading).toEqual(placeholder)
})

test('the mesocycle page shows no skeleton after the all-time page', async ({ page }) => {
  const release = await mockInsightsApi(page, { hold: true })
  await page.goto('/insights')
  release()
  await expect(page.getByTestId('tile-sets')).toContainText('12')

  // The second request stays open. The numbers come from the all-time rows.
  const releaseSecond = await mockInsightsApi(page, { hold: true })
  await page.getByRole('button', { name: 'This mesocycle' }).click()

  await expect(page.getByTestId('tile-sets')).toContainText('7')
  await expect(page.getByTestId('insights-skeleton')).toHaveCount(0)
  releaseSecond()
})

test('the workout list opens the insights of the mesocycle', async ({ page }) => {
  await mockInsightsApi(page)
  await page.goto('/workouts/list')

  await page.getByRole('button', { name: 'Mesocycle insights' }).click()

  await expect(page).toHaveURL(/\/insights\/mesocycle$/)
  await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible()
})

test('the main navigation opens the insights page', async ({ page }) => {
  await mockInsightsApi(page)
  await page.goto('/workouts/list')

  await page.getByRole('button', { name: 'Insights', exact: true }).click()

  await expect(page).toHaveURL(/\/insights$/)
  await expect(page.getByTestId('tile-sets')).toBeVisible()
})

test('an account with no logged sets sees an empty state', async ({ page }) => {
  await mockInsightsApi(page, { empty: true })
  await page.goto('/insights')

  await expect(page.getByText('No sets logged yet')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Sets for each week' })).toHaveCount(0)
})
