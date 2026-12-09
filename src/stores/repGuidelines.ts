import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'
import { useAuthStore } from '@/stores/auth'
import { DEFAULT_REP_RANGE, isValidRepRange, type RepRange } from '@/utils/repGuidelines'

export const useRepGuidelinesStore = defineStore('repGuidelines', () => {
  /** The global range. The default applies until the user saves a different one. */
  const globalRange = ref<RepRange>({ ...DEFAULT_REP_RANGE })
  const globalLoaded = ref(false)
  // A different user can sign in without a page reload.
  const loadedUserId = ref<string | null>(null)

  /** Ranges of the loaded mesocycle, by exercise ID. */
  const exerciseRanges = ref<Record<string, RepRange>>({})
  const loadedMesocycleId = ref<string | null>(null)

  async function fetchGlobal(force = false) {
    const auth = useAuthStore()
    if (!auth.user) return
    const userId = auth.user.id
    if (globalLoaded.value && loadedUserId.value === userId && !force) return

    const { data, error } = await supabase
      .from('user_settings')
      .select('min_reps, max_reps')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) return
    loadedUserId.value = userId

    const saved = { min: Number(data?.min_reps), max: Number(data?.max_reps) }
    globalRange.value = data && isValidRepRange(saved) ? saved : { ...DEFAULT_REP_RANGE }
    globalLoaded.value = true
  }

  async function saveGlobal(range: RepRange) {
    const auth = useAuthStore()
    if (!auth.user) return { error: new Error('Not signed in.') }
    if (!isValidRepRange(range)) return { error: new Error('The rep range is not valid.') }

    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: auth.user.id,
        min_reps: range.min,
        max_reps: range.max,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    if (error) return { error }

    globalRange.value = { ...range }
    globalLoaded.value = true
    loadedUserId.value = auth.user.id
    return { error: null }
  }

  async function fetchExerciseRanges(mesocycleId: string, exerciseIds: string[]) {
    if (loadedMesocycleId.value !== mesocycleId) {
      exerciseRanges.value = {}
      loadedMesocycleId.value = mesocycleId
    }
    if (exerciseIds.length === 0) return

    const { data, error } = await supabase
      .from('exercise_rep_guidelines')
      .select('exercise_id, min_reps, max_reps')
      .eq('mesocycle_id', mesocycleId)
      .in('exercise_id', exerciseIds)
    // A later answer for a different mesocycle must not overwrite the loaded one.
    if (error || loadedMesocycleId.value !== mesocycleId) return

    const next = { ...exerciseRanges.value }
    for (const id of exerciseIds) delete next[id]
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const range = { min: Number(row.min_reps), max: Number(row.max_reps) }
      if (isValidRepRange(range)) next[row.exercise_id as string] = range
    }
    exerciseRanges.value = next
  }

  async function saveExerciseRange(input: {
    mesocycleId: string
    exerciseId: string
    range: RepRange
  }) {
    if (!isValidRepRange(input.range)) return { error: new Error('The rep range is not valid.') }

    const { error } = await supabase.from('exercise_rep_guidelines').upsert(
      {
        mesocycle_id: input.mesocycleId,
        exercise_id: input.exerciseId,
        min_reps: input.range.min,
        max_reps: input.range.max,
      },
      { onConflict: 'mesocycle_id,exercise_id' },
    )
    if (error) return { error }

    if (loadedMesocycleId.value === input.mesocycleId) {
      exerciseRanges.value = { ...exerciseRanges.value, [input.exerciseId]: { ...input.range } }
    }
    return { error: null }
  }

  /** Removes the range of the exercise: the global range applies again. */
  async function clearExerciseRange(input: { mesocycleId: string; exerciseId: string }) {
    const { error } = await supabase
      .from('exercise_rep_guidelines')
      .delete()
      .eq('mesocycle_id', input.mesocycleId)
      .eq('exercise_id', input.exerciseId)
    if (error) return { error }

    if (loadedMesocycleId.value === input.mesocycleId) {
      const next = { ...exerciseRanges.value }
      delete next[input.exerciseId]
      exerciseRanges.value = next
    }
    return { error: null }
  }

  return {
    globalRange,
    globalLoaded,
    exerciseRanges,
    fetchGlobal,
    saveGlobal,
    fetchExerciseRanges,
    saveExerciseRange,
    clearExerciseRange,
  }
})
