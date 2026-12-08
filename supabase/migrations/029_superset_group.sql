-- Supersets: exercises of one workout that share a superset_group number are
-- done in alternation with no rest between them (A set 1, B set 1, A set 2, ...).
-- NULL means the exercise is done alone. The number has meaning only inside
-- one workout. Each set is still logged on its own workout_sets row.
ALTER TABLE mesocycle_workout_exercises
  ADD COLUMN superset_group INT CHECK (superset_group IS NULL OR superset_group > 0);
