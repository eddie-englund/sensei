-- Insights: one row for each exercise, in each mesocycle week, in each calendar
-- week. The client adds these rows together to draw the week-to-week charts.
-- Only logged sets count. Skipped sets and open sets do not count.
--
-- The result is one JSONB array and not a set of rows, because the Data API
-- stops a set of rows at max_rows (1000). A long training history is larger.
--
-- SECURITY INVOKER: the row level security policies of the tables apply. The
-- filter on created_by is also there so the planner starts from the mesocycles
-- of the caller.
CREATE FUNCTION public.insights_weekly_exercise_stats(p_mesocycle_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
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
    WHERE m.created_by = (SELECT auth.uid())
      AND (p_mesocycle_id IS NULL OR m.id = p_mesocycle_id)
      AND s.completed_at IS NOT NULL
      AND s.skipped_at IS NULL
    GROUP BY
      m.id, m.name, wk.week_number, wk.is_deload,
      date_trunc('week', s.completed_at), e.id, e.name, e.muscle_group
  ) AS stats
$$;

-- Postgres lets every role run a new function. Only signed-in users need this one.
REVOKE EXECUTE ON FUNCTION public.insights_weekly_exercise_stats(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insights_weekly_exercise_stats(UUID) TO authenticated;

-- The foreign key had no index. The function and the row level security
-- policies of workout_sets both join on it.
CREATE INDEX IF NOT EXISTS mesocycle_workout_exercises_workout_id_idx
  ON public.mesocycle_workout_exercises (mesocycle_workout_id);
