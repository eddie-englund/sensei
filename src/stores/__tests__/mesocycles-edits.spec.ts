import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'
import { useMesocyclesStore, type MesocycleTemplate } from '../mesocycles'
import { useWorkoutsStore, type WeekRow } from '../workouts'
import type { PlanEdit } from '@/utils/planEdits'
import { createFakeClient, createFakeDb, type FakeDb } from './fakeSupabase'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: Record<string, unknown>) => unknown>(),
  from: (() => undefined) as (table: string) => unknown,
}))

vi.mock('@/utils/supabase', () => ({
  supabase: {
    rpc: (name: string, args: Record<string, unknown>) => mocks.rpc(name, args),
    from: (table: string) => mocks.from(table),
  },
}))

const EDITS: PlanEdit[] = [{ op: 'remove', day: 1, exercise_id: 'bench' }]
const TEMPLATE: MesocycleTemplate = {
  id: 'template-1',
  name: 'Coach block',
  description: null,
  source_mesocycle_id: null,
  created_by: 'coach-1',
}

let db: FakeDb

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.rpc.mockReset()
  db = createFakeDb()
  mocks.from = createFakeClient(db).from
})

function signIn(isAdmin: boolean) {
  const auth = useAuthStore()
  auth.isAdmin = isAdmin
  // @ts-expect-error partial session is enough for auth.user.id in this test
  auth.session = { user: { id: 'coach-1' } }
}

describe('mesocycles store: edit a mesocycle', () => {
  it('edits all open weeks when no workout is given, and forgets the old structure', async () => {
    mocks.rpc.mockResolvedValue({ data: { days: [], applied: [0], skipped: [] }, error: null })
    const workouts = useWorkoutsStore()
    workouts.structure = [{ id: 'week-1' } as WeekRow]

    const { result, error } = await useMesocyclesStore().editMesocycle({
      mesocycleId: 'meso-1',
      edits: EDITS,
    })

    expect(mocks.rpc).toHaveBeenCalledWith('edit_mesocycle', {
      p_mesocycle_id: 'meso-1',
      p_edits: EDITS,
      p_workout_id: null,
      p_scope: 'workout_and_later',
    })
    expect(error).toBeNull()
    expect(result?.applied).toEqual([0])
    expect(workouts.structure).toEqual([])
  })

  it('returns the error of the database', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'The workout is completed' } })

    const { result, error } = await useMesocyclesStore().editMesocycle({
      mesocycleId: 'meso-1',
      edits: EDITS,
      workoutId: 'workout-1',
      scope: 'workout',
    })

    expect(result).toBeNull()
    expect(error?.message).toBe('The workout is completed')
  })
})

describe('mesocycles store: push edits', () => {
  it('keeps the loaded structure after a preview and forgets it after a push', async () => {
    mocks.rpc.mockResolvedValue({ data: { template_days: 1, people: [] }, error: null })
    const workouts = useWorkoutsStore()
    workouts.structure = [{ id: 'week-1' } as WeekRow]
    const store = useMesocyclesStore()
    const input = {
      templateId: 'template-1',
      edits: EDITS,
      includeTemplate: false,
      mesocycleIds: ['meso-2'],
    }

    await store.pushEdits({ ...input, preview: true })
    expect(workouts.structure).toHaveLength(1)

    await store.pushEdits({ ...input, preview: false })
    expect(workouts.structure).toEqual([])
    expect(mocks.rpc).toHaveBeenLastCalledWith('push_plan_edits', {
      p_template_id: 'template-1',
      p_edits: EDITS,
      p_include_template: false,
      p_mesocycle_ids: ['meso-2'],
      p_preview: false,
    })
  })

  it('finds the template only for the coach who made it', async () => {
    db.tables.mesocycle_templates = [{ ...TEMPLATE }]
    const store = useMesocyclesStore()

    signIn(false)
    expect(await store.findOwnTemplate('template-1')).toBeNull()

    signIn(true)
    expect(await store.findOwnTemplate(null)).toBeNull()
    expect((await store.findOwnTemplate('template-1'))?.name).toBe('Coach block')

    store.templates = [{ ...TEMPLATE, created_by: 'coach-2' }]
    db.tables.mesocycle_templates = [{ ...TEMPLATE, created_by: 'coach-2' }]
    expect(await store.findOwnTemplate('template-1')).toBeNull()
  })
})

describe('mesocycles store: notes of the coach', () => {
  it('marks only the given notes as seen', async () => {
    db.tables.mesocycle_updates = [
      { id: 'update-1', seen_at: null },
      { id: 'update-2', seen_at: null },
    ]

    await useMesocyclesStore().markCoachUpdatesSeen(['update-1'])

    expect(db.tables.mesocycle_updates[0]!.seen_at).toEqual(expect.any(String))
    expect(db.tables.mesocycle_updates[1]!.seen_at).toBeNull()
  })
})
