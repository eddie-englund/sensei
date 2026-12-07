import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'

export interface Exercise {
  id: string
  name: string
  muscle_group: string
  equipment: string
  secondary_muscle_groups?: string[]
  /** null = app-wide exercise; otherwise the user who owns the custom exercise. */
  created_by?: string | null
}

export interface ExerciseInput {
  name: string
  muscleGroup: string
  secondaryMuscleGroups?: string[]
  equipment: string
}

const COLUMNS = 'id,name,muscle_group,equipment,secondary_muscle_groups,created_by'

/** Postgres foreign_key_violation: a mesocycle or template still uses the exercise. */
const FOREIGN_KEY_VIOLATION = '23503'

export const IN_USE_MESSAGE =
  'This exercise is in a mesocycle or a template. Remove it from there first.'

function byName(a: Exercise, b: Exercise) {
  return a.name.localeCompare(b.name)
}

export const useExercisesStore = defineStore('exercises', () => {
  const exercises = ref<Exercise[]>([])
  const loaded = ref(false)

  async function fetchExercises({ force = false }: { force?: boolean } = {}) {
    if (loaded.value && !force) return

    const { data } = await supabase.from('exercises').select(COLUMNS).order('name')

    exercises.value = data ?? []
    loaded.value = true
  }

  async function createExercise(
    input: ExerciseInput & { createdBy: string | null; isCustom: boolean },
  ) {
    const { data, error } = await supabase
      .from('exercises')
      .insert({
        name: input.name,
        muscle_group: input.muscleGroup,
        secondary_muscle_groups: input.secondaryMuscleGroups ?? [],
        equipment: input.equipment,
        created_by: input.createdBy,
        is_custom: input.isCustom,
      })
      .select(COLUMNS)
      .single()

    if (error) return { data: null, error }
    exercises.value.push(data)
    exercises.value.sort(byName)
    return { data, error: null }
  }

  async function updateExercise(id: string, input: ExerciseInput) {
    const { data, error } = await supabase
      .from('exercises')
      .update({
        name: input.name,
        muscle_group: input.muscleGroup,
        secondary_muscle_groups: input.secondaryMuscleGroups ?? [],
        equipment: input.equipment,
      })
      .eq('id', id)
      .select(COLUMNS)
      .single()

    if (error) {
      // PGRST116 = no row came back: RLS hid a row the user may not change
      const message = error.code === 'PGRST116' ? 'You cannot change this exercise.' : null
      return { data: null, error: message ? new Error(message) : error }
    }
    exercises.value = exercises.value.map((exercise) => (exercise.id === id ? data : exercise))
    exercises.value.sort(byName)
    return { data, error: null }
  }

  async function deleteExercise(id: string) {
    // select the deleted row: RLS hides a row the user may not delete, and then
    // Postgres deletes nothing without an error
    const { data, error } = await supabase.from('exercises').delete().eq('id', id).select('id')

    if (error) {
      return {
        error: error.code === FOREIGN_KEY_VIOLATION ? new Error(IN_USE_MESSAGE) : error,
      }
    }
    if (!data || data.length === 0) {
      return { error: new Error('You cannot delete this exercise.') }
    }
    exercises.value = exercises.value.filter((exercise) => exercise.id !== id)
    return { error: null }
  }

  return { exercises, loaded, fetchExercises, createExercise, updateExercise, deleteExercise }
})
