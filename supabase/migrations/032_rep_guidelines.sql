-- rep guidelines: the rep range the app recommends for a set.
-- A set below the range means "decrease the weight", a set above it "increase the weight".

-- one row per user: the global range, used when an exercise has no range of its own.
-- No row means the app defaults (5 to 20).
CREATE TABLE user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  min_reps SMALLINT NOT NULL DEFAULT 5,
  max_reps SMALLINT NOT NULL DEFAULT 20,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT user_settings_rep_range CHECK (min_reps >= 1 AND max_reps >= min_reps AND max_reps <= 100)
);

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "access own user_settings" ON user_settings
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- range for one exercise in one mesocycle; has priority over the global range.
-- Keyed like exercise_pinned_notes so it stays through every week of the mesocycle.
CREATE TABLE exercise_rep_guidelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mesocycle_id UUID NOT NULL REFERENCES mesocycles(id) ON DELETE CASCADE,
  exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  min_reps SMALLINT NOT NULL,
  max_reps SMALLINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  -- the unique index also serves the mesocycle_id FK lookups (leading column)
  UNIQUE (mesocycle_id, exercise_id),
  CONSTRAINT exercise_rep_guidelines_rep_range CHECK (min_reps >= 1 AND max_reps >= min_reps AND max_reps <= 100)
);

CREATE INDEX exercise_rep_guidelines_exercise_id_idx ON exercise_rep_guidelines (exercise_id);

ALTER TABLE exercise_rep_guidelines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "access own exercise_rep_guidelines" ON exercise_rep_guidelines
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM mesocycles
      WHERE mesocycles.id = exercise_rep_guidelines.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM mesocycles
      WHERE mesocycles.id = exercise_rep_guidelines.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );
