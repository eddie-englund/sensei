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

test('a workout of a replaced mesocycle is read-only and leads to the current workout', async ({
  page,
}) => {
  await page.goto(`/workouts/${OLD_WORKOUT_ID}`)

  const notice = page.getByRole('region', { name: 'Inactive mesocycle' })
  await expect(notice).toContainText('Old Meso')
  await expect(page.getByText('100 × 5')).toBeVisible()
  await expect(page.getByText('Not logged')).toBeVisible()
  await expect(page.getByPlaceholder('Weight')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Log set' })).toHaveCount(0)

  await notice.getByRole('button', { name: 'Go to current workout' }).click()

  await expect(page).toHaveURL('/workouts/w2d2')
  await expect(page.getByPlaceholder('Weight')).toBeVisible()
})
