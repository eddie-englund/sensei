import type { Page, Route } from '@playwright/test'
import { mockAuthedSession, mockRepGuidelinesApi } from './mockSupabase'

export { mockAuthedSession }

// A mesocycle with one day and two weeks. Week 1 is completed. The database
// functions apply the edits, so this mock does only the "add" edit: the tests
// of the functions are in supabase/tests.

const MESOCYCLE = {
  id: 'meso-manage',
  name: 'My block',
  created_at: '2026-01-01T00:00:00Z',
  is_active: true,
  cloned_from_id: null,
  template_id: 'template-manage',
}
const NAMES: Record<string, string> = { 'ex-bench': 'Bench Press', 'ex-squat': 'Squat' }
const MUSCLES: Record<string, string> = { 'ex-bench': 'chest', 'ex-squat': 'quads' }

interface EditRequest {
  p_edits: { op: string; exercise_id: string }[]
  [key: string]: unknown
}

/** What the app sent to the backend. */
export const manageState = {
  edits: [] as EditRequest[],
  pushes: [] as Record<string, unknown>[],
  seenNotes: 0,
}

function wantsObject(route: Route) {
  // supabase-js asks for one object with this header (.single / .maybeSingle).
  return (route.request().headers()['accept'] ?? '').includes('pgrst.object')
}

export async function mockManageApi(
  page: Page,
  options: { isAdmin: boolean; coachNote?: boolean },
) {
  manageState.edits = []
  manageState.pushes = []
  manageState.seenNotes = 0
  const openDay = ['ex-bench']

  const exerciseRows = (workoutId: string) => {
    const isDone = workoutId === 'done-day'
    return (isDone ? ['ex-bench'] : openDay).map((exerciseId, index) => ({
      id: `${workoutId}-${exerciseId}`,
      exercise_id: exerciseId,
      order_index: index,
      target_sets: 1,
      superset_group: null,
      exercises: {
        name: NAMES[exerciseId],
        muscle_group: MUSCLES[exerciseId],
        secondary_muscle_groups: [],
      },
      exercise_week_notes: null,
      workout_sets: isDone
        ? [
            {
              set_number: 1,
              weight: 100,
              reps: 8,
              completed_at: '2026-01-01T00:00:00Z',
              skipped_at: null,
            },
          ]
        : [],
    }))
  }
  const week = (number: number) => ({
    id: `week-${number}`,
    week_number: number,
    is_deload: false,
  })
  const weekOf = (workoutId: string) => week(workoutId === 'done-day' ? 1 : 2)

  // The last route that matches wins, so this answer is for all other tables.
  await page.route('**/rest/v1/**', (route) =>
    route.fulfill({ json: wantsObject(route) ? null : [] }),
  )
  await mockRepGuidelinesApi(page)

  await page.route('**/rest/v1/profiles*', (route) =>
    route.fulfill({ json: { is_admin: options.isAdmin } }),
  )
  await page.route('**/rest/v1/exercises*', (route) =>
    route.fulfill({
      json: Object.keys(NAMES).map((id) => ({
        id,
        name: NAMES[id],
        muscle_group: MUSCLES[id],
        equipment: 'Barbell',
      })),
    }),
  )
  await page.route('**/rest/v1/mesocycles*', (route) =>
    route.fulfill({ json: wantsObject(route) ? MESOCYCLE : [MESOCYCLE] }),
  )
  await page.route('**/rest/v1/mesocycle_templates*', (route) =>
    route.fulfill({
      json: [
        {
          id: 'template-manage',
          name: 'Coach block',
          description: null,
          source_mesocycle_id: null,
          // The user of mockAuthedSession.
          created_by: '00000000-0000-0000-0000-000000000001',
        },
      ],
    }),
  )
  await page.route('**/rest/v1/mesocycle_weeks*', (route) => {
    if (wantsObject(route)) {
      route.fulfill({ json: { id: 'week-1' } })
      return
    }
    route.fulfill({
      json: ['done-day', 'open-day'].map((id) => ({
        ...weekOf(id),
        mesocycle_workouts: [
          { id, day_number: 1, name: 'Push', mesocycle_workout_exercises: exerciseRows(id) },
        ],
      })),
    })
  })
  await page.route('**/rest/v1/mesocycle_workouts*', (route) => {
    const id = new URL(route.request().url()).searchParams.get('id')?.replace('eq.', '')
    const workoutId = id ?? 'done-day'
    route.fulfill({
      json: {
        id: workoutId,
        day_number: 1,
        name: 'Push',
        mesocycle_weeks: {
          ...weekOf(workoutId),
          mesocycle_id: MESOCYCLE.id,
          mesocycles: MESOCYCLE,
        },
      },
    })
  })
  await page.route('**/rest/v1/mesocycle_workout_exercises*', (route) => {
    const params = new URL(route.request().url()).searchParams
    const workoutId = params.get('mesocycle_workout_id')?.replace('eq.', '')
    route.fulfill({ json: workoutId ? exerciseRows(workoutId) : [] })
  })

  await page.route('**/rest/v1/mesocycle_updates*', (route) => {
    if (route.request().method() === 'PATCH') {
      manageState.seenNotes += 1
      route.fulfill({ status: 204 })
      return
    }
    const hasNote = options.coachNote && manageState.seenNotes === 0
    route.fulfill({
      json: hasNote
        ? [
            {
              id: 'update-1',
              changes: [{ op: 'add', day: 1, day_name: 'Push', exercise: 'Squat', sets: 2 }],
            },
          ]
        : [],
    })
  })

  await page.route('**/rest/v1/rpc/edit_mesocycle*', (route) => {
    const body = route.request().postDataJSON() as EditRequest
    manageState.edits.push(body)
    for (const edit of body.p_edits) if (edit.op === 'add') openDay.push(edit.exercise_id)
    route.fulfill({ json: { days: [], applied: [0], skipped: [] } })
  })
  await page.route('**/rest/v1/rpc/list_template_holders*', (route) =>
    route.fulfill({
      json: ['anna', 'bo'].map((name) => ({
        mesocycle_id: `meso-${name}`,
        mesocycle_name: 'Coach block',
        email: `${name}@example.com`,
        is_me: false,
        is_active: true,
        started_at: '2026-01-01T00:00:00Z',
        days_completed: 1,
        days_total: 4,
      })),
    }),
  )
  await page.route('**/rest/v1/rpc/push_plan_edits*', (route) => {
    const body = route.request().postDataJSON() as { p_mesocycle_ids: string[] }
    manageState.pushes.push(body)
    route.fulfill({
      json: {
        template_days: 4,
        people: body.p_mesocycle_ids.map((id) => ({
          mesocycle_id: id,
          applied: [0],
          skipped: [],
          days: [1, 2, 3, 4].map((number) => ({
            week: number,
            day: 1,
            state: number === 1 ? 'completed' : 'changed',
          })),
        })),
      },
    })
  })
}
