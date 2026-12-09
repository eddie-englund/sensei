import { test, expect } from '@playwright/test'
import { mockAuthedSession, mockWorkoutsApi, repGuidelineState } from './support/mockSupabase'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await mockWorkoutsApi(page)
  await page.route('**/rest/v1/workout_sets*', (route) => {
    const method = route.request().method()
    route.fulfill({ status: method === 'DELETE' ? 204 : 200, json: [] })
  })
})

test('a logged set below the global range tells the user to decrease the weight', async ({
  page,
}) => {
  await page.goto('/workouts/w2d2')
  await expect(page.getByRole('heading', { name: 'Pull' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rep range 5–20' })).toHaveText('5–20 reps')
  await expect(page.getByRole('status')).toBeHidden()

  await page.getByPlaceholder('Weight').fill('100')
  await page.getByPlaceholder('Reps').fill('3')
  await page.getByRole('button', { name: 'Log set' }).click()

  await expect(page.getByRole('status')).toContainText('Below 5–20 reps. Decrease the weight.')
})

test('reps above the global range tell the user to increase the weight', async ({ page }) => {
  await page.goto('/workouts/w2d2')
  await expect(page.getByRole('heading', { name: 'Pull' })).toBeVisible()

  await page.getByPlaceholder('Reps').fill('21')
  // The alert waits until the user leaves the reps field.
  await expect(page.getByRole('status')).toBeHidden()
  await page.getByPlaceholder('Weight').click()

  await expect(page.getByRole('status')).toContainText('Above 5–20 reps. Increase the weight.')

  await page.getByPlaceholder('Reps').fill('20')
  await page.getByPlaceholder('Weight').click()
  await expect(page.getByRole('status')).toBeHidden()
})

test('a range for one exercise has priority and stays through the mesocycle', async ({ page }) => {
  await page.goto('/workouts/w2d2')
  await expect(page.getByRole('heading', { name: 'Pull' })).toBeVisible()

  await page.getByRole('button', { name: 'Exercise options' }).click()
  await page.getByRole('button', { name: 'Rep range 5–20' }).last().click()

  await page.getByLabel('Minimum', { exact: true }).fill('8')
  await page.getByLabel('Maximum', { exact: true }).fill('12')
  await page.getByRole('button', { name: 'Save' }).click()

  const exerciseRange = page.getByRole('button', {
    name: 'Rep range 8–12, set for this exercise',
  })
  await expect(exerciseRange).toHaveText('8–12 reps')
  expect(repGuidelineState.exercises['exercise-bench']).toEqual({ min_reps: 8, max_reps: 12 })

  // 6 reps agree with the global range, but not with the range of the exercise.
  await page.getByPlaceholder('Reps').fill('6')
  await page.getByPlaceholder('Weight').click()
  await expect(page.getByRole('status')).toContainText('Below 8–12 reps. Decrease the weight.')

  // The same exercise in a different week: the range follows it.
  await page.goto('/workouts/w1d1')
  await expect(page.getByRole('heading', { name: 'Push' })).toBeVisible()
  await expect(exerciseRange).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Below 8–12 reps.')

  await exerciseRange.click()
  await page.getByRole('button', { name: 'Use the global range (5–20)' }).click()

  await expect(page.getByRole('button', { name: 'Rep range 5–20' })).toBeVisible()
  await expect(page.getByRole('status')).toBeHidden()
  expect(repGuidelineState.exercises['exercise-bench']).toBeUndefined()
})

test('the global range is changed from the account sheet', async ({ page }) => {
  await page.goto('/workouts/w2d2')
  await expect(page.getByRole('heading', { name: 'Pull' })).toBeVisible()

  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('button', { name: 'Rep guidelines' }).click()

  await page.getByRole('button', { name: 'Increase minimum' }).click()
  await page.getByLabel('Maximum', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('button', { name: 'Rep range 6–10' })).toHaveText('6–10 reps')
  expect(repGuidelineState.global).toEqual({ min_reps: 6, max_reps: 10 })

  await page.getByPlaceholder('Reps').fill('11')
  await page.getByPlaceholder('Weight').click()
  await expect(page.getByRole('status')).toContainText('Above 6–10 reps. Increase the weight.')
})
