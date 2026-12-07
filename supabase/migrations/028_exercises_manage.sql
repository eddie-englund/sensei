-- exercise library page: admins manage app-wide exercises (created_by null),
-- every user manages their own custom exercises. Non-admins keep read-only
-- access to app-wide exercises through the existing "select exercises" policy.

-- the old policy had no WITH CHECK, so an owner could flip is_custom to false.
-- Keep an updated custom exercise owned by the same user and marked custom.
DROP POLICY "update own exercises" ON exercises;

CREATE POLICY "update own exercises" ON exercises
  FOR UPDATE
  USING (created_by = (SELECT auth.uid()))
  WITH CHECK (created_by = (SELECT auth.uid()) AND is_custom = true);

DROP POLICY "delete own exercises" ON exercises;

CREATE POLICY "delete own exercises" ON exercises
  FOR DELETE USING (created_by = (SELECT auth.uid()));

-- admins edit app-wide exercises; the row must stay app-wide after the edit
CREATE POLICY "admins update app-wide exercises" ON exercises
  FOR UPDATE
  USING (
    created_by IS NULL
    AND EXISTS (SELECT 1 FROM profiles WHERE id = (SELECT auth.uid()) AND is_admin)
  )
  WITH CHECK (
    created_by IS NULL
    AND is_custom = false
    AND EXISTS (SELECT 1 FROM profiles WHERE id = (SELECT auth.uid()) AND is_admin)
  );

-- admins delete app-wide exercises. A delete of an exercise that a mesocycle or
-- template still uses fails on the foreign key (no ON DELETE rule), which the
-- app reports as "in use".
CREATE POLICY "admins delete app-wide exercises" ON exercises
  FOR DELETE USING (
    created_by IS NULL
    AND EXISTS (SELECT 1 FROM profiles WHERE id = (SELECT auth.uid()) AND is_admin)
  );

-- every policy on exercises filters on created_by
CREATE INDEX IF NOT EXISTS exercises_created_by_idx ON exercises (created_by);
