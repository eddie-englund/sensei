import { test, expect, type Page } from '@playwright/test'
import { mockAuthedSession } from './support/mockSupabase'

type Rows = Record<string, unknown>[]

const inserted: Record<string, Rows> = {}

function asRows(body: unknown): Rows {
  return (Array.isArray(body) ? body : [body]) as Rows
}

/** Answers reads with an empty list. Records inserts and gives each row an id. */
async function mockTable(page: Page, table: string) {
  await page.route(`**/rest/v1/${table}*`, (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fulfill({ json: [] })

    const rows = asRows(request.postDataJSON()).map((row, index) => ({
      id: `${table}-${index}`,
      ...row,
    }))
    inserted[table] = rows
    // `.single()` asks for one object, not a list.
    const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return route.fulfill({ status: 201, json: wantsObject ? rows[0] : rows })
  })
}

test.beforeEach(async ({ page }) => {
  for (const key of Object.keys(inserted)) delete inserted[key]

  await mockAuthedSession(page)
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { is_admin: false } }))
  await page.route('**/rest/v1/exercises*', (route) =>
    route.fulfill({
      json: [
        { id: 'e-bench', name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
        { id: 'e-row', name: 'Cable Row', muscle_group: 'back', equipment: 'Cable' },
        { id: 'e-squat', name: 'Belt Squat', muscle_group: 'quads', equipment: 'Machine' },
      ],
    }),
  )
  for (const table of [
    'mesocycles',
    'mesocycle_weeks',
    'mesocycle_workouts',
    'mesocycle_workout_exercises',
    'exercise_set_markers',
  ]) {
    await mockTable(page, table)
  }
})

const rows = (page: Page) => page.locator('[data-reorder-key]')
const handles = (page: Page) => page.getByRole('button', { name: /^Reorder exercise/ })
const supersetToggles = (page: Page) =>
  page.getByRole('button', { name: 'Superset with the next exercise' })

async function pickExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Select exercise' }).click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function buildThreeExercises(page: Page) {
  await page.goto('/mesocycles/build')
  await page.getByLabel('Mesocycle name').fill('Superset block')
  await pickExercise(page, 'Bench Press')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await pickExercise(page, 'Cable Row')
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await pickExercise(page, 'Belt Squat')
}

test('a superset and the set types are saved with the mesocycle', async ({ page }) => {
  await buildThreeExercises(page)

  await supersetToggles(page).nth(0).click()
  await expect(supersetToggles(page).nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-superset]')).toHaveCount(2)

  // Bench press, set 2: one press makes it a myo-rep set.
  const benchSetTwo = rows(page)
    .nth(0)
    .getByRole('button', { name: /^Set 2 type/ })
  await benchSetTwo.click()
  await expect(benchSetTwo).toHaveAccessibleName(/Myo-rep\./)
  await expect(benchSetTwo).toHaveText(/2\s*Myo/i)

  await page.getByRole('button', { name: 'Save mesocycle' }).click()
  await expect.poll(() => inserted['exercise_set_markers']).toBeDefined()

  const weekCount = inserted['mesocycle_weeks']!.length
  const exerciseRows = inserted['mesocycle_workout_exercises']!
  expect(exerciseRows).toHaveLength(weekCount * 3)
  // Each week has the same pair.
  expect(exerciseRows.slice(0, 3)).toMatchObject([
    { exercise_id: 'e-bench', order_index: 0, superset_group: 1 },
    { exercise_id: 'e-row', order_index: 1, superset_group: 1 },
    { exercise_id: 'e-squat', order_index: 2, superset_group: null },
  ])
  expect(exerciseRows.filter((row) => row.superset_group === 1)).toHaveLength(weekCount * 2)

  expect(inserted['exercise_set_markers']).toMatchObject([
    { exercise_id: 'e-bench', set_number: 2, marker_type: 'myo_rep' },
  ])
})

test('an exercise that is moved out of a superset leaves it', async ({ page }) => {
  await buildThreeExercises(page)
  await supersetToggles(page).nth(0).click()
  await expect(page.locator('[data-superset]')).toHaveCount(2)

  // Cable row goes below belt squat: bench press has no partner left.
  await handles(page).nth(1).focus()
  await page.keyboard.press('ArrowDown')
  await expect(rows(page)).toHaveText([/Bench Press/, /Belt Squat/, /Cable Row/])
  await expect(page.locator('[data-superset]')).toHaveCount(0)
})

test('an exercise that is moved into a superset joins it', async ({ page }) => {
  await buildThreeExercises(page)
  await supersetToggles(page).nth(0).click()

  // Belt squat goes between bench press and cable row.
  await handles(page).nth(2).focus()
  await page.keyboard.press('ArrowUp')
  await expect(rows(page)).toHaveText([/Bench Press/, /Belt Squat/, /Cable Row/])
  await expect(page.locator('[data-superset]')).toHaveCount(3)
})
