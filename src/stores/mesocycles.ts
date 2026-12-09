import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'

export interface Mesocycle {
  id: string
  name: string
  created_at: string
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
      .select('id,name,created_at')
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

  return {
    mesocycles,
    templates,
    loading,
    fetchMesocycles,
    fetchTemplates,
    publishAsTemplate,
    unpublishTemplate,
  }
})
