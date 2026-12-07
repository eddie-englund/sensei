-- feedback collected during a workout: per muscle group and per exercise
CREATE TYPE recovery_rating AS ENUM ('never_sore', 'recovered_early', 'just_in_time', 'still_sore');
CREATE TYPE pump_rating AS ENUM ('low', 'moderate', 'amazing');
CREATE TYPE workload_rating AS ENUM ('too_easy', 'appropriate', 'pushing_it', 'excessive');
CREATE TYPE joint_pain_rating AS ENUM ('none', 'a_little', 'a_lot');

-- one row per muscle group trained in a workout. NULL = not answered (unknown).
CREATE TABLE muscle_group_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mesocycle_workout_id UUID NOT NULL REFERENCES mesocycle_workouts(id) ON DELETE CASCADE,
  muscle_group muscle_group NOT NULL,
  recovery recovery_rating,
  pump pump_rating,
  workload workload_rating,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  -- the unique index also serves the FK lookups (leading column)
  UNIQUE (mesocycle_workout_id, muscle_group)
);

-- joint pain belongs to the exercise, not the muscle group
CREATE TABLE exercise_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mesocycle_workout_exercise_id UUID NOT NULL UNIQUE
    REFERENCES mesocycle_workout_exercises(id) ON DELETE CASCADE,
  joint_pain joint_pain_rating NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

ALTER TABLE muscle_group_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "access own muscle_group_feedback" ON muscle_group_feedback
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM mesocycle_workouts
      JOIN mesocycle_weeks ON mesocycle_weeks.id = mesocycle_workouts.mesocycle_week_id
      JOIN mesocycles ON mesocycles.id = mesocycle_weeks.mesocycle_id
      WHERE mesocycle_workouts.id = muscle_group_feedback.mesocycle_workout_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM mesocycle_workouts
      JOIN mesocycle_weeks ON mesocycle_weeks.id = mesocycle_workouts.mesocycle_week_id
      JOIN mesocycles ON mesocycles.id = mesocycle_weeks.mesocycle_id
      WHERE mesocycle_workouts.id = muscle_group_feedback.mesocycle_workout_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );

CREATE POLICY "access own exercise_feedback" ON exercise_feedback
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM mesocycle_workout_exercises
      JOIN mesocycle_workouts ON mesocycle_workouts.id = mesocycle_workout_exercises.mesocycle_workout_id
      JOIN mesocycle_weeks ON mesocycle_weeks.id = mesocycle_workouts.mesocycle_week_id
      JOIN mesocycles ON mesocycles.id = mesocycle_weeks.mesocycle_id
      WHERE mesocycle_workout_exercises.id = exercise_feedback.mesocycle_workout_exercise_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM mesocycle_workout_exercises
      JOIN mesocycle_workouts ON mesocycle_workouts.id = mesocycle_workout_exercises.mesocycle_workout_id
      JOIN mesocycle_weeks ON mesocycle_weeks.id = mesocycle_workouts.mesocycle_week_id
      JOIN mesocycles ON mesocycles.id = mesocycle_weeks.mesocycle_id
      WHERE mesocycle_workout_exercises.id = exercise_feedback.mesocycle_workout_exercise_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );
