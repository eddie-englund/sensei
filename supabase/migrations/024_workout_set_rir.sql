-- reps in reserve recorded for a logged set; NULL means "not recorded"
ALTER TABLE workout_sets
  ADD COLUMN rir SMALLINT CHECK (rir BETWEEN 0 AND 10);
