import { test, expect, type Page } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'
import { feedbackState, mockFeedbackApi, workoutId } from './support/mockFeedback'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await mockFeedbackApi(page)
})

function option(page: Page, label: string) {
  return page.getByRole('button', { name: new RegExp(`^${label}`) })
}

async function logOnlySet(page: Page, reps: string) {
  await page.getByPlaceholder('Reps').fill(reps)
  await page.getByRole('button', { name: 'Log set' }).click()
}

test('feedback with good recovery adds a set next week, with a reason the user can undo', async ({
  page,
}) => {
  await page.goto(`/workouts/${workoutId(3)}`)
  await expect(page.getByRole('heading', { name: 'Arms' })).toBeVisible()
  await expect(page.getByText('Target RIR 2')).toBeVisible()
  await expect(page.getByPlaceholder('Weight')).toHaveValue('20')

  await logOnlySet(page, '10')

  await expect(page.getByText('How did your biceps recover since the last session?')).toBeVisible()
  await option(page, 'Recovered early').click()
  await expect(page.getByText('Joint pain during Curl?')).toBeVisible()
  await option(page, 'None').click()
  await expect(page.getByText('How was the biceps pump?')).toBeVisible()
  await option(page, 'Moderate').click()
  await expect(page.getByText('How hard was the biceps workload?')).toBeVisible()
  await option(page, 'Too easy').click()

  await expect(page.getByText('Curl: 1 → 2 sets')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()

  expect(feedbackState.targetSets[`${workoutId(4)}-curl`]).toBe(2)
  expect(feedbackState.targetSets[`${workoutId(5)}-curl`]).toBe(1) // deload week unchanged
  expect(feedbackState.adjustments).toHaveLength(1)

  await page.goto(`/workouts/${workoutId(4)}`)
  await expect(page.getByText('Set 2')).toBeVisible()
  await page.getByRole('button', { name: 'Why +1 set' }).click()
  await expect(
    page.getByText('You recovered well and the workload was not too much.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Undo: back to 1 set' }).click()
  await expect(page.getByRole('button', { name: 'Why +1 set' })).toBeHidden()
  await expect(page.getByText('Set 2')).toBeHidden()
  expect(feedbackState.adjustments[0]!.status).toBe('rejected')
})

test('answering the same feedback again does not add a second set', async ({ page }) => {
  await page.goto(`/workouts/${workoutId(3)}`)
  await logOnlySet(page, '10')
  await option(page, 'Recovered early').click()
  await option(page, 'None').click()
  await option(page, 'Moderate').click()
  await option(page, 'Too easy').click()
  await page.getByRole('button', { name: 'Done' }).click()

  await page.getByRole('button', { name: 'Exercise options' }).click()
  await page.getByRole('button', { name: 'Feedback and joint pain' }).click()
  for (const label of ['Recovered early', 'None', 'Moderate', 'Too easy']) {
    await option(page, label).click()
  }
  await expect(page.getByText('Curl: 1 → 2 sets')).toBeVisible()

  expect(feedbackState.adjustments).toHaveLength(1)
  expect(feedbackState.targetSets[`${workoutId(4)}-curl`]).toBe(2)
})

test('an appropriate workload with good recovery adds a set, also when performance improves', async ({
  page,
}) => {
  await page.goto(`/workouts/${workoutId(3)}`)
  // 12 reps: more than the 10 reps of the weeks before.
  await logOnlySet(page, '12')
  await option(page, 'Never got sore').click()
  await option(page, 'None').click()
  await option(page, 'Low').click()
  await option(page, 'Appropriate').click()

  await expect(page.getByText('Curl: 1 → 2 sets')).toBeVisible()
  expect(feedbackState.targetSets[`${workoutId(4)}-curl`]).toBe(2)
  expect(feedbackState.targetSets[`${workoutId(5)}-curl`]).toBe(1) // deload week unchanged
})

test('a mesocycle in progress gets the new rules for the current week, one time', async ({
  page,
}) => {
  // Week 2 was finished with feedback that the old rules did not act on.
  feedbackState.muscleGroupFeedback.push({
    mesocycle_workout_id: workoutId(2),
    muscle_group: 'biceps',
    recovery: 'never_sore',
    pump: 'low',
    workload: 'appropriate',
  })
  feedbackState.exerciseFeedback.push({
    mesocycle_workout_exercise_id: `${workoutId(2)}-curl`,
    joint_pain: 'none',
  })

  await page.goto(`/workouts/${workoutId(3)}`)
  await expect(page.getByText('Set 2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Why +1 set' })).toBeVisible()
  expect(feedbackState.targetSets[`${workoutId(3)}-curl`]).toBe(2)
  expect(feedbackState.targetSets[`${workoutId(4)}-curl`]).toBe(2)
  expect(feedbackState.targetSets[`${workoutId(5)}-curl`]).toBe(1) // deload week unchanged
  expect(feedbackState.adjustments).toHaveLength(1)

  await page.reload()
  await expect(page.getByText('Set 2')).toBeVisible()
  expect(feedbackState.adjustments).toHaveLength(1)
})

test('the first session of a muscle group skips the recovery question and changes nothing', async ({
  page,
}) => {
  feedbackState.sets = [] // nothing logged before week 1
  await page.goto(`/workouts/${workoutId(1)}`)
  await page.getByPlaceholder('Weight').fill('20')
  await logOnlySet(page, '10')

  await expect(page.getByText('Joint pain during Curl?')).toBeVisible()
  await expect(page.getByText('recover since the last session')).toBeHidden()
  await option(page, 'None').click()
  await option(page, 'Low').click()
  await option(page, 'Too easy').click()

  await expect(page.getByText('Biceps: no change to volume')).toBeVisible()
  expect(feedbackState.adjustments).toHaveLength(0)
})

test('a set is logged at the target RIR, or at the RIR the user selects in the set sheet', async ({
  page,
}) => {
  await page.goto(`/workouts/${workoutId(3)}`)
  await expect(page.getByText('This set is logged as RIR 2.')).toBeVisible()
  await expect(page.getByLabel('Reps in reserve')).toBeHidden()

  await page.getByRole('button', { name: 'Change RIR' }).click()
  await page.getByRole('button', { name: 'RIR 4' }).click()
  await expect(page.getByText('This set is logged as RIR 4.')).toBeVisible()

  await logOnlySet(page, '10')
  await expect(page.getByText('How did your biceps recover since the last session?')).toBeVisible()
  const logged = feedbackState.sets.find(
    (set) => set.mesocycle_workout_exercise_id === `${workoutId(3)}-curl` && set.set_number === 1,
  )
  expect(logged?.rir).toBe(4)
})

test('the deload week sets the weight and reps from the week before and asks only recovery and joint pain', async ({
  page,
}) => {
  // The last training week: 22 x 10 at RIR 1.
  feedbackState.sets.push({
    mesocycle_workout_exercise_id: `${workoutId(4)}-curl`,
    set_number: 1,
    weight: 22,
    reps: 10,
    rir: 1,
    completed_at: '2026-01-04T00:00:00Z',
    skipped_at: null,
  })

  await page.goto(`/workouts/${workoutId(5)}`)
  await expect(page.getByText('Week 5 · Deload · Target RIR 8+')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Deload week' })).toBeVisible()
  // 70% of 22 is 15.4: rounded down to 15. The reps do not go above last week.
  await expect(page.getByPlaceholder('Weight')).toHaveValue('15')
  await expect(page.getByPlaceholder('10 reps')).toHaveValue('10')
  await expect(page.getByText('Stop with 8 or more reps in reserve.')).toBeVisible()

  await page.getByRole('button', { name: 'Log set' }).click()

  await expect(page.getByText('How did your biceps recover since the last session?')).toBeVisible()
  await option(page, 'Recovered early').click()
  await expect(page.getByText('Joint pain during Curl?')).toBeVisible()
  await option(page, 'None').click()

  await expect(page.getByText('How was the biceps pump?')).toBeHidden()
  await expect(page.getByText('Workout complete')).toBeVisible()
  expect(feedbackState.sets.at(-1)).toMatchObject({ weight: 15, reps: 10, rir: 8 })
  expect(feedbackState.adjustments).toHaveLength(0)
})
