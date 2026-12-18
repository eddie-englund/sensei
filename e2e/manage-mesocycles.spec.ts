import { expect, test, type Page } from '@playwright/test'
import { manageState, mockAuthedSession, mockManageApi } from './support/mockManage'

async function addSquatInWorkout(page: Page) {
  await page.goto('/workouts/open-day')
  await page.getByRole('button', { name: '+ Add exercise' }).click()
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name: 'Squat', exact: true }).click()
  await page.getByRole('button', { name: 'Add to workout' }).click()
}

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
})

test('a user adds a forgotten exercise during the workout', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false })
  await addSquatInWorkout(page)

  await expect(page.getByText('Squat')).toBeVisible()
  expect(manageState.edits).toEqual([
    {
      p_mesocycle_id: 'meso-manage',
      p_edits: [{ op: 'add', day: 1, exercise_id: 'ex-squat', sets: 2, after: 'ex-bench' }],
      p_workout_id: 'open-day',
      p_scope: 'workout_and_later',
    },
  ])
  // Only the coach can send changes to others.
  await expect(page.getByText('Send to others?')).toBeHidden()
})

test('a coach sends an added exercise to one person and not to the template', async ({ page }) => {
  await mockManageApi(page, { isAdmin: true })
  await addSquatInWorkout(page)

  await expect(page.getByText('Send to others?')).toBeVisible()
  await expect(page.getByText('3 days change · 1 completed stays')).toHaveCount(2)
  await page.getByLabel('bo@example.com').uncheck()
  await page.getByLabel('Template: Coach block').uncheck()
  await page.getByRole('button', { name: 'Send to 1 person' }).click()

  await expect(page.getByText('Changes sent')).toBeVisible()
  const sent = manageState.pushes.filter((push) => push.p_preview === false)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({
    p_template_id: 'template-manage',
    p_include_template: false,
    p_mesocycle_ids: ['meso-anna'],
  })
})

test('a user edits a mesocycle outside of a workout', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false })
  await page.goto('/mesocycles/plan')
  await page.getByRole('button', { name: 'Add, swap, or remove exercises' }).click()

  await expect(page.getByText('1 of 2 days completed.')).toBeVisible()
  await page
    .getByRole('group', { name: 'Sets of Bench Press' })
    .getByRole('button', { name: 'One set more' })
    .click()
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name: 'Squat', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page).toHaveURL(/\/workouts\/list$/)
  expect(manageState.edits).toHaveLength(1)
  expect(manageState.edits[0]!.p_edits).toEqual([
    { op: 'sets', day: 1, exercise_id: 'ex-bench', delta: 1 },
    { op: 'add', day: 1, exercise_id: 'ex-squat', sets: 2, after: 'ex-bench' },
  ])
})

test('a user makes a superset in a mesocycle that is in use', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false })
  await page.goto('/mesocycles/edit?mesocycle=meso-manage')

  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name: 'Squat', exact: true }).click()
  const superset = page.getByRole('button', { name: 'Superset with the next exercise' })
  await superset.click()
  await expect(superset).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page).toHaveURL(/\/workouts\/list$/)
  expect(manageState.edits[0]!.p_edits).toEqual([
    { op: 'add', day: 1, exercise_id: 'ex-squat', sets: 2, after: 'ex-bench' },
    { op: 'supersets', day: 1, groups: [['ex-bench', 'ex-squat']] },
  ])
})

test('unsaved changes are not lost without a question', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false })
  await page.goto('/mesocycles/edit?mesocycle=meso-manage')
  await page.getByRole('button', { name: 'One set more' }).click()

  await page.getByRole('button', { name: 'Insights' }).first().click()
  await expect(page.getByText('Discard your changes?')).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible()
})

test('a person sees the changes of the coach one time', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false, coachNote: true })
  await page.goto('/workouts/list')

  await expect(page.getByText('Your plan changed')).toBeVisible()
  await expect(page.getByText('Added, 2 sets · Push')).toBeVisible()
  await page.getByRole('button', { name: 'Got it' }).click()
  await expect(page.getByText('Your plan changed')).toBeHidden()
  await expect.poll(() => manageState.seenNotes).toBe(1)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Week 1' })).toBeVisible()
  await expect(page.getByText('Your plan changed')).toBeHidden()
})

test('a user who is not a coach cannot open the template editor', async ({ page }) => {
  await mockManageApi(page, { isAdmin: false })
  await page.goto('/mesocycles/edit?template=template-manage')
  await expect(page).toHaveURL(/\/mesocycles\/plan$/)
})
