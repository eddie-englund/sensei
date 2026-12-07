-- muscle groups an exercise trains indirectly. Each set counts as a fraction
-- of a set (configured in the app) toward the weekly volume of these groups.
ALTER TABLE exercises
  ADD COLUMN secondary_muscle_groups muscle_group[] NOT NULL DEFAULT '{}';

UPDATE exercises AS e
SET secondary_muscle_groups = v.secondary::muscle_group[]
FROM (VALUES
  ('Barbell Bench Press', '{triceps,shoulders}'),
  ('Incline Dumbbell Press', '{shoulders,triceps}'),
  ('Overhead Press', '{triceps}'),
  ('Barbell Row', '{biceps}'),
  ('Lat Pulldown', '{biceps}'),
  ('Seated Cable Row', '{biceps}'),
  ('Pull-Up', '{biceps}'),
  ('Barbell Curl', '{forearms}'),
  ('Back Squat', '{glutes}'),
  ('Leg Press', '{glutes}'),
  ('Romanian Deadlift', '{glutes}'),
  ('Hip Thrust', '{hamstrings}')
) AS v(name, secondary)
WHERE e.name = v.name
  AND e.created_by IS NULL;
