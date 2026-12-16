-- Change a mesocycle that people already use.
--
-- A person edits their own mesocycle. A coach can also push the same edits to
-- a template and to the mesocycles that people started from it. A completed
-- day never changes.

-- ---------------------------------------------------------------------------
-- 1. The link between a mesocycle and its template
-- ---------------------------------------------------------------------------

-- The template that this mesocycle belongs to: it was started from the
-- template, cloned from such a mesocycle, or published as the template.
-- NULL: no template, or the template was removed.
ALTER TABLE public.mesocycles
  ADD COLUMN template_id UUID REFERENCES public.mesocycle_templates(id) ON DELETE SET NULL;

CREATE INDEX mesocycles_template_id_idx
  ON public.mesocycles (template_id)
  WHERE template_id IS NOT NULL;

-- Backfill. The app did not record the template before. A mesocycle gets the
-- link only when its week 1 still has exactly the exercises of the template,
-- day by day and in the same order. If two templates match, the one with the
-- same name wins, then the newest one.
WITH mesocycle_plan AS (
  SELECT wk.mesocycle_id,
    string_agg(w.day_number || ':' || we.exercise_id, ',' ORDER BY w.day_number, we.order_index, we.id) AS plan
  FROM public.mesocycle_weeks wk
  JOIN public.mesocycle_workouts w ON w.mesocycle_week_id = wk.id
  JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
  WHERE wk.week_number = 1
  GROUP BY wk.mesocycle_id
),
template_plan AS (
  SELECT wk.mesocycle_template_id,
    string_agg(w.day_number || ':' || we.exercise_id, ',' ORDER BY w.day_number, we.order_index, we.id) AS plan
  FROM public.mesocycle_template_weeks wk
  JOIN public.mesocycle_template_workouts w ON w.mesocycle_template_week_id = wk.id
  JOIN public.mesocycle_template_workout_exercises we ON we.mesocycle_template_workout_id = w.id
  WHERE wk.week_number = 1
  GROUP BY wk.mesocycle_template_id
),
matches AS (
  SELECT DISTINCT ON (m.id) m.id AS mesocycle_id, t.id AS template_id
  FROM public.mesocycles m
  JOIN mesocycle_plan mp ON mp.mesocycle_id = m.id
  JOIN template_plan tp ON tp.plan = mp.plan
  JOIN public.mesocycle_templates t ON t.id = tp.mesocycle_template_id
  WHERE m.created_at >= t.created_at OR t.source_mesocycle_id = m.id
  ORDER BY m.id, (t.source_mesocycle_id IS NOT DISTINCT FROM m.id) DESC,
    (t.name = m.name) DESC, t.created_at DESC
)
UPDATE public.mesocycles m
SET template_id = matches.template_id
FROM matches
WHERE matches.mesocycle_id = m.id;

-- ---------------------------------------------------------------------------
-- 2. The note that tells a person what their coach changed
-- ---------------------------------------------------------------------------

CREATE TABLE public.mesocycle_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mesocycle_id UUID NOT NULL REFERENCES public.mesocycles(id) ON DELETE CASCADE,
  -- The edits that changed this mesocycle, with names, in the order of the push.
  changes JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  -- NULL: the person did not close the note yet.
  seen_at TIMESTAMP
);

CREATE INDEX mesocycle_updates_unseen_idx
  ON public.mesocycle_updates (mesocycle_id, created_at)
  WHERE seen_at IS NULL;
CREATE INDEX mesocycle_updates_mesocycle_id_idx ON public.mesocycle_updates (mesocycle_id);

ALTER TABLE public.mesocycle_updates ENABLE ROW LEVEL SECURITY;

-- Only push_plan_edits writes the notes. The owner reads them and closes them.
REVOKE ALL ON public.mesocycle_updates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mesocycle_updates TO authenticated;
GRANT UPDATE (seen_at) ON public.mesocycle_updates TO authenticated;

CREATE POLICY "select own mesocycle_updates" ON public.mesocycle_updates
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.mesocycles
      WHERE mesocycles.id = mesocycle_updates.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );

CREATE POLICY "close own mesocycle_updates" ON public.mesocycle_updates
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.mesocycles
      WHERE mesocycles.id = mesocycle_updates.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.mesocycles
      WHERE mesocycles.id = mesocycle_updates.mesocycle_id
        AND mesocycles.created_by = (SELECT auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Internal functions. The API does not expose the schema "private".
-- ---------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- One exercise row of one day, in a mesocycle or in a template.
CREATE TYPE private.plan_row AS (
  -- NULL: a new row
  id UUID,
  exercise_id UUID,
  target_sets INT,
  superset_group INT,
  -- The person logged or skipped a set of this row: an edit must not change it.
  locked BOOLEAN
);

-- True when all sets of the workout are logged or skipped, like
-- isWorkoutComplete in src/stores/workouts.ts. A deload week shows fewer sets
-- than the table holds: each muscle group gets 2 sets, shared between its
-- exercises. Keep the 2 equal to DELOAD_CONFIG.setsPerMuscleGroup in
-- src/utils/progression/deload.ts. A day with no logged set is never complete.
CREATE FUNCTION private.workout_is_complete(p_workout_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH slots AS (
    SELECT we.id, we.target_sets, wk.is_deload,
      row_number() OVER same_group AS position,
      count(*) OVER (PARTITION BY e.muscle_group) AS group_size
    FROM public.mesocycle_workout_exercises we
    JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id
    JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    JOIN public.exercises e ON e.id = we.exercise_id
    WHERE we.mesocycle_workout_id = p_workout_id
    WINDOW same_group AS (PARTITION BY e.muscle_group ORDER BY we.order_index, we.id)
  ),
  progress AS (
    SELECT
      CASE
        WHEN NOT is_deload THEN target_sets
        WHEN group_size = 1 THEN least(target_sets, 2)
        WHEN position <= 2 THEN 1
        ELSE 0
      END AS needed,
      (
        SELECT count(*) FROM public.workout_sets s
        WHERE s.mesocycle_workout_exercise_id = slots.id
          AND (s.completed_at IS NOT NULL OR s.skipped_at IS NOT NULL)
      ) AS done
    FROM slots
  )
  SELECT coalesce(bool_and(done >= needed) AND sum(done) > 0, false) FROM progress;
$$;

-- The array position of an exercise. An exercise can be on one day two times:
-- p_occurrence selects which one. NULL: not found.
CREATE FUNCTION private.find_plan_row(
  p_rows private.plan_row[],
  p_exercise_id UUID,
  p_occurrence INT DEFAULT 1
)
RETURNS INT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT r.position::INT
  FROM unnest(p_rows) WITH ORDINALITY
    AS r(id, exercise_id, target_sets, superset_group, locked, position)
  WHERE r.exercise_id = p_exercise_id
  ORDER BY r.position
  OFFSET greatest(coalesce(p_occurrence, 1), 1) - 1
  LIMIT 1;
$$;

-- Applies the edits of one day to the rows of that day. Changes no tables, so
-- mesocycles and templates use the same rules.
--
-- An edit is one of these objects. "day" is the day number.
--   {"op":"add","day":1,"exercise_id":…,"sets":3,"after":<exercise_id or null>}
--   {"op":"remove","day":1,"exercise_id":…,"occurrence":1}
--   {"op":"swap","day":1,"exercise_id":…,"new_exercise_id":…,"occurrence":1}
--   {"op":"sets","day":1,"exercise_id":…,"delta":1,"occurrence":1}
--   {"op":"order","day":1,"exercise_ids":[…]}
--   {"op":"rep_range","exercise_id":…,"min_reps":8,"max_reps":12}  (not here)
--
-- An edit that does not fit is skipped with a reason:
--   exists:  the exercise is already on that day
--   missing: the exercise is not on that day (the person swapped or removed it)
--   logged:  the person has logged sets of the exercise on that day
CREATE FUNCTION private.apply_day_edits(
  p_rows private.plan_row[],
  p_day INT,
  p_edits JSONB,
  OUT o_rows private.plan_row[],
  OUT o_applied INT[],
  OUT o_skipped JSONB
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_edit JSONB;
  v_index INT;
  v_exercise_id UUID;
  v_position INT;
  v_row private.plan_row;
  v_before private.plan_row[];
  v_sorted private.plan_row[];
  v_reason TEXT;
  v_anchor INT;
  v_group INT := 0;
  v_end INT;
BEGIN
  o_rows := coalesce(p_rows, '{}');
  o_applied := '{}';
  o_skipped := '[]'::jsonb;

  FOR v_edit, v_index IN
    SELECT e.value, (e.ordinality - 1)::INT
    FROM jsonb_array_elements(p_edits) WITH ORDINALITY AS e
    WHERE e.value ->> 'op' <> 'rep_range' AND (e.value ->> 'day')::INT = p_day
    ORDER BY e.ordinality
  LOOP
    v_reason := NULL;
    v_before := o_rows;
    v_exercise_id := (v_edit ->> 'exercise_id')::UUID;
    v_position := private.find_plan_row(o_rows, v_exercise_id, (v_edit ->> 'occurrence')::INT);

    CASE v_edit ->> 'op'
      WHEN 'add' THEN
        IF v_position IS NOT NULL THEN
          v_reason := 'exists';
        ELSE
          IF v_edit ->> 'after' IS NULL THEN
            v_anchor := 0;
          ELSE
            -- The exercise before it can be gone in this copy: add at the end.
            v_anchor := coalesce(
              private.find_plan_row(o_rows, (v_edit ->> 'after')::UUID),
              cardinality(o_rows)
            );
            -- Do not split a superset: go to its end.
            WHILE v_anchor > 0 AND v_anchor < cardinality(o_rows)
              AND (o_rows[v_anchor]).superset_group = (o_rows[v_anchor + 1]).superset_group
            LOOP
              v_anchor := v_anchor + 1;
            END LOOP;
          END IF;
          v_row := ROW(NULL, v_exercise_id, (v_edit ->> 'sets')::INT, NULL, false);
          o_rows := o_rows[1:v_anchor] || v_row || o_rows[v_anchor + 1:cardinality(o_rows)];
        END IF;

      WHEN 'remove' THEN
        IF v_position IS NULL THEN
          v_reason := 'missing';
        ELSIF (o_rows[v_position]).locked THEN
          v_reason := 'logged';
        ELSE
          o_rows := o_rows[1:v_position - 1] || o_rows[v_position + 1:cardinality(o_rows)];
        END IF;

      WHEN 'swap' THEN
        IF v_position IS NULL THEN
          v_reason := 'missing';
        ELSIF (o_rows[v_position]).locked THEN
          v_reason := 'logged';
        ELSIF private.find_plan_row(o_rows, (v_edit ->> 'new_exercise_id')::UUID) IS NOT NULL THEN
          v_reason := 'exists';
        ELSE
          v_row := o_rows[v_position];
          v_row.exercise_id := (v_edit ->> 'new_exercise_id')::UUID;
          o_rows[v_position] := v_row;
        END IF;

      WHEN 'sets' THEN
        IF v_position IS NULL THEN
          v_reason := 'missing';
        ELSIF (o_rows[v_position]).locked THEN
          v_reason := 'logged';
        ELSE
          v_row := o_rows[v_position];
          v_row.target_sets := least(20, greatest(1, v_row.target_sets + (v_edit ->> 'delta')::INT));
          o_rows[v_position] := v_row;
        END IF;

      WHEN 'order' THEN
        -- The exercises in the list get the order of the list. An exercise
        -- that is only in this copy stays after the same exercise as before.
        WITH listed AS (
          SELECT l.value::UUID AS exercise_id, l.ordinality AS list_position,
            row_number() OVER (PARTITION BY l.value ORDER BY l.ordinality) AS occurrence
          FROM jsonb_array_elements_text(v_edit -> 'exercise_ids') WITH ORDINALITY AS l
        ),
        present AS (
          SELECT r.position::INT AS position, r.exercise_id,
            row_number() OVER (PARTITION BY r.exercise_id ORDER BY r.position) AS occurrence
          FROM unnest(o_rows) WITH ORDINALITY
            AS r(id, exercise_id, target_sets, superset_group, locked, position)
        ),
        placed AS (
          SELECT p.position, l.list_position
          FROM present p
          LEFT JOIN listed l USING (exercise_id, occurrence)
        ),
        -- Each unlisted row takes the list position of the last listed row before it.
        anchored AS (
          SELECT position, list_position,
            count(list_position) OVER (ORDER BY position) AS run
          FROM placed
        )
        SELECT array_agg(o_rows[a.position] ORDER BY coalesce(h.list_position, 0), a.position)
        INTO v_sorted
        FROM anchored a
        LEFT JOIN anchored h ON h.run = a.run AND h.list_position IS NOT NULL;
        o_rows := coalesce(v_sorted, o_rows);

      ELSE
        RAISE EXCEPTION 'Unknown edit: %.', v_edit ->> 'op' USING ERRCODE = '22023';
    END CASE;

    IF v_reason IS NOT NULL THEN
      o_skipped := o_skipped || jsonb_build_object('edit', v_index, 'reason', v_reason);
    ELSIF o_rows IS DISTINCT FROM v_before THEN
      o_applied := o_applied || v_index;
    END IF;
  END LOOP;

  -- Repair the supersets: a superset is a run of adjacent rows. One row alone
  -- is no superset.
  IF cardinality(o_applied) > 0 THEN
    v_position := 1;
    WHILE v_position <= cardinality(o_rows) LOOP
      v_end := v_position;
      WHILE v_end < cardinality(o_rows)
        AND (o_rows[v_end + 1]).superset_group = (o_rows[v_position]).superset_group
      LOOP
        v_end := v_end + 1;
      END LOOP;
      IF v_end > v_position THEN
        v_group := v_group + 1;
      END IF;
      FOR v_anchor IN v_position..v_end LOOP
        v_row := o_rows[v_anchor];
        v_row.superset_group := CASE WHEN v_end > v_position THEN v_group END;
        o_rows[v_anchor] := v_row;
      END LOOP;
      v_position := v_end + 1;
    END LOOP;
  END IF;
END;
$$;

-- Refuses a list of edits that is not valid, with a clear message.
-- p_owner_id: the person whose custom exercises are permitted. NULL: only
-- app-wide exercises, because other people cannot read custom exercises.
CREATE FUNCTION private.check_plan_edits(p_edits JSONB, p_owner_id UUID)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_names TEXT;
BEGIN
  IF jsonb_typeof(p_edits) IS DISTINCT FROM 'array' OR jsonb_array_length(p_edits) = 0 THEN
    RAISE EXCEPTION 'There are no changes to save.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_edits) > 200 THEN
    RAISE EXCEPTION 'There are too many changes. Save them in smaller steps.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_edits) AS e
    WHERE NOT coalesce(
      CASE e ->> 'op'
        WHEN 'add' THEN (e ->> 'day') IS NOT NULL AND (e ->> 'exercise_id') IS NOT NULL
          AND (e ->> 'sets')::INT BETWEEN 1 AND 20
        WHEN 'remove' THEN (e ->> 'day') IS NOT NULL AND (e ->> 'exercise_id') IS NOT NULL
        WHEN 'swap' THEN (e ->> 'day') IS NOT NULL AND (e ->> 'exercise_id') IS NOT NULL
          AND (e ->> 'new_exercise_id') IS NOT NULL
        WHEN 'sets' THEN (e ->> 'day') IS NOT NULL AND (e ->> 'exercise_id') IS NOT NULL
          AND (e ->> 'delta')::INT BETWEEN -19 AND 19
        WHEN 'order' THEN (e ->> 'day') IS NOT NULL
          AND jsonb_typeof(e -> 'exercise_ids') = 'array'
        WHEN 'rep_range' THEN (e ->> 'exercise_id') IS NOT NULL
          AND ((e ->> 'min_reps') IS NULL) = ((e ->> 'max_reps') IS NULL)
      END,
      false
    )
  ) THEN
    RAISE EXCEPTION 'One of the changes is not valid.' USING ERRCODE = '22023';
  END IF;

  SELECT string_agg(DISTINCT ex.name, ', ') INTO v_names
  FROM jsonb_array_elements(p_edits) AS e
  JOIN public.exercises ex
    ON ex.id = (CASE e ->> 'op'
      WHEN 'add' THEN e ->> 'exercise_id'
      WHEN 'swap' THEN e ->> 'new_exercise_id'
    END)::UUID
  WHERE ex.created_by IS NOT NULL AND ex.created_by IS DISTINCT FROM p_owner_id;

  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION
      'Other people cannot use your custom exercises. Replace these exercises first: %.', v_names
      USING ERRCODE = '22023';
  END IF;
END;
$$;

-- Applies edits to the open days of one mesocycle and returns what happened:
--   {"days":[{"week":1,"day":1,"state":"completed|changed|kept|same"}],
--    "applied":[<edit index>], "skipped":[{"edit","reason","week","day"}]}
-- "kept": the edits did not change the day, because sets are logged.
--
-- p_workout_id: start at this workout instead of at week 1. The owner edits
-- this workout on purpose, so it can change when it has logged sets.
-- p_only_workout: do not change the later weeks.
--
-- The caller must check the permissions.
CREATE FUNCTION private.apply_edits_to_mesocycle(
  p_mesocycle_id UUID,
  p_edits JSONB,
  p_workout_id UUID DEFAULT NULL,
  p_only_workout BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_workout RECORD;
  v_rows private.plan_row[];
  v_result RECORD;
  v_first_week INT := 0;
  v_state TEXT;
  v_days JSONB := '[]';
  v_applied INT[] := '{}';
  v_skipped JSONB := '[]';
  v_swapped UUID[];
  v_edit JSONB;
  v_index INT;
BEGIN
  -- Two edits of one mesocycle at the same time run one after the other.
  PERFORM 1 FROM public.mesocycles WHERE id = p_mesocycle_id FOR UPDATE;

  IF p_workout_id IS NOT NULL THEN
    SELECT wk.week_number INTO v_first_week
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    WHERE w.id = p_workout_id AND wk.mesocycle_id = p_mesocycle_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Workout not found.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  FOR v_workout IN
    SELECT w.id, w.day_number, wk.week_number
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    WHERE wk.mesocycle_id = p_mesocycle_id
      AND wk.week_number >= v_first_week
      AND (NOT p_only_workout OR w.id = p_workout_id)
    ORDER BY wk.week_number, w.day_number
  LOOP
    -- A set cannot be logged for these rows until this transaction ends.
    PERFORM 1 FROM public.mesocycle_workout_exercises
    WHERE mesocycle_workout_id = v_workout.id
    ORDER BY id
    FOR UPDATE;

    IF v_workout.id IS DISTINCT FROM p_workout_id
      AND private.workout_is_complete(v_workout.id)
    THEN
      v_days := v_days || jsonb_build_object(
        'week', v_workout.week_number, 'day', v_workout.day_number, 'state', 'completed');
      CONTINUE;
    END IF;

    SELECT coalesce(array_agg(
      ROW(
        we.id, we.exercise_id, we.target_sets, we.superset_group,
        v_workout.id IS DISTINCT FROM p_workout_id AND EXISTS (
          SELECT 1 FROM public.workout_sets s
          WHERE s.mesocycle_workout_exercise_id = we.id
            AND (s.completed_at IS NOT NULL OR s.skipped_at IS NOT NULL)
        )
      )::private.plan_row
      ORDER BY we.order_index, we.id
    ), '{}')
    INTO v_rows
    FROM public.mesocycle_workout_exercises we
    WHERE we.mesocycle_workout_id = v_workout.id;

    SELECT * INTO v_result
    FROM private.apply_day_edits(v_rows, v_workout.day_number, p_edits);

    v_applied := v_applied || v_result.o_applied;
    SELECT v_skipped || coalesce(jsonb_agg(
      s || jsonb_build_object('week', v_workout.week_number, 'day', v_workout.day_number)
    ), '[]')
    INTO v_skipped
    FROM jsonb_array_elements(v_result.o_skipped) AS s;

    IF cardinality(v_result.o_applied) > 0 THEN
      v_state := 'changed';

      DELETE FROM public.mesocycle_workout_exercises we
      WHERE we.mesocycle_workout_id = v_workout.id
        AND we.id NOT IN (
          SELECT r.id FROM unnest(v_result.o_rows) AS r WHERE r.id IS NOT NULL
        );

      -- The sets and the joint pain of a swapped row are about the old exercise.
      SELECT coalesce(array_agg(r.id), '{}') INTO v_swapped
      FROM unnest(v_result.o_rows) AS r
      JOIN public.mesocycle_workout_exercises we ON we.id = r.id
      WHERE we.exercise_id <> r.exercise_id;

      DELETE FROM public.workout_sets WHERE mesocycle_workout_exercise_id = ANY (v_swapped);
      DELETE FROM public.exercise_feedback WHERE mesocycle_workout_exercise_id = ANY (v_swapped);
      UPDATE public.volume_adjustments
      SET status = 'modified', updated_at = now()
      WHERE target_exercise_row_id = ANY (v_swapped)
        AND status = 'applied'
        AND action IN ('add_set', 'remove_set');

      UPDATE public.mesocycle_workout_exercises we
      SET exercise_id = r.exercise_id,
        target_sets = r.target_sets,
        superset_group = r.superset_group,
        order_index = r.position - 1
      FROM unnest(v_result.o_rows) WITH ORDINALITY
        AS r(id, exercise_id, target_sets, superset_group, locked, position)
      WHERE we.id = r.id
        AND (we.exercise_id, we.target_sets, we.superset_group, we.order_index)
          IS DISTINCT FROM (r.exercise_id, r.target_sets, r.superset_group, r.position - 1);

      INSERT INTO public.mesocycle_workout_exercises
        (mesocycle_workout_id, exercise_id, order_index, target_sets, superset_group)
      SELECT v_workout.id, r.exercise_id, r.position - 1, r.target_sets, r.superset_group
      FROM unnest(v_result.o_rows) WITH ORDINALITY
        AS r(id, exercise_id, target_sets, superset_group, locked, position)
      WHERE r.id IS NULL;

      -- A set that was typed but not logged can be above the new set count.
      DELETE FROM public.workout_sets s
      USING public.mesocycle_workout_exercises we
      WHERE we.id = s.mesocycle_workout_exercise_id
        AND we.mesocycle_workout_id = v_workout.id
        AND s.set_number > we.target_sets
        AND s.completed_at IS NULL AND s.skipped_at IS NULL;
    ELSIF v_result.o_skipped @> '[{"reason":"logged"}]' THEN
      v_state := 'kept';
    ELSE
      v_state := 'same';
    END IF;

    v_days := v_days || jsonb_build_object(
      'week', v_workout.week_number, 'day', v_workout.day_number, 'state', v_state);
  END LOOP;

  -- A rep range is for one exercise in the full mesocycle.
  FOR v_edit, v_index IN
    SELECT e.value, (e.ordinality - 1)::INT
    FROM jsonb_array_elements(p_edits) WITH ORDINALITY AS e
    WHERE e.value ->> 'op' = 'rep_range'
    ORDER BY e.ordinality
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.mesocycle_workout_exercises we
      JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id
      JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
      WHERE wk.mesocycle_id = p_mesocycle_id
        AND we.exercise_id = (v_edit ->> 'exercise_id')::UUID
    ) THEN
      v_skipped := v_skipped || jsonb_build_object('edit', v_index, 'reason', 'missing');
      CONTINUE;
    END IF;

    IF v_edit ->> 'min_reps' IS NULL THEN
      DELETE FROM public.exercise_rep_guidelines
      WHERE mesocycle_id = p_mesocycle_id
        AND exercise_id = (v_edit ->> 'exercise_id')::UUID;
    ELSE
      INSERT INTO public.exercise_rep_guidelines (mesocycle_id, exercise_id, min_reps, max_reps)
      VALUES (
        p_mesocycle_id, (v_edit ->> 'exercise_id')::UUID,
        (v_edit ->> 'min_reps')::SMALLINT, (v_edit ->> 'max_reps')::SMALLINT
      )
      ON CONFLICT (mesocycle_id, exercise_id)
      DO UPDATE SET min_reps = excluded.min_reps, max_reps = excluded.max_reps;
    END IF;
    v_applied := v_applied || v_index;
  END LOOP;

  RETURN jsonb_build_object(
    'days', v_days,
    'applied', (
      SELECT coalesce(jsonb_agg(DISTINCT a ORDER BY a), '[]') FROM unnest(v_applied) AS a
    ),
    'skipped', v_skipped
  );
END;
$$;

-- Applies edits to all weeks of one template. Returns the number of changed
-- days. The caller must check the permissions.
CREATE FUNCTION private.apply_edits_to_template(p_template_id UUID, p_edits JSONB)
RETURNS INT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_workout RECORD;
  v_rows private.plan_row[];
  v_result RECORD;
  v_changed INT := 0;
  v_edit JSONB;
BEGIN
  PERFORM 1 FROM public.mesocycle_templates WHERE id = p_template_id FOR UPDATE;

  FOR v_workout IN
    SELECT w.id, w.day_number
    FROM public.mesocycle_template_workouts w
    JOIN public.mesocycle_template_weeks wk ON wk.id = w.mesocycle_template_week_id
    WHERE wk.mesocycle_template_id = p_template_id
    ORDER BY wk.week_number, w.day_number
  LOOP
    SELECT coalesce(array_agg(
      ROW(we.id, we.exercise_id, we.target_sets, we.superset_group, false)::private.plan_row
      ORDER BY we.order_index, we.id
    ), '{}')
    INTO v_rows
    FROM public.mesocycle_template_workout_exercises we
    WHERE we.mesocycle_template_workout_id = v_workout.id;

    SELECT * INTO v_result
    FROM private.apply_day_edits(v_rows, v_workout.day_number, p_edits);
    CONTINUE WHEN cardinality(v_result.o_applied) = 0;
    v_changed := v_changed + 1;

    DELETE FROM public.mesocycle_template_workout_exercises we
    WHERE we.mesocycle_template_workout_id = v_workout.id
      AND we.id NOT IN (SELECT r.id FROM unnest(v_result.o_rows) AS r WHERE r.id IS NOT NULL);

    UPDATE public.mesocycle_template_workout_exercises we
    SET
      -- The rep range of a swapped row is about the old exercise.
      min_reps = CASE WHEN we.exercise_id = r.exercise_id THEN we.min_reps END,
      max_reps = CASE WHEN we.exercise_id = r.exercise_id THEN we.max_reps END,
      exercise_id = r.exercise_id,
      target_sets = r.target_sets,
      superset_group = r.superset_group,
      order_index = r.position - 1
    FROM unnest(v_result.o_rows) WITH ORDINALITY
      AS r(id, exercise_id, target_sets, superset_group, locked, position)
    WHERE we.id = r.id;

    INSERT INTO public.mesocycle_template_workout_exercises
      (mesocycle_template_workout_id, exercise_id, order_index, target_sets, superset_group)
    SELECT v_workout.id, r.exercise_id, r.position - 1, r.target_sets, r.superset_group
    FROM unnest(v_result.o_rows) WITH ORDINALITY
      AS r(id, exercise_id, target_sets, superset_group, locked, position)
    WHERE r.id IS NULL;
  END LOOP;

  -- All rows of one exercise in one template hold the same range (034).
  UPDATE public.mesocycle_template_workout_exercises we
  SET min_reps = known.min_reps, max_reps = known.max_reps
  FROM public.mesocycle_template_workouts w
  JOIN public.mesocycle_template_weeks wk ON wk.id = w.mesocycle_template_week_id
  CROSS JOIN (
    SELECT DISTINCT ON (we2.exercise_id) we2.exercise_id, we2.min_reps, we2.max_reps
    FROM public.mesocycle_template_workout_exercises we2
    JOIN public.mesocycle_template_workouts w2 ON w2.id = we2.mesocycle_template_workout_id
    JOIN public.mesocycle_template_weeks wk2 ON wk2.id = w2.mesocycle_template_week_id
    WHERE wk2.mesocycle_template_id = p_template_id AND we2.min_reps IS NOT NULL
    ORDER BY we2.exercise_id, we2.id
  ) AS known
  WHERE w.id = we.mesocycle_template_workout_id
    AND wk.mesocycle_template_id = p_template_id
    AND known.exercise_id = we.exercise_id
    AND we.min_reps IS NULL;

  FOR v_edit IN
    SELECT e.value FROM jsonb_array_elements(p_edits) WITH ORDINALITY AS e
    WHERE e.value ->> 'op' = 'rep_range'
    ORDER BY e.ordinality
  LOOP
    UPDATE public.mesocycle_template_workout_exercises we
    SET min_reps = (v_edit ->> 'min_reps')::SMALLINT,
      max_reps = (v_edit ->> 'max_reps')::SMALLINT
    FROM public.mesocycle_template_workouts w
    JOIN public.mesocycle_template_weeks wk ON wk.id = w.mesocycle_template_week_id
    WHERE w.id = we.mesocycle_template_workout_id
      AND wk.mesocycle_template_id = p_template_id
      AND we.exercise_id = (v_edit ->> 'exercise_id')::UUID;
  END LOOP;

  RETURN v_changed;
END;
$$;

-- Stops the call when the signed-in user is not the coach who made the template.
CREATE FUNCTION private.require_template_coach(p_template_id UUID)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.mesocycle_templates t
    JOIN public.profiles p ON p.id = t.created_by
    WHERE t.id = p_template_id
      AND t.created_by = (SELECT auth.uid())
      AND p.is_admin
  ) THEN
    RAISE EXCEPTION 'Only the coach who made this template can do this.' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The functions that the app calls
-- ---------------------------------------------------------------------------

-- A person changes their own mesocycle. With p_workout_id, the change starts
-- at that workout: p_scope 'workout' changes only that workout, and
-- 'workout_and_later' also the open days of the later weeks.
--
-- SECURITY DEFINER: the app has no access to the schema "private". The check
-- of the owner below replaces the row level security policies.
CREATE FUNCTION public.edit_mesocycle(
  p_mesocycle_id UUID,
  p_edits JSONB,
  p_workout_id UUID DEFAULT NULL,
  p_scope TEXT DEFAULT 'workout_and_later'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.mesocycles WHERE id = p_mesocycle_id AND created_by = v_user_id
  ) THEN
    RAISE EXCEPTION 'Mesocycle not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_scope NOT IN ('workout', 'workout_and_later') THEN
    RAISE EXCEPTION 'Unknown scope: %.', p_scope USING ERRCODE = '22023';
  END IF;

  PERFORM private.check_plan_edits(p_edits, v_user_id);
  RETURN private.apply_edits_to_mesocycle(
    p_mesocycle_id, p_edits, p_workout_id, p_workout_id IS NOT NULL AND p_scope = 'workout'
  );
END;
$$;

-- The people who use a template, for the coach who made it.
-- SECURITY DEFINER: the mesocycles and the email addresses of other people are
-- not readable for the app. The function gives only these columns.
CREATE FUNCTION public.list_template_holders(p_template_id UUID)
RETURNS TABLE (
  mesocycle_id UUID,
  mesocycle_name TEXT,
  email TEXT,
  is_me BOOLEAN,
  is_active BOOLEAN,
  started_at TIMESTAMP,
  days_completed INT,
  days_total INT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_template_coach(p_template_id);

  RETURN QUERY
  SELECT m.id, m.name::TEXT, u.email::TEXT, m.created_by = (SELECT auth.uid()), m.is_active,
    m.created_at, days.completed, days.total
  FROM public.mesocycles m
  JOIN auth.users u ON u.id = m.created_by
  CROSS JOIN LATERAL (
    SELECT count(*)::INT AS total,
      (count(*) FILTER (WHERE private.workout_is_complete(w.id)))::INT AS completed
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    WHERE wk.mesocycle_id = m.id
  ) AS days
  WHERE m.template_id = p_template_id
  ORDER BY m.is_active DESC, u.email, m.created_at DESC;
END;
$$;

-- A coach sends edits to the template and to active mesocycles that belong to
-- it. With p_preview, the function returns the same result but changes nothing.
--   {"template_days": <number of changed days>,
--    "people": [{"mesocycle_id":…, "days":[…], "applied":[…], "skipped":[…]}]}
--
-- One call is one transaction: a failure changes nothing for anyone.
-- SECURITY DEFINER: the coach has no access to the mesocycles of other people.
CREATE FUNCTION public.push_plan_edits(
  p_template_id UUID,
  p_edits JSONB,
  p_include_template BOOLEAN DEFAULT false,
  p_mesocycle_ids UUID[] DEFAULT '{}',
  p_preview BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_mesocycle RECORD;
  v_found INT := 0;
  v_one JSONB;
  v_people JSONB := '[]';
  v_template_days INT := 0;
BEGIN
  PERFORM private.require_template_coach(p_template_id);
  PERFORM private.check_plan_edits(p_edits, NULL);

  BEGIN
    IF p_include_template THEN
      v_template_days := private.apply_edits_to_template(p_template_id, p_edits);
    END IF;

    FOR v_mesocycle IN
      SELECT m.id, m.created_by
      FROM public.mesocycles m
      WHERE m.id = ANY (p_mesocycle_ids)
        AND m.template_id = p_template_id
        AND m.is_active
      ORDER BY m.id
    LOOP
      v_found := v_found + 1;
      v_one := private.apply_edits_to_mesocycle(v_mesocycle.id, p_edits);
      v_people := v_people || (v_one || jsonb_build_object('mesocycle_id', v_mesocycle.id));

      -- Tell the person what changed. The coach knows it already.
      IF v_mesocycle.created_by <> v_user_id AND jsonb_array_length(v_one -> 'applied') > 0 THEN
        INSERT INTO public.mesocycle_updates (mesocycle_id, changes)
        SELECT v_mesocycle.id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'op', e.value ->> 'op',
          'day', (e.value ->> 'day')::INT,
          'day_name', (
            SELECT w.name FROM public.mesocycle_workouts w
            JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
            WHERE wk.mesocycle_id = v_mesocycle.id
              AND w.day_number = (e.value ->> 'day')::INT
            ORDER BY wk.week_number DESC
            LIMIT 1
          ),
          'exercise', (
            SELECT name FROM public.exercises WHERE id = (e.value ->> 'exercise_id')::UUID
          ),
          'new_exercise', (
            SELECT name FROM public.exercises WHERE id = (e.value ->> 'new_exercise_id')::UUID
          ),
          'sets', (e.value ->> 'sets')::INT,
          'delta', (e.value ->> 'delta')::INT,
          'min_reps', (e.value ->> 'min_reps')::INT,
          'max_reps', (e.value ->> 'max_reps')::INT
        )) ORDER BY e.ordinality)
        FROM jsonb_array_elements(p_edits) WITH ORDINALITY AS e
        WHERE v_one -> 'applied' @> to_jsonb(e.ordinality - 1);
      END IF;
    END LOOP;

    IF v_found <> (SELECT count(DISTINCT id) FROM unnest(p_mesocycle_ids) AS id) THEN
      RAISE EXCEPTION 'One of these people does not use this template now. Open the list again.'
        USING ERRCODE = 'P0002';
    END IF;

    -- The error cancels all changes of this block. The variables keep their values.
    IF p_preview THEN
      RAISE EXCEPTION 'preview' USING ERRCODE = 'PV001';
    END IF;
  EXCEPTION
    WHEN SQLSTATE 'PV001' THEN NULL;
  END;

  RETURN jsonb_build_object('template_days', v_template_days, 'people', v_people);
END;
$$;

-- Postgres lets every role run a new function. Only signed-in users need these.
REVOKE EXECUTE ON FUNCTION public.edit_mesocycle(UUID, JSONB, UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.list_template_holders(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.push_plan_edits(UUID, JSONB, BOOLEAN, UUID[], BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_mesocycle(UUID, JSONB, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_template_holders(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_plan_edits(UUID, JSONB, BOOLEAN, UUID[], BOOLEAN)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Publish the newest exercise list
-- ---------------------------------------------------------------------------

-- The other steps are the same as in 034. The exercises now come from the last
-- week: an edit does not change completed days, so week 1 can be out of date.
-- CREATE OR REPLACE keeps the grants of 031.
CREATE OR REPLACE FUNCTION public.publish_mesocycle_as_template(
  p_mesocycle_id UUID,
  p_name TEXT,
  p_description TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_name TEXT := btrim(coalesce(p_name, ''));
  v_description TEXT := nullif(btrim(coalesce(p_description, '')), '');
  v_first_week_id UUID;
  v_last_week_id UUID;
  v_custom_exercises TEXT;
  v_template_id UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_user_id AND is_admin
  ) THEN
    RAISE EXCEPTION 'Only a coach can publish a template.' USING ERRCODE = '42501';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Give the template a name.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_name) > 128 THEN
    RAISE EXCEPTION 'The template name is too long. Use 128 characters or fewer.'
      USING ERRCODE = '22023';
  END IF;
  IF char_length(v_description) > 256 THEN
    RAISE EXCEPTION 'The description is too long. Use 256 characters or fewer.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.mesocycles
    WHERE id = p_mesocycle_id AND created_by = v_user_id
  ) THEN
    RAISE EXCEPTION 'Mesocycle not found.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.mesocycle_templates WHERE source_mesocycle_id = p_mesocycle_id
  ) THEN
    RAISE EXCEPTION 'This mesocycle is already published as a template.'
      USING ERRCODE = '23505';
  END IF;

  SELECT id INTO v_first_week_id
  FROM public.mesocycle_weeks
  WHERE mesocycle_id = p_mesocycle_id
  ORDER BY week_number
  LIMIT 1;

  SELECT id INTO v_last_week_id
  FROM public.mesocycle_weeks
  WHERE mesocycle_id = p_mesocycle_id
  ORDER BY week_number DESC
  LIMIT 1;

  IF NOT EXISTS (
    SELECT 1
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
    WHERE w.mesocycle_week_id = v_last_week_id
  ) THEN
    RAISE EXCEPTION 'This mesocycle has no exercises to publish.' USING ERRCODE = '22023';
  END IF;

  -- Other users cannot read the custom exercises of the coach, so a template
  -- must use only app-wide exercises.
  SELECT string_agg(custom.name, ', ' ORDER BY custom.name) INTO v_custom_exercises
  FROM (
    SELECT DISTINCT e.name
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
    JOIN public.exercises e ON e.id = we.exercise_id
    WHERE w.mesocycle_week_id = v_last_week_id
      AND e.created_by IS NOT NULL
  ) AS custom;

  IF v_custom_exercises IS NOT NULL THEN
    RAISE EXCEPTION
      'A template can use only app-wide exercises. Replace these custom exercises first: %.',
      v_custom_exercises
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.mesocycle_templates (name, description, created_by, source_mesocycle_id)
  VALUES (v_name, v_description, v_user_id, p_mesocycle_id)
  RETURNING id INTO v_template_id;

  INSERT INTO public.mesocycle_template_weeks (mesocycle_template_id, week_number, is_deload)
  SELECT v_template_id, wk.week_number, wk.is_deload
  FROM public.mesocycle_weeks wk
  WHERE wk.mesocycle_id = p_mesocycle_id;

  INSERT INTO public.mesocycle_template_workouts (mesocycle_template_week_id, day_number, name)
  SELECT tw.id, w.day_number, w.name
  FROM public.mesocycle_template_weeks tw
  CROSS JOIN public.mesocycle_workouts w
  WHERE tw.mesocycle_template_id = v_template_id
    AND w.mesocycle_week_id = v_last_week_id;

  INSERT INTO public.mesocycle_template_workout_exercises
    (mesocycle_template_workout_id, exercise_id, order_index, target_sets, superset_group,
     min_reps, max_reps)
  SELECT two.id, we.exercise_id, we.order_index,
    -- The set counts of week 1: the later weeks hold the progression of the coach.
    coalesce((
      SELECT first_we.target_sets
      FROM public.mesocycle_workouts first_w
      JOIN public.mesocycle_workout_exercises first_we ON first_we.mesocycle_workout_id = first_w.id
      WHERE first_w.mesocycle_week_id = v_first_week_id
        AND first_w.day_number = w.day_number
        AND first_we.exercise_id = we.exercise_id
      ORDER BY first_we.order_index
      LIMIT 1
    ), we.target_sets),
    we.superset_group,
    g.min_reps, g.max_reps
  FROM public.mesocycle_template_weeks tw
  JOIN public.mesocycle_template_workouts two ON two.mesocycle_template_week_id = tw.id
  JOIN public.mesocycle_workouts w
    ON w.mesocycle_week_id = v_last_week_id AND w.day_number = two.day_number
  JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
  LEFT JOIN public.exercise_rep_guidelines g
    ON g.mesocycle_id = p_mesocycle_id AND g.exercise_id = we.exercise_id
  WHERE tw.mesocycle_template_id = v_template_id;

  -- The coach can push later edits from this mesocycle to the template.
  UPDATE public.mesocycles SET template_id = v_template_id WHERE id = p_mesocycle_id;

  RETURN v_template_id;
END;
$$;
