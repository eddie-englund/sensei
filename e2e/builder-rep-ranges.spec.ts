import { test, expect, type Page, type Route } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'

type Rows = Record<string, unknown>[]

/** The rows of each POST request, by table. */
const posted: Record<string, Rows> = {}
/** The body and the URL of each PATCH request, by table. */
const patched: Record<string, { url: string; body: unknown }[]> = {}

function asRows(body: unknown): Rows {
  return (Array.isArray(body) ? body : [body]) as Rows
}

// `.single()` and `.maybeSingle()` ask for one object, not a list.
function wantsObject(route: Route) {
  return (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
}

/** Answers reads with `rows`. Records the writes and answers with the written rows. */
async function mockTable(page: Page, table: string, rows: Rows = []) {
  await page.route(`**/rest/v1/${table}*`, (route) => {
    const request = route.request()

    if (request.method() === 'POST') {
      const written = asRows(request.postDataJSON()).map((row, index) => ({
        id: `${table}-${index}`,
        ...row,
      }))
      posted[table] = written
      return route.fulfill({ status: 201, json: wantsObject(route) ? written[0] : written })
    }
    if (request.method() === 'PATCH') {
      ;(patched[table] ??= []).push({ url: request.url(), body: request.postDataJSON() })
      return route.fulfill({ json: [{ id: `${table}-0` }] })
    }
    return route.fulfill({ json: wantsObject(route) ? (rows[0] ?? null) : rows })
  })
}

const EXERCISES = [
  { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
  { id: 'e-row', name: 'Cable Row', muscle_group: 'back', equipment: 'Cable' },
]

test.beforeEach(async ({ page }) => {
  for (const key of Object.keys(posted)) delete posted[key]
  for (const key of Object.keys(patched)) delete patched[key]

  await mockAuthedSession(page)
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { is_admin: true } }))
  await mockTable(page, 'exercises', EXERCISES)
  await mockTable(page, 'user_settings')
})

async function pickExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function setRange(page: Page, min: string, max: string) {
  await page.getByRole('spinbutton', { name: 'Minimum' }).fill(min)
  await page.getByRole('spinbutton', { name: 'Maximum' }).fill(max)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
}

const repChips = (page: Page) => page.getByRole('button', { name: /^Rep range/ })

test('a rep range set in the mesocycle builder is saved with the mesocycle', async ({ page }) => {
  for (const table of [
    'mesocycles',
    'mesocycle_weeks',
    'mesocycle_workouts',
    'mesocycle_workout_exercises',
    'exercise_set_markers',
    'exercise_rep_guidelines',
  ]) {
    await mockTable(page, table)
  }

  await page.goto('/mesocycles/build')
  await page.getByLabel('Mesocycle name').fill('Rep block')

  // No exercise in the row: there is nothing to set a range for.
  await expect(repChips(page).nth(0)).toBeDisabled()
  await pickExercise(page, 'Bench Press')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await pickExercise(page, 'Cable Row')

  await expect(repChips(page).nth(0)).toHaveText('5–20 reps')
  await repChips(page).nth(0).click()
  await expect(page.getByText('Rep range · this mesocycle')).toBeVisible()
  await setRange(page, '8', '12')
  await expect(repChips(page).nth(0)).toHaveText('8–12 reps')
  await expect(repChips(page).nth(1)).toHaveText('5–20 reps')

  await page.getByRole('button', { name: 'Save mesocycle' }).click()
  await expect.poll(() => posted['exercise_rep_guidelines']).toBeDefined()

  expect(posted['exercise_rep_guidelines']).toMatchObject([
    { mesocycle_id: 'mesocycles-0', exercise_id: 'e-bench', min_reps: 8, max_reps: 12 },
  ])
})

test('a coach sets a rep range in the template builder', async ({ page }) => {
  for (const table of [
    'mesocycle_templates',
    'mesocycle_template_weeks',
    'mesocycle_template_workouts',
    'mesocycle_template_workout_exercises',
  ]) {
    await mockTable(page, table)
  }

  await page.goto('/mesocycles/templates/build')
  await page.getByLabel('Template name').fill('Coach block')
  await pickExercise(page, 'Bench Press')

  await expect(repChips(page)).toHaveText('Rep range')
  await repChips(page).click()
  await setRange(page, '6', '10')
  await expect(repChips(page)).toHaveText('6–10 reps')

  await page.getByRole('button', { name: 'Save template' }).click()
  await expect.poll(() => posted['mesocycle_template_workout_exercises']).toBeDefined()

  const rows = posted['mesocycle_template_workout_exercises']!
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(row).toMatchObject({ min_reps: 6, max_reps: 10 })
})

test('a user changes the rep ranges of a mesocycle from the plan page', async ({ page }) => {
  await mockTable(page, 'mesocycles', [
    { id: 'meso-1', name: 'Spring block', created_at: '2026-01-01T00:00:00Z' },
  ])
  await mockTable(page, 'mesocycle_templates')
  await mockTable(page, 'mesocycle_weeks', [{ id: 'week-1', week_number: 1 }])
  await mockTable(page, 'mesocycle_workouts', [
    { id: 'workout-1', mesocycle_week_id: 'week-1', day_number: 1, name: 'Upper' },
  ])
  await mockTable(page, 'mesocycle_workout_exercises', [
    { id: 'row-1', mesocycle_workout_id: 'workout-1', exercise_id: 'e-bench', order_index: 0 },
    { id: 'row-2', mesocycle_workout_id: 'workout-1', exercise_id: 'e-row', order_index: 1 },
  ])
  await mockTable(page, 'exercise_rep_guidelines', [
    { exercise_id: 'e-bench', min_reps: 6, max_reps: 10 },
  ])

  await page.goto('/mesocycles/plan')
  await page.getByRole('button', { name: 'Edit the rep ranges of Spring block' }).click()

  await expect(page.getByRole('heading', { name: 'Rep ranges' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Upper' })).toBeVisible()
  const bench = page.getByRole('button', { name: /^Rep range of Bench Press/ })
  const row = page.getByRole('button', { name: /^Rep range of Cable Row/ })
  await expect(bench).toHaveText('6–10 reps')
  await expect(row).toHaveText('5–20 reps')

  await row.click()
  await setRange(page, '10', '15')
  await expect(row).toHaveText('10–15 reps')
  expect(posted['exercise_rep_guidelines']).toMatchObject([
    { mesocycle_id: 'meso-1', exercise_id: 'e-row', min_reps: 10, max_reps: 15 },
  ])

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Plan mesocycle' })).toBeVisible()
})

test('a coach changes the rep range of an exercise in a template', async ({ page }) => {
  await mockTable(page, 'mesocycle_templates', [{ id: 'template-1', name: 'Coach block' }])
  await mockTable(page, 'mesocycle_template_weeks', [
    { id: 'week-1', week_number: 1 },
    { id: 'week-2', week_number: 2 },
  ])
  await mockTable(page, 'mesocycle_template_workouts', [
    { id: 'workout-1', mesocycle_template_week_id: 'week-1', day_number: 1, name: 'Upper' },
    { id: 'workout-2', mesocycle_template_week_id: 'week-2', day_number: 1, name: 'Upper' },
  ])
  await mockTable(page, 'mesocycle_template_workout_exercises', [
    {
      id: 'row-1',
      mesocycle_template_workout_id: 'workout-1',
      exercise_id: 'e-bench',
      order_index: 0,
      min_reps: null,
      max_reps: null,
    },
    {
      id: 'row-2',
      mesocycle_template_workout_id: 'workout-2',
      exercise_id: 'e-bench',
      order_index: 0,
      min_reps: null,
      max_reps: null,
    },
  ])

  await page.goto('/mesocycles/rep-ranges?template=template-1')

  const bench = page.getByRole('button', { name: /^Rep range of Bench Press/ })
  await expect(bench).toHaveText('Rep range')
  await bench.click()
  await setRange(page, '8', '12')
  await expect(bench).toHaveText('8–12 reps')

  const requests = patched['mesocycle_template_workout_exercises']!
  expect(requests).toHaveLength(1)
  expect(requests[0]!.body).toEqual({ min_reps: 8, max_reps: 12 })
  const url = new URL(requests[0]!.url)
  expect(url.searchParams.get('exercise_id')).toBe('eq.e-bench')
  expect(url.searchParams.get('mesocycle_template_workout_id')).toContain('workout-2')
})
