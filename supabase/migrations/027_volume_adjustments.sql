-- log of every automatic adjustment made by the feedback loop, so the user
-- can see why it happened and reject or modify it
CREATE TYPE volume_adjustment_action AS ENUM (
  'add_set', 'remove_set', 'swap_recommended', 'deload_recommended'
);
-- applied: in effect (or, for a recommendation, shown and not yet answered)
-- accepted: recommendation the user acted on
-- rejected: the user undid it; never applied again for the same source
-- modified: the user changed the set count; never recalculated
CREATE TYPE volume_adjustment_status AS ENUM ('applied', 'accepted', 'rejected', 'modified');

CREATE TABLE volume_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mesocycle_id UUID NOT NULL REFERENCES mesocycles(id) ON DELETE CASCADE,
  -- the workout whose feedback caused the adjustment
  source_workout_id UUID NOT NULL REFERENCES mesocycle_workouts(id) ON DELETE CASCADE,
  -- one adjustment per key and source workout: prevents duplicates when
  -- feedback is submitted more than once
  dedupe_key TEXT NOT NULL,
  muscle_group muscle_group NOT NULL,
  action volume_adjustment_action NOT NULL,
  -- the exercise row in the source workout the rule was about
  source_exercise_row_id UUID REFERENCES mesocycle_workout_exercises(id) ON DELETE SET NULL,
  -- the first changed row (same slot, next training week)
  target_exercise_row_id UUID REFERENCES mesocycle_workout_exercises(id) ON DELETE SET NULL,
  target_week_number INT,
  previous_sets INT,
  new_sets INT,
  reason_code TEXT NOT NULL,
  feedback_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  status volume_adjustment_status NOT NULL DEFAULT 'applied',
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  UNIQUE (source_workout_id, dedupe_key)
);

CREATE INDEX volume_adjustments_mesocycle_idx
  ON volume_adjustments (mesocycle_id, muscle_group, target_week_number);
CREATE INDEX volume_adjustments_target_row_idx
  ON volume_adjustments (target_exercise_row_id);
CREATE INDEX volume_adjustments_source_row_idx
  ON volume_adjustments (source_exercise_row_id);

ALTER TABLE volume_adjustments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "access own volume_adjustments" ON volume_adjustments
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM mesocycles
      WHERE mesocycles.id = volume_adjustments.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM mesocycles
      WHERE mesocycles.id = volume_adjustments.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );
