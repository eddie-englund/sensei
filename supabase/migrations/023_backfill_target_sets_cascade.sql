-- Backfill target_sets so a later week never falls below the highest count
-- reached in an earlier week at the same exercise slot. This repairs data
-- created before addSet/removeSet started cascading set-count changes
-- forward to following weeks.
--
-- Deload weeks are excluded on both sides of the comparison: their lower
-- volume is intentional, so they are never bumped up, and they never reset
-- the running max carried into the week after them.
WITH slot_weeks AS (
  SELECT
    mwe.id,
    mwe.target_sets,
    mw.day_number,
    mwe.order_index,
    mwk.mesocycle_id,
    mwk.week_number
  FROM mesocycle_workout_exercises mwe
  JOIN mesocycle_workouts mw ON mw.id = mwe.mesocycle_workout_id
  JOIN mesocycle_weeks mwk ON mwk.id = mw.mesocycle_week_id
  WHERE mwk.is_deload = false
),
running_max AS (
  SELECT
    id,
    target_sets,
    MAX(target_sets) OVER (
      PARTITION BY mesocycle_id, day_number, order_index
      ORDER BY week_number
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS carried_target_sets
  FROM slot_weeks
)
UPDATE mesocycle_workout_exercises AS mwe
SET target_sets = running_max.carried_target_sets
FROM running_max
WHERE mwe.id = running_max.id
  AND mwe.target_sets < running_max.carried_target_sets;
