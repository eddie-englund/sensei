-- Insights: make insights_weekly_exercise_stats faster.
--
-- The function was SECURITY INVOKER. Then the row level security policy of each
-- table in the join runs for each row. The policy of workout_sets alone is a
-- join through four tables. Thus the time increased with the number of logged
-- sets of all users, and the insights page was slow.
--
-- The function is now SECURITY DEFINER. Row level security does not apply in
-- the function. The filter on created_by is the access control: the function
-- reads only the mesocycles of the caller. Do not remove that filter.
-- A caller with no session has no auth.uid(), and gets no rows.
--
-- The filter on e.created_by is the SELECT policy of exercises. Without it, a
-- user who puts the custom exercise of another user in their own mesocycle
-- could read the name of that exercise.
--
-- CREATE OR REPLACE keeps the privileges from migration 030: only the
-- authenticated role can run the function.
CREATE OR REPLACE FUNCTION public.insights_weekly_exercise_stats(p_mesocycle_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    jsonb_agg(
      to_jsonb(stats)
      ORDER BY stats.week_start, stats.mesocycle_id, stats.week_number, stats.exercise_name
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      m.id AS mesocycle_id,
      m.name AS mesocycle_name,
      wk.week_number,
      wk.is_deload,
      date_trunc('week', s.completed_at)::date AS week_start,
      e.id AS exercise_id,
      e.name AS exercise_name,
      e.muscle_group,
      count(*)::int AS sets,
      coalesce(sum(s.reps), 0)::int AS reps,
      coalesce(sum(s.weight * s.reps), 0)::float8 AS volume,
      max(s.weight)::float8 AS top_weight,
      max(s.reps) AS top_reps,
      -- Estimated one-rep max (Epley). One rep is the weight itself.
      max(
        CASE
          WHEN s.weight > 0 AND s.reps = 1 THEN s.weight
          WHEN s.weight > 0 AND s.reps > 1 THEN s.weight * (1 + s.reps / 30.0)
        END
      )::float8 AS best_e1rm
    FROM public.mesocycles m
    JOIN public.mesocycle_weeks wk ON wk.mesocycle_id = m.id
    JOIN public.mesocycle_workouts w ON w.mesocycle_week_id = wk.id
    JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
    JOIN public.exercises e ON e.id = we.exercise_id
    JOIN public.workout_sets s ON s.mesocycle_workout_exercise_id = we.id
    -- Access control. This function does not use row level security.
    WHERE m.created_by = (SELECT auth.uid())
      AND (e.created_by IS NULL OR e.created_by = (SELECT auth.uid()))
      AND (p_mesocycle_id IS NULL OR m.id = p_mesocycle_id)
      AND s.completed_at IS NOT NULL
      AND s.skipped_at IS NULL
    GROUP BY
      m.id, m.name, wk.week_number, wk.is_deload,
      date_trunc('week', s.completed_at), e.id, e.name, e.muscle_group
  ) AS stats
$$;

-- The function starts from the mesocycles of the caller. The only index on
-- created_by was partial (active mesocycles only).
CREATE INDEX IF NOT EXISTS mesocycles_created_by_idx ON public.mesocycles (created_by);
