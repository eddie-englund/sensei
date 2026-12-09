import { useExercisesStore } from '@/stores/exercises'

/** One exercise row of a workout in a builder. The row is for one muscle group. */
export interface ExerciseSlot {
  muscleGroup: string | null
  exerciseId: string | null
}

/** Keeps the muscle group and the exercise of a builder row in agreement. */
export function useExerciseSlot() {
  const exercisesStore = useExercisesStore()

  function muscleGroupOf(exerciseId: string | null) {
    return exercisesStore.exercises.find((exercise) => exercise.id === exerciseId)?.muscle_group
  }

  /** Sets the muscle group. Removes an exercise that trains a different muscle group. */
  function setMuscleGroup(slot: ExerciseSlot, muscleGroup: string) {
    slot.muscleGroup = muscleGroup
    if (slot.exerciseId !== null && muscleGroupOf(slot.exerciseId) !== muscleGroup) {
      slot.exerciseId = null
    }
  }

  /** Sets the exercise. The row gets the muscle group of the exercise. */
  function setExercise(slot: ExerciseSlot, exerciseId: string) {
    slot.exerciseId = exerciseId
    slot.muscleGroup = muscleGroupOf(exerciseId) ?? slot.muscleGroup
  }

  return { muscleGroupOf, setMuscleGroup, setExercise }
}
