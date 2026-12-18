import { test, expect } from '@playwright/test'
import { mockAuthedSession, mockWorkoutsApi } from './support/mockSupabase'

const OLD_WORKOUT_ID = 'old-w1d1'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await mockWorkoutsApi(page)

  // A workout of the mesocycle that the active one replaced.
  await page.route(`**/rest/v1/mesocycle_workouts*id=eq.${OLD_WORKOUT_ID}*`, (route) =>
    route.fulfill({
      json: {
        id: OLD_WORKOUT_ID,
        day_number: 1,
        name: 'Old push',
        mesocycle_weeks: {
          id: 'old-week-1',
          week_number: 1,
          is_deload: false,
          mesocycle_id: 'meso-old',
          mesocycles: {
            id: 'meso-old',
            name: 'Old Meso',
            cloned_from_id: null,
            template_id: null,
            is_active: false,
          },
        },
      },
    }),
  )
  await page.route(
    `**/rest/v1/mesocycle_workout_exercises*mesocycle_workout_id=eq.${OLD_WORKOUT_ID}*`,
    (route) =>
      route.fulfill({
        json: [
          {
            id: 'old-ex1',
            exercise_id: 'exercise-bench',
            order_index: 0,
            target_sets: 2,
            exercises: { name: 'Bench Press' },
            workout_sets: [
              {
                set_number: 1,
                weight: 100,
                reps: 5,
                completed_at: '2026-01-01T00:00:00Z',
                skipped_at: null,
              },
            ],
            exercise_week_notes: null,
          },
        ],
      }),
  )
})

test('the URL of a workout in a replaced mesocycle opens the current workout', async ({ page }) => {
  await page.goto(`/workouts/${OLD_WORKOUT_ID}`)

  await expect(page).toHaveURL('/workouts/w2d2')
  await expect(page.getByRole('region', { name: 'Inactive mesocycle' })).toHaveCount(0)
  await expect(page.getByPlaceholder('Weight').first()).toBeVisible()
})

test('an open workout becomes read-only when its mesocycle is replaced', async ({ page }) => {
  await page.goto('/workouts/w2d2')
  await expect(page.getByPlaceholder('Weight').first()).toBeVisible()

  // The user replaces the mesocycle on a different device, then comes back to the app.
  await page.route('**/rest/v1/mesocycles*select=is_active*', (route) =>
    route.fulfill({ json: { is_active: false } }),
  )
  await page.evaluate(() => {
    let state = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    document.dispatchEvent(new Event('visibilitychange'))
    state = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
  })

  const notice = page.getByRole('region', { name: 'Inactive mesocycle' })
  await expect(notice).toContainText('Test Meso')
  await expect(page.getByPlaceholder('Weight')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Log set' })).toHaveCount(0)

  await notice.getByRole('button', { name: 'Go to current workout' }).click()

  await expect(page).toHaveURL('/workouts/w2d2')
  await expect(page.getByPlaceholder('Weight').first()).toBeVisible()
})
