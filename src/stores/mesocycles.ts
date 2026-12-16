import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import { useWorkoutsStore } from '@/stores/workouts'
import type { EditResult, NamedChange, PlanEdit } from '@/utils/planEdits'

export interface Mesocycle {
  id: string
  name: string
  created_at: string
  is_active?: boolean
  /** The template that this mesocycle belongs to. */
  template_id?: string | null
}

export interface MesocycleTemplate {
  id: string
  name: string
  description: string | null
  /** The mesocycle that a coach published this template from. */
  source_mesocycle_id: string | null
  /** The coach who made the template. Null: a template that came with the app. */
  created_by: string | null
}

/** A mesocycle that belongs to a template, for the coach who made the template. */
export interface TemplateHolder {
  mesocycle_id: string
  mesocycle_name: string
  email: string
  is_me: boolean
  is_active: boolean
  started_at: string
  days_completed: number
  days_total: number
}

export interface PushResult {
  /** The number of template days that change. */
  template_days: number
  people: (EditResult & { mesocycle_id: string })[]
}

/** What a coach changed in a mesocycle of this user. */
export interface CoachUpdate {
  id: string
  changes: NamedChange[]
}

export const useMesocyclesStore = defineStore('mesocycles', () => {
  const mesocycles = ref<Mesocycle[]>([])
  const templates = ref<MesocycleTemplate[]>([])
  const loading = ref(false)

  async function fetchMesocycles() {
    const auth = useAuthStore()
    if (!auth.user) return

    loading.value = true

    const { data } = await supabase
      .from('mesocycles')
      .select('id,name,created_at,is_active,template_id')
      .eq('created_by', auth.user.id)
      .order('created_at', { ascending: false })

    mesocycles.value = data ?? []
    loading.value = false
  }

  async function fetchTemplates() {
    const { data } = await supabase
      .from('mesocycle_templates')
      .select('id,name,description,source_mesocycle_id,created_by')
      .order('name')

    templates.value = data ?? []
  }

  /**
   * Copies the structure of one of the user's mesocycles into a template that
   * all users can start from. Only a coach can do this. The database does the
   * copy in one transaction.
   */
  async function publishAsTemplate(
    mesocycleId: string,
    name: string,
    description: string,
  ): Promise<{ error: Error | null }> {
    const { error } = await supabase.rpc('publish_mesocycle_as_template', {
      p_mesocycle_id: mesocycleId,
      p_name: name.trim(),
      p_description: description.trim() || null,
    })

    if (error) return { error: new Error(error.message) }
    await fetchTemplates()
    return { error: null }
  }

  /** Deletes a template that the coach published. Mesocycles made from it stay. */
  async function unpublishTemplate(templateId: string): Promise<{ error: Error | null }> {
    const { data, error } = await supabase
      .from('mesocycle_templates')
      .delete()
      .eq('id', templateId)
      .select('id')

    if (error) return { error: new Error(error.message) }
    // Row level security hides the rows of other coaches: no error, but no deleted row.
    if (!data?.length) return { error: new Error('You can remove only your own templates.') }
    await fetchTemplates()
    return { error: null }
  }

  /** The template, if the signed-in user is the coach who made it. Only that coach can push. */
  async function findOwnTemplate(
    templateId: string | null | undefined,
  ): Promise<MesocycleTemplate | null> {
    const auth = useAuthStore()
    if (!templateId || !auth.isAdmin) return null
    const find = () =>
      templates.value.find(
        (template) => template.id === templateId && template.created_by === auth.user?.id,
      ) ?? null
    if (!find()) await fetchTemplates()
    return find()
  }

  /** The workout pages load the structure again after it changed. */
  function forgetStructure() {
    useWorkoutsStore().structure = []
  }

  /**
   * Applies edits to a mesocycle of the user. Completed days do not change.
   * With a workout, the edits start at that workout.
   */
  async function editMesocycle(input: {
    mesocycleId: string
    edits: PlanEdit[]
    workoutId?: string
    scope?: 'workout' | 'workout_and_later'
  }): Promise<{ result: EditResult | null; error: Error | null }> {
    const { data, error } = await supabase.rpc('edit_mesocycle', {
      p_mesocycle_id: input.mesocycleId,
      p_edits: input.edits,
      p_workout_id: input.workoutId ?? null,
      p_scope: input.scope ?? 'workout_and_later',
    })

    if (error) return { result: null, error: new Error(error.message) }
    forgetStructure()
    return { result: data as EditResult, error: null }
  }

  async function fetchTemplateHolders(
    templateId: string,
  ): Promise<{ holders: TemplateHolder[]; error: Error | null }> {
    const { data, error } = await supabase.rpc('list_template_holders', {
      p_template_id: templateId,
    })
    if (error) return { holders: [], error: new Error(error.message) }
    return { holders: (data ?? []) as TemplateHolder[], error: null }
  }

  /** Sends edits to a template and to people who use it. A preview changes nothing. */
  async function pushEdits(input: {
    templateId: string
    edits: PlanEdit[]
    includeTemplate: boolean
    mesocycleIds: string[]
    preview: boolean
  }): Promise<{ result: PushResult | null; error: Error | null }> {
    const { data, error } = await supabase.rpc('push_plan_edits', {
      p_template_id: input.templateId,
      p_edits: input.edits,
      p_include_template: input.includeTemplate,
      p_mesocycle_ids: input.mesocycleIds,
      p_preview: input.preview,
    })

    if (error) return { result: null, error: new Error(error.message) }
    // The coach can be one of the people.
    if (!input.preview) forgetStructure()
    return { result: data as PushResult, error: null }
  }

  /** The changes of the coach that the user did not see yet, oldest first. */
  async function fetchCoachUpdates(mesocycleId: string): Promise<CoachUpdate[]> {
    const { data } = await supabase
      .from('mesocycle_updates')
      .select('id, changes')
      .eq('mesocycle_id', mesocycleId)
      .is('seen_at', null)
      .order('created_at')
    return Array.isArray(data) ? (data as CoachUpdate[]) : []
  }

  async function markCoachUpdatesSeen(ids: string[]) {
    const { error } = await supabase
      .from('mesocycle_updates')
      .update({ seen_at: new Date().toISOString() })
      .in('id', ids)
    return { error }
  }

  return {
    mesocycles,
    templates,
    loading,
    fetchMesocycles,
    fetchTemplates,
    publishAsTemplate,
    unpublishTemplate,
    findOwnTemplate,
    editMesocycle,
    fetchTemplateHolders,
    pushEdits,
    fetchCoachUpdates,
    markCoachUpdatesSeen,
  }
})
