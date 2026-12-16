import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'

function readSupabaseUrl(): string {
  const contents = readFileSync('.env.local', 'utf-8')
  const match = contents.match(/^VITE_SUPABASE_URL=(.+)$/m)
  if (!match) throw new Error('VITE_SUPABASE_URL not found in .env.local')
  return match[1].trim()
}

const FAKE_USER_ID = '00000000-0000-0000-0000-000000000001'
export const MESOCYCLE_ID = 'meso-1'
export const EXERCISE_ID = 'exercise-bench'

interface FixtureWorkout {
  id: string
  dayNumber: number
  name: string
  weekId: string
  complete: boolean
}

interface FixtureWeek {
  id: string
  weekNumber: number
  isDeload: boolean
  workoutIds: string[]
}

export const WORKOUTS: Record<string, FixtureWorkout> = {
  w1d1: { id: 'w1d1', dayNumber: 1, name: 'Push', weekId: 'week-1', complete: true },
  w1d2: { id: 'w1d2', dayNumber: 2, name: 'Pull', weekId: 'week-1', complete: true },
  w2d1: { id: 'w2d1', dayNumber: 1, name: 'Push', weekId: 'week-2', complete: true },
  w2d2: { id: 'w2d2', dayNumber: 2, name: 'Pull', weekId: 'week-2', complete: false },
}

export const WEEKS: Record<string, FixtureWeek> = {
  'week-1': { id: 'week-1', weekNumber: 1, isDeload: false, workoutIds: ['w1d1', 'w1d2'] },
  'week-2': { id: 'week-2', weekNumber: 2, isDeload: false, workoutIds: ['w2d1', 'w2d2'] },
}

function stripFilterPrefix(value: string | null): string | null {
  return value?.replace(/^eq\./, '') ?? null
}

function stripComparatorPrefix(value: string | null): string | null {
  return value?.replace(/^(eq|gte|lte|gt|lt)\./, '') ?? null
}

function loggedSet() {
  return {
    set_number: 1,
    weight: 100,
    reps: 5,
    completed_at: '2026-01-01T00:00:00Z',
    skipped_at: null,
  }
}

function structureWorkoutRow(workout: FixtureWorkout) {
  return {
    id: workout.id,
    day_number: workout.dayNumber,
    name: workout.name,
    mesocycle_workout_exercises: [
      {
        id: `${workout.id}-ex1`,
        order_index: 0,
        target_sets: 1,
        workout_sets: workout.complete ? [loggedSet()] : [],
      },
    ],
  }
}

export async function mockAuthedSession(page: Page) {
  const supabaseUrl = readSupabaseUrl()
  const projectRef = new URL(supabaseUrl).hostname.split('.')[0]
  const key = `sb-${projectRef}-auth-token`

  const session = {
    access_token: 'fake-access-token',
    token_type: 'bearer',
    expires_in: 31536000,
    expires_at: Math.floor(Date.now() / 1000) + 31536000,
    refresh_token: 'fake-refresh-token',
    user: {
      id: FAKE_USER_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'test@example.com',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  }

  await page.addInitScript(
    ({ key, session }) => {
      window.localStorage.setItem(key, JSON.stringify(session))
    },
    { key, session },
  )
}

export const mesocyclePatches: Record<string, unknown>[] = []
export const weekNotes: Record<string, string> = {}
export const pinnedNotes: Record<string, string> = {}
export const setMarkers: Record<string, string> = {}

interface RepRangeRow {
  min_reps: number
  max_reps: number
}

/** The saved global rep range. Null: the user has no settings row. */
export const repGuidelineState: {
  global: RepRangeRow | null
  exercises: Record<string, RepRangeRow>
} = { global: null, exercises: {} }

/** The rep guideline tables, with no saved ranges at the start. */
export async function mockRepGuidelinesApi(page: Page) {
  repGuidelineState.global = null
  repGuidelineState.exercises = {}

  await page.route('**/rest/v1/user_settings*', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      const body = req.postDataJSON() as RepRangeRow
      repGuidelineState.global = { min_reps: body.min_reps, max_reps: body.max_reps }
      route.fulfill({ status: 201, json: [body] })
      return
    }

    // supabase-js asks for one object with this header (.single / .maybeSingle).
    const wantsObject = (req.headers()['accept'] ?? '').includes('pgrst.object')
    const row = repGuidelineState.global
    if (!wantsObject) {
      route.fulfill({ json: row ? [row] : [] })
    } else if (row) {
      route.fulfill({ json: row })
    } else {
      // Like PostgREST: no row for a request that wants one object.
      route.fulfill({
        status: 406,
        json: { code: 'PGRST116', message: 'no rows', details: '0 rows', hint: null },
      })
    }
  })

  await page.route('**/rest/v1/exercise_rep_guidelines*', (route) => {
    const req = route.request()
    const url = new URL(req.url())

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as RepRangeRow & { exercise_id: string }
      repGuidelineState.exercises[body.exercise_id] = {
        min_reps: body.min_reps,
        max_reps: body.max_reps,
      }
      route.fulfill({ status: 201, json: [body] })
      return
    }

    if (req.method() === 'DELETE') {
      const exerciseId = stripFilterPrefix(url.searchParams.get('exercise_id'))
      if (exerciseId) delete repGuidelineState.exercises[exerciseId]
      route.fulfill({ status: 204 })
      return
    }

    const rows = parseInFilter(url.searchParams.get('exercise_id'))
      .filter((id) => repGuidelineState.exercises[id] !== undefined)
      .map((id) => ({ exercise_id: id, ...repGuidelineState.exercises[id] }))
    route.fulfill({ json: rows })
  })
}

function parseInFilter(value: string | null): string[] {
  if (!value?.startsWith('in.(')) return []
  return value.slice(4, -1).split(',').filter(Boolean)
}

/**
 * The feedback tables, with no rows. Without a mock, the workout page waits
 * for requests that fail when the local Supabase stack does not run.
 */
async function mockEmptyFeedbackApi(page: Page) {
  for (const table of [
    'muscle_group_feedback',
    'exercise_feedback',
    'volume_adjustments',
    'mesocycle_updates',
  ]) {
    await page.route(`**/rest/v1/${table}*`, (route) => {
      if (route.request().method() === 'GET') route.fulfill({ json: [] })
      else route.fulfill({ status: 204 })
    })
  }
}

export async function mockWorkoutsApi(page: Page) {
  await mockEmptyFeedbackApi(page)
  mesocyclePatches.length = 0
  for (const key of Object.keys(weekNotes)) delete weekNotes[key]
  for (const key of Object.keys(pinnedNotes)) delete pinnedNotes[key]
  for (const key of Object.keys(setMarkers)) delete setMarkers[key]

  await mockRepGuidelinesApi(page)

  await page.route('**/rest/v1/profiles*', (route) => {
    route.fulfill({ json: { is_admin: false } })
  })

  // Like the real backend: after the mesocycle is ended, no active mesocycle is found.
  let mesocycleEnded = false

  await page.route('**/rest/v1/mesocycles*', (route) => {
    if (route.request().method() === 'PATCH') {
      const patch = route.request().postDataJSON()
      mesocyclePatches.push(patch)
      if (patch.is_active === false) mesocycleEnded = true
      route.fulfill({ status: 204 })
      return
    }
    if (mesocycleEnded) {
      route.fulfill({ json: [] })
      return
    }
    route.fulfill({ json: { id: MESOCYCLE_ID, name: 'Test Meso', cloned_from_id: null } })
  })

  await page.route('**/rest/v1/mesocycle_weeks*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''

    if (select.includes('mesocycle_workouts')) {
      const weeks = Object.values(WEEKS).map((week) => ({
        id: week.id,
        week_number: week.weekNumber,
        is_deload: week.isDeload,
        mesocycle_workouts: week.workoutIds.map((id) => structureWorkoutRow(WORKOUTS[id]!)),
      }))
      route.fulfill({ json: weeks })
      return
    }

    // resolveReferenceWeekId: select=id, filtered by week_number
    const weekNumber = Number(stripFilterPrefix(url.searchParams.get('week_number')))
    const match = Object.values(WEEKS).find((week) => week.weekNumber === weekNumber)
    route.fulfill({ json: match ? { id: match.id } : null })
  })

  await page.route('**/rest/v1/mesocycle_workouts*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''

    if (select.includes('mesocycle_weeks')) {
      const id = stripFilterPrefix(url.searchParams.get('id'))
      const workout = id ? WORKOUTS[id] : undefined
      if (!workout) {
        route.fulfill({ status: 404, json: null })
        return
      }
      const week = WEEKS[workout.weekId]!
      route.fulfill({
        json: {
          id: workout.id,
          day_number: workout.dayNumber,
          name: workout.name,
          mesocycle_weeks: {
            id: week.id,
            week_number: week.weekNumber,
            is_deload: week.isDeload,
            mesocycle_id: MESOCYCLE_ID,
            mesocycles: { id: MESOCYCLE_ID, name: 'Test Meso', cloned_from_id: null },
          },
        },
      })
      return
    }

    // refWorkout lookup: filtered by mesocycle_week_id + day_number
    const weekId = stripFilterPrefix(url.searchParams.get('mesocycle_week_id'))
    const dayNumber = Number(stripFilterPrefix(url.searchParams.get('day_number')))
    const week = weekId ? WEEKS[weekId] : undefined
    const match = week?.workoutIds.map((id) => WORKOUTS[id]!).find((w) => w.dayNumber === dayNumber)
    route.fulfill({ json: match ? { id: match.id } : null })
  })

  await page.route('**/rest/v1/mesocycle_workout_exercises*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''

    if (select.includes('mesocycle_workouts')) {
      // addSet/removeSet's own lookups: the single current-row fetch (filtered
      // by id) vs. the bulk later-weeks fetch (filtered by position).
      const rowId = stripFilterPrefix(url.searchParams.get('id'))
      if (rowId) {
        const workoutId = rowId.replace(/-ex1$/, '')
        const workout = WORKOUTS[workoutId]
        if (!workout) {
          route.fulfill({ json: null })
          return
        }
        const week = WEEKS[workout.weekId]!
        route.fulfill({
          json: {
            id: rowId,
            exercise_id: EXERCISE_ID,
            order_index: 0,
            mesocycle_workouts: {
              day_number: workout.dayNumber,
              mesocycle_weeks: { week_number: week.weekNumber, mesocycle_id: MESOCYCLE_ID },
            },
          },
        })
        return
      }

      const dayNumber = Number(
        stripComparatorPrefix(url.searchParams.get('mesocycle_workouts.day_number')),
      )
      const minWeekNumber = Number(
        stripComparatorPrefix(
          url.searchParams.get('mesocycle_workouts.mesocycle_weeks.week_number'),
        ),
      )
      const matches = Object.values(WORKOUTS)
        .filter((workout) => workout.dayNumber === dayNumber)
        .filter((workout) => WEEKS[workout.weekId]!.weekNumber >= minWeekNumber)
        .map((workout) => ({
          id: `${workout.id}-ex1`,
          exercise_id: EXERCISE_ID,
          order_index: 0,
          target_sets: 1,
          mesocycle_workouts: {
            mesocycle_weeks: { week_number: WEEKS[workout.weekId]!.weekNumber },
          },
        }))
      route.fulfill({ json: matches })
      return
    }

    const workoutId = stripFilterPrefix(url.searchParams.get('mesocycle_workout_id'))
    const workout = workoutId ? WORKOUTS[workoutId] : undefined

    if (select.includes('exercises')) {
      const rowId = workout ? `${workout.id}-ex1` : null
      route.fulfill({
        json: workout
          ? [
              {
                id: rowId,
                exercise_id: EXERCISE_ID,
                order_index: 0,
                target_sets: 1,
                exercises: { name: 'Bench Press' },
                workout_sets: workout.complete ? [loggedSet()] : [],
                exercise_week_notes:
                  rowId && weekNotes[rowId] !== undefined ? { content: weekNotes[rowId] } : null,
              },
            ]
          : [],
      })
      return
    }

    route.fulfill({
      json: workout
        ? [
            {
              order_index: 0,
              exercise_id: EXERCISE_ID,
              workout_sets: workout.complete ? [loggedSet()] : [],
            },
          ]
        : [],
    })
  })

  await page.route('**/rest/v1/exercise_week_notes*', (route) => {
    const req = route.request()
    const url = new URL(req.url())

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as { mesocycle_workout_exercise_id: string; content: string }
      weekNotes[body.mesocycle_workout_exercise_id] = body.content
      route.fulfill({ status: 201, json: [body] })
      return
    }

    if (req.method() === 'DELETE') {
      const rowId = stripFilterPrefix(url.searchParams.get('mesocycle_workout_exercise_id'))
      if (rowId) delete weekNotes[rowId]
      route.fulfill({ status: 204 })
      return
    }

    route.fulfill({ json: [] })
  })

  await page.route('**/rest/v1/exercise_pinned_notes*', (route) => {
    const req = route.request()
    const url = new URL(req.url())

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as { exercise_id: string; content: string }
      pinnedNotes[body.exercise_id] = body.content
      route.fulfill({ status: 201, json: [body] })
      return
    }

    if (req.method() === 'DELETE') {
      const exerciseId = stripFilterPrefix(url.searchParams.get('exercise_id'))
      if (exerciseId) delete pinnedNotes[exerciseId]
      route.fulfill({ status: 204 })
      return
    }

    const ids = parseInFilter(url.searchParams.get('exercise_id'))
    const rows = ids
      .filter((id) => pinnedNotes[id] !== undefined)
      .map((id) => ({ exercise_id: id, content: pinnedNotes[id] }))
    route.fulfill({ json: rows })
  })

  await page.route('**/rest/v1/exercise_set_markers*', (route) => {
    const req = route.request()
    const url = new URL(req.url())

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as {
        exercise_id: string
        set_number: number
        marker_type: string
      }
      setMarkers[`${body.exercise_id}:${body.set_number}`] = body.marker_type
      route.fulfill({ status: 201, json: [body] })
      return
    }

    if (req.method() === 'DELETE') {
      const exerciseId = stripFilterPrefix(url.searchParams.get('exercise_id'))
      const setNumber = stripFilterPrefix(url.searchParams.get('set_number'))
      if (exerciseId && setNumber) delete setMarkers[`${exerciseId}:${setNumber}`]
      route.fulfill({ status: 204 })
      return
    }

    const ids = parseInFilter(url.searchParams.get('exercise_id'))
    const rows = ids.flatMap((id) =>
      Object.entries(setMarkers)
        .filter(([key]) => key.startsWith(`${id}:`))
        .map(([key, markerType]) => ({
          exercise_id: id,
          set_number: Number(key.split(':')[1]),
          marker_type: markerType,
        })),
    )
    route.fulfill({ json: rows })
  })
}

// Dedicated fixture for the exercise-swap e2e spec: one exercise slot (day 1)
// repeated across three weeks, so scope ('week' vs 'mesocycle') has a past
// week and a future week to assert against. Kept separate from
// WORKOUTS/WEEKS above so it can't affect other specs that assert on the
// exact shape of that shared fixture (e.g. workout-switcher.spec.ts).
export const SWAP_MESOCYCLE_ID = 'meso-swap'
export const BENCH_EXERCISE_ID = 'exercise-bench-swap'
export const SQUAT_EXERCISE_ID = 'exercise-squat-swap'

interface SwapWorkout {
  id: string
  dayNumber: number
  name: string
  weekId: string
}

interface SwapWeek {
  id: string
  weekNumber: number
  workoutIds: string[]
}

const SWAP_WORKOUTS: Record<string, SwapWorkout> = {
  sw1d1: { id: 'sw1d1', dayNumber: 1, name: 'Push', weekId: 'sweek-1' },
  sw2d1: { id: 'sw2d1', dayNumber: 1, name: 'Push', weekId: 'sweek-2' },
  sw3d1: { id: 'sw3d1', dayNumber: 1, name: 'Push', weekId: 'sweek-3' },
}

const SWAP_WEEKS: Record<string, SwapWeek> = {
  'sweek-1': { id: 'sweek-1', weekNumber: 1, workoutIds: ['sw1d1'] },
  'sweek-2': { id: 'sweek-2', weekNumber: 2, workoutIds: ['sw2d1'] },
  'sweek-3': { id: 'sweek-3', weekNumber: 3, workoutIds: ['sw3d1'] },
}

const swapRowExerciseId: Record<string, string> = {}

function swapRowId(workoutId: string): string {
  return `${workoutId}-ex1`
}

export async function mockExerciseSwapApi(page: Page) {
  for (const workout of Object.values(SWAP_WORKOUTS)) {
    swapRowExerciseId[swapRowId(workout.id)] = BENCH_EXERCISE_ID
  }

  await mockRepGuidelinesApi(page)

  await page.route('**/rest/v1/profiles*', (route) => {
    route.fulfill({ json: { is_admin: false } })
  })

  await page.route('**/rest/v1/exercises*', (route) => {
    route.fulfill({
      json: [
        { id: BENCH_EXERCISE_ID, name: 'Bench Press', muscle_group: 'chest', equipment: 'Barbell' },
        { id: SQUAT_EXERCISE_ID, name: 'Squat', muscle_group: 'quads', equipment: 'Barbell' },
      ],
    })
  })

  await page.route('**/rest/v1/mesocycles*', (route) => {
    route.fulfill({ json: { id: SWAP_MESOCYCLE_ID, name: 'Swap Test Meso', cloned_from_id: null } })
  })

  await page.route('**/rest/v1/mesocycle_weeks*', (route) => {
    const url = new URL(route.request().url())
    const weekNumber = Number(stripFilterPrefix(url.searchParams.get('week_number')))
    const match = Object.values(SWAP_WEEKS).find((week) => week.weekNumber === weekNumber)
    route.fulfill({ json: match ? { id: match.id } : null })
  })

  await page.route('**/rest/v1/mesocycle_workouts*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''

    if (select.includes('mesocycle_weeks')) {
      const id = stripFilterPrefix(url.searchParams.get('id'))
      const workout = id ? SWAP_WORKOUTS[id] : undefined
      if (!workout) {
        route.fulfill({ status: 404, json: null })
        return
      }
      const week = SWAP_WEEKS[workout.weekId]!
      route.fulfill({
        json: {
          id: workout.id,
          day_number: workout.dayNumber,
          name: workout.name,
          mesocycle_weeks: {
            id: week.id,
            week_number: week.weekNumber,
            is_deload: false,
            mesocycle_id: SWAP_MESOCYCLE_ID,
            mesocycles: { id: SWAP_MESOCYCLE_ID, name: 'Swap Test Meso', cloned_from_id: null },
          },
        },
      })
      return
    }

    // refWorkout lookup for prior-week prefill — no prior logged sets to
    // surface in this fixture, so there's nothing to resolve.
    route.fulfill({ json: null })
  })

  await page.route('**/rest/v1/mesocycle_workout_exercises*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const select = url.searchParams.get('select') ?? ''

    if (req.method() === 'PATCH') {
      const ids = parseInFilter(url.searchParams.get('id'))
      const body = req.postDataJSON() as { exercise_id: string }
      for (const id of ids) swapRowExerciseId[id] = body.exercise_id
      route.fulfill({ status: 204 })
      return
    }

    if (select.includes('mesocycle_workouts')) {
      // swapExercise's own lookups: the single current-row fetch (filtered
      // by id) vs. the bulk later-weeks fetch (filtered by position).
      const rowId = stripFilterPrefix(url.searchParams.get('id'))
      if (rowId) {
        const workoutId = rowId.replace(/-ex1$/, '')
        const workout = SWAP_WORKOUTS[workoutId]
        if (!workout) {
          route.fulfill({ json: null })
          return
        }
        const week = SWAP_WEEKS[workout.weekId]!
        route.fulfill({
          json: {
            id: rowId,
            exercise_id: swapRowExerciseId[rowId],
            order_index: 0,
            mesocycle_workouts: {
              day_number: workout.dayNumber,
              mesocycle_weeks: { week_number: week.weekNumber, mesocycle_id: SWAP_MESOCYCLE_ID },
            },
          },
        })
        return
      }

      const dayNumber = Number(
        stripComparatorPrefix(url.searchParams.get('mesocycle_workouts.day_number')),
      )
      const minWeekNumber = Number(
        stripComparatorPrefix(
          url.searchParams.get('mesocycle_workouts.mesocycle_weeks.week_number'),
        ),
      )
      const matches = Object.values(SWAP_WORKOUTS)
        .filter((workout) => workout.dayNumber === dayNumber)
        .filter((workout) => SWAP_WEEKS[workout.weekId]!.weekNumber >= minWeekNumber)
        .map((workout) => ({
          id: swapRowId(workout.id),
          exercise_id: swapRowExerciseId[swapRowId(workout.id)],
          order_index: 0,
          target_sets: 1,
          mesocycle_workouts: {
            mesocycle_weeks: { week_number: SWAP_WEEKS[workout.weekId]!.weekNumber },
          },
        }))
      route.fulfill({ json: matches })
      return
    }

    // main workout-detail fetch: select includes exercises ( name )
    const workoutId = stripFilterPrefix(url.searchParams.get('mesocycle_workout_id'))
    const workout = workoutId ? SWAP_WORKOUTS[workoutId] : undefined
    if (!workout) {
      route.fulfill({ json: [] })
      return
    }
    const rowId = swapRowId(workout.id)
    const exerciseId = swapRowExerciseId[rowId] ?? BENCH_EXERCISE_ID
    const name = exerciseId === SQUAT_EXERCISE_ID ? 'Squat' : 'Bench Press'
    route.fulfill({
      json: [
        {
          id: rowId,
          exercise_id: exerciseId,
          order_index: 0,
          target_sets: 1,
          exercises: { name },
          workout_sets: [],
          exercise_week_notes: null,
        },
      ],
    })
  })

  await page.route('**/rest/v1/exercise_pinned_notes*', (route) => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/exercise_set_markers*', (route) => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/exercise_week_notes*', (route) => route.fulfill({ json: [] }))
  await mockEmptyFeedbackApi(page)
  await page.route('**/rest/v1/workout_sets*', (route) => {
    route.fulfill({ status: route.request().method() === 'DELETE' ? 204 : 200, json: [] })
  })
}

export interface InsightFixtureRow {
  mesocycle_id: string
  mesocycle_name: string
  week_number: number
  is_deload: boolean
  week_start: string
  exercise_id: string
  exercise_name: string
  muscle_group: string
  sets: number
  reps: number
  volume: number
  top_weight: number | null
  top_reps: number | null
  best_e1rm: number | null
}

function insightRow(overrides: Partial<InsightFixtureRow>): InsightFixtureRow {
  return {
    mesocycle_id: MESOCYCLE_ID,
    mesocycle_name: 'Test Meso',
    week_number: 1,
    is_deload: false,
    week_start: '2026-01-05',
    exercise_id: EXERCISE_ID,
    exercise_name: 'Bench Press',
    muscle_group: 'chest',
    sets: 3,
    reps: 24,
    volume: 2400,
    top_weight: 100,
    top_reps: 8,
    best_e1rm: 100,
    ...overrides,
  }
}

/** The active mesocycle: two weeks of bench press. */
export const MESOCYCLE_INSIGHT_ROWS: InsightFixtureRow[] = [
  insightRow({}),
  insightRow({ week_number: 2, week_start: '2026-01-12', sets: 4, reps: 30, best_e1rm: 110 }),
]

/** All time: one older mesocycle, then the active mesocycle. */
export const ALL_INSIGHT_ROWS: InsightFixtureRow[] = [
  insightRow({
    mesocycle_id: 'meso-0',
    mesocycle_name: 'Old Meso',
    week_start: '2025-12-22',
    exercise_id: 'exercise-squat',
    exercise_name: 'Back Squat',
    muscle_group: 'quads',
    sets: 5,
    reps: 25,
    volume: 3000,
    best_e1rm: 140,
  }),
  ...MESOCYCLE_INSIGHT_ROWS,
]

/** The mesocycle IDs that the app asked insights for. `null`: all mesocycles. */
export const insightRequests: (string | null)[] = []

/**
 * `hold: true`: each request stays open until the test calls the function that
 * this returns. Use it to see the page while the request runs.
 */
export async function mockInsightsApi(
  page: Page,
  options: { empty?: boolean; hold?: boolean } = {},
) {
  insightRequests.length = 0
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/rest/v1/rpc/insights_weekly_exercise_stats*', async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { p_mesocycle_id?: string }
    const mesocycleId = body.p_mesocycle_id ?? null
    insightRequests.push(mesocycleId)
    if (options.hold) await released

    if (options.empty) {
      route.fulfill({ json: [] })
      return
    }
    route.fulfill({ json: mesocycleId ? MESOCYCLE_INSIGHT_ROWS : ALL_INSIGHT_ROWS })
  })

  return release
}

export const PUBLISH_MESOCYCLE_ID = 'meso-publish'
export const SEEDED_TEMPLATE_ID = 'template-seeded'

interface TemplateFixtureRow {
  id: string
  name: string
  description: string | null
  source_mesocycle_id: string | null
}

/** The arguments of each call to the publish function. */
export const publishRequests: Record<string, unknown>[] = []
/** The IDs of the templates that the app deleted. */
export const deletedTemplateIds: string[] = []

/**
 * The plan page for a coach with one private mesocycle. Call it after
 * mockWorkoutsApi: these routes replace its profile and mesocycle routes.
 */
export async function mockPublishTemplateApi(
  page: Page,
  options: { isAdmin?: boolean; publishError?: string } = {},
) {
  publishRequests.length = 0
  deletedTemplateIds.length = 0

  let templates: TemplateFixtureRow[] = [
    {
      id: SEEDED_TEMPLATE_ID,
      name: 'Upper Lower',
      description: 'Four days each week.',
      source_mesocycle_id: null,
    },
  ]

  await page.route('**/rest/v1/profiles*', (route) => {
    route.fulfill({ json: { is_admin: options.isAdmin ?? true } })
  })

  await page.route('**/rest/v1/mesocycles*', (route) => {
    const row = {
      id: PUBLISH_MESOCYCLE_ID,
      name: 'Spring block',
      created_at: '2026-01-01T00:00:00Z',
      cloned_from_id: null,
    }
    // supabase-js asks for one object with this header (.single / .maybeSingle).
    const wantsObject = (route.request().headers()['accept'] ?? '').includes('pgrst.object')
    route.fulfill({ json: wantsObject ? row : [row] })
  })

  await page.route('**/rest/v1/mesocycle_templates*', (route) => {
    const req = route.request()
    if (req.method() === 'DELETE') {
      const id = stripFilterPrefix(new URL(req.url()).searchParams.get('id'))
      const removed = templates.filter((template) => template.id === id)
      templates = templates.filter((template) => template.id !== id)
      if (id) deletedTemplateIds.push(id)
      route.fulfill({ json: removed.map((template) => ({ id: template.id })) })
      return
    }
    route.fulfill({ json: templates })
  })

  await page.route('**/rest/v1/rpc/publish_mesocycle_as_template*', (route) => {
    const body = route.request().postDataJSON() as {
      p_mesocycle_id: string
      p_name: string
      p_description: string | null
    }
    publishRequests.push(body)

    if (options.publishError) {
      route.fulfill({ status: 400, json: { code: '22023', message: options.publishError } })
      return
    }

    const id = `template-${templates.length + 1}`
    templates = [
      ...templates,
      {
        id,
        name: body.p_name,
        description: body.p_description,
        source_mesocycle_id: body.p_mesocycle_id,
      },
    ]
    route.fulfill({ json: id })
  })
}

/**
 * Each request for data stays open until the test calls the function that this
 * returns. Then the routes of the other mocks answer. Call it after them. The
 * profile is not held: the app does not start without it.
 */
export async function holdApi(page: Page) {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/rest/v1/**', async (route) => {
    if (!route.request().url().includes('/profiles')) await released
    await route.fallback()
  })

  return release
}
