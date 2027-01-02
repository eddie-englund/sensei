import type { Page, Route } from '@playwright/test'
import { mockRepGuidelinesApi } from './mockSupabase'

// Stateful fixture for the feedback-loop spec: one biceps exercise (Curl, one
// set) on day 1 of a five-week mesocycle (week 5 is the deload). Weeks 1 and
// 2 are logged with the same weight, reps and RIR. Week 3 is the first week
// with no results, so feedback there changes week 4 and later.
export const FEEDBACK_MESOCYCLE_ID = 'meso-fb'
const EXERCISE_ID = 'ex-curl'
const WEEK_COUNT = 5

type Row = Record<string, unknown>

interface FeedbackState {
  targetSets: Record<string, number>
  sets: Row[]
  muscleGroupFeedback: Row[]
  exerciseFeedback: Row[]
  adjustments: Row[]
}

export const feedbackState: FeedbackState = {
  targetSets: {},
  sets: [],
  muscleGroupFeedback: [],
  exerciseFeedback: [],
  adjustments: [],
}

export function workoutId(week: number) {
  return `fw${week}d1`
}

function rowId(week: number) {
  return `${workoutId(week)}-curl`
}

function weekOfWorkout(id: string): number {
  return Number(id.match(/^fw(\d+)d1/)?.[1])
}

function reset() {
  feedbackState.targetSets = {}
  feedbackState.sets = []
  feedbackState.muscleGroupFeedback = []
  feedbackState.exerciseFeedback = []
  feedbackState.adjustments = []
  for (let week = 1; week <= WEEK_COUNT; week++) {
    feedbackState.targetSets[rowId(week)] = 1
  }
  for (const week of [1, 2]) {
    feedbackState.sets.push({
      mesocycle_workout_exercise_id: rowId(week),
      set_number: 1,
      weight: 20,
      reps: 10,
      rir: 2,
      completed_at: `2026-01-0${week}T00:00:00Z`,
      skipped_at: null,
    })
  }
}

function setsOf(id: string) {
  return feedbackState.sets.filter((set) => set.mesocycle_workout_exercise_id === id)
}

function weekRow(week: number) {
  return {
    id: `fweek-${week}`,
    week_number: week,
    is_deload: week === WEEK_COUNT,
    mesocycle_id: FEEDBACK_MESOCYCLE_ID,
  }
}

function value(raw: string | null) {
  return raw?.replace(/^(eq|neq|gte|gt|lte|lt)\./, '') ?? null
}

/** Apply PostgREST eq / neq / in filters on flat columns. */
function matches(row: Row, url: URL): boolean {
  for (const [column, raw] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(column)) continue
    const cell = row[column] === undefined || row[column] === null ? '' : String(row[column])
    if (raw.startsWith('in.(')) {
      if (!raw.slice(4, -1).split(',').includes(cell)) return false
    } else if (raw.startsWith('neq.')) {
      if (cell === raw.slice(4)) return false
    } else if (raw.startsWith('eq.')) {
      if (cell !== raw.slice(3)) return false
    }
  }
  return true
}

function wantsObject(route: Route) {
  return (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
}

function fulfillRows(route: Route, rows: Row[]) {
  route.fulfill({ json: wantsObject(route) ? (rows[0] ?? null) : rows })
}

function nestedRow(week: number) {
  return {
    id: rowId(week),
    exercise_id: EXERCISE_ID,
    order_index: 0,
    target_sets: feedbackState.targetSets[rowId(week)],
    exercises: { name: 'Curl', muscle_group: 'biceps', secondary_muscle_groups: [] },
    mesocycle_workouts: {
      id: workoutId(week),
      day_number: 1,
      mesocycle_weeks: {
        week_number: week,
        is_deload: week === WEEK_COUNT,
        mesocycle_id: FEEDBACK_MESOCYCLE_ID,
      },
    },
    workout_sets: setsOf(rowId(week)),
  }
}

export async function mockFeedbackApi(page: Page) {
  reset()

  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { is_admin: false } }))

  await page.route('**/rest/v1/mesocycles*', (route) => {
    route.fulfill({
      json: { id: FEEDBACK_MESOCYCLE_ID, name: 'Feedback Meso', cloned_from_id: null },
    })
  })

  await page.route('**/rest/v1/mesocycle_weeks*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''
    const weeks = Array.from({ length: WEEK_COUNT }, (_, index) => weekRow(index + 1))

    if (select.includes('mesocycle_workouts')) {
      route.fulfill({
        json: weeks.map((week) => ({
          ...week,
          mesocycle_workouts: [
            {
              id: workoutId(week.week_number),
              day_number: 1,
              name: 'Arms',
              mesocycle_workout_exercises: [
                {
                  id: rowId(week.week_number),
                  order_index: 0,
                  target_sets: feedbackState.targetSets[rowId(week.week_number)],
                  workout_sets: setsOf(rowId(week.week_number)),
                },
              ],
            },
          ],
        })),
      })
      return
    }

    fulfillRows(
      route,
      weeks.filter((week) => matches(week, url)),
    )
  })

  await page.route('**/rest/v1/mesocycle_workouts*', (route) => {
    const url = new URL(route.request().url())
    const select = url.searchParams.get('select') ?? ''

    if (select.includes('mesocycle_weeks')) {
      const id = value(url.searchParams.get('id'))!
      const week = weekOfWorkout(id)
      route.fulfill({
        json: {
          id,
          day_number: 1,
          name: 'Arms',
          mesocycle_weeks: {
            ...weekRow(week),
            mesocycles: { id: FEEDBACK_MESOCYCLE_ID, name: 'Feedback Meso', cloned_from_id: null },
          },
        },
      })
      return
    }

    // Reference-week lookup: by week id and day number.
    const weekId = value(url.searchParams.get('mesocycle_week_id'))
    const week = Number(weekId?.replace('fweek-', ''))
    route.fulfill({ json: week ? { id: workoutId(week) } : null })
  })

  await page.route('**/rest/v1/mesocycle_workout_exercises*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const select = url.searchParams.get('select') ?? ''

    if (request.method() === 'PATCH') {
      const id = value(url.searchParams.get('id'))!
      const body = request.postDataJSON() as { target_sets?: number }
      if (body.target_sets !== undefined) feedbackState.targetSets[id] = body.target_sets
      route.fulfill({ status: 204 })
      return
    }

    if (url.searchParams.has('mesocycle_workouts.mesocycle_weeks.mesocycle_id')) {
      route.fulfill({
        json: Array.from({ length: WEEK_COUNT }, (_, index) => nestedRow(index + 1)),
      })
      return
    }

    const week = weekOfWorkout(value(url.searchParams.get('mesocycle_workout_id')) ?? '')
    if (!week) {
      route.fulfill({ json: [] })
      return
    }

    if (select.includes('exercises')) {
      const feedback = feedbackState.exerciseFeedback.find(
        (row) => row.mesocycle_workout_exercise_id === rowId(week),
      )
      route.fulfill({
        json: [
          {
            id: rowId(week),
            exercise_id: EXERCISE_ID,
            order_index: 0,
            target_sets: feedbackState.targetSets[rowId(week)],
            exercises: { name: 'Curl', muscle_group: 'biceps', secondary_muscle_groups: [] },
            workout_sets: setsOf(rowId(week)),
            exercise_week_notes: null,
            exercise_feedback: feedback ? { joint_pain: feedback.joint_pain } : null,
          },
        ],
      })
      return
    }

    route.fulfill({
      json: [{ order_index: 0, exercise_id: EXERCISE_ID, workout_sets: setsOf(rowId(week)) }],
    })
  })

  await page.route('**/rest/v1/workout_sets*', (route) => {
    const request = route.request()
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Row
      feedbackState.sets = feedbackState.sets.filter(
        (set) =>
          !(
            set.mesocycle_workout_exercise_id === body.mesocycle_workout_exercise_id &&
            set.set_number === body.set_number
          ),
      )
      feedbackState.sets.push({ skipped_at: null, ...body })
      route.fulfill({ status: 201, json: [body] })
      return
    }
    route.fulfill({ status: request.method() === 'DELETE' ? 204 : 200, json: [] })
  })

  await mockRepGuidelinesApi(page)

  for (const table of ['exercise_pinned_notes', 'exercise_set_markers', 'exercise_week_notes']) {
    await page.route(`**/rest/v1/${table}*`, (route) => route.fulfill({ json: [] }))
  }

  await page.route('**/rest/v1/muscle_group_feedback*', (route) => {
    const request = route.request()
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Row
      const existing = feedbackState.muscleGroupFeedback.find(
        (row) =>
          row.mesocycle_workout_id === body.mesocycle_workout_id &&
          row.muscle_group === body.muscle_group,
      )
      if (existing) Object.assign(existing, body)
      else feedbackState.muscleGroupFeedback.push({ ...body })
      route.fulfill({ status: 201, json: [] })
      return
    }
    const url = new URL(request.url())
    fulfillRows(
      route,
      feedbackState.muscleGroupFeedback.filter((row) => matches(row, url)),
    )
  })

  await page.route('**/rest/v1/exercise_feedback*', (route) => {
    if (route.request().method() === 'GET') {
      const url = new URL(route.request().url())
      fulfillRows(
        route,
        feedbackState.exerciseFeedback.filter((row) => matches(row, url)),
      )
      return
    }
    const body = route.request().postDataJSON() as Row
    feedbackState.exerciseFeedback = feedbackState.exerciseFeedback.filter(
      (row) => row.mesocycle_workout_exercise_id !== body.mesocycle_workout_exercise_id,
    )
    feedbackState.exerciseFeedback.push(body)
    route.fulfill({ status: 201, json: [] })
  })

  let adjustmentCounter = 0
  await page.route('**/rest/v1/volume_adjustments*', (route) => {
    const request = route.request()
    const url = new URL(request.url())

    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Row
      const duplicate = feedbackState.adjustments.find(
        (row) =>
          row.source_workout_id === body.source_workout_id && row.dedupe_key === body.dedupe_key,
      )
      if (duplicate) {
        route.fulfill({ status: 409, json: { code: '23505', message: 'duplicate key' } })
        return
      }
      const row = { id: `adj-${++adjustmentCounter}`, status: 'applied', ...body }
      feedbackState.adjustments.push(row)
      route.fulfill({ status: 201, json: wantsObject(route) ? row : [row] })
      return
    }

    const matched = feedbackState.adjustments.filter((row) => matches(row, url))
    if (request.method() === 'PATCH') {
      for (const row of matched) Object.assign(row, request.postDataJSON())
      route.fulfill({ status: 204 })
      return
    }
    if (request.method() === 'DELETE') {
      feedbackState.adjustments = feedbackState.adjustments.filter((row) => !matched.includes(row))
      route.fulfill({ status: 204 })
      return
    }
    const limit = Number(url.searchParams.get('limit') ?? 0)
    fulfillRows(route, limit ? matched.slice(0, limit) : matched)
  })
}
