-- Supersets in the editor of a live mesocycle or a template.
--
-- A new edit gives all supersets of one day:
--   {"op":"supersets","day":1,"groups":[[<exercise_id>,<exercise_id>],[…]]}
-- An exercise that is in no group is done alone. The rows of a group must be
-- adjacent: a copy in which they are not adjacent gets no superset for them.
-- A superset has no effect on logged sets, so the edit also applies to a row
-- with logged sets.
--
-- The functions below are the functions of migration 036 with this edit added.

-- Repairs the supersets of one day: a superset is a run of adjacent rows with
-- the same group. The runs get the numbers 1, 2, …. One row alone is no superset.
CREATE FUNCTION private.normalize_plan_supersets(p_rows private.plan_row[])
RETURNS private.plan_row[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_rows private.plan_row[] := coalesce(p_rows, '{}');
  v_row private.plan_row;
  v_position INT := 1;
  v_end INT;
  v_index INT;
  v_group INT := 0;
BEGIN
  WHILE v_position <= cardinality(v_rows) LOOP
    v_end := v_position;
    WHILE v_end < cardinality(v_rows)
      AND (v_rows[v_end + 1]).superset_group = (v_rows[v_position]).superset_group
    LOOP
      v_end := v_end + 1;
    END LOOP;
    IF v_end > v_position THEN
      v_group := v_group + 1;
    END IF;
    FOR v_index IN v_position..v_end LOOP
      v_row := v_rows[v_index];
      v_row.superset_group := CASE WHEN v_end > v_position THEN v_group END;
      v_rows[v_index] := v_row;
    END LOOP;
    v_position := v_end + 1;
  END LOOP;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION private.normalize_plan_supersets(private.plan_row[])
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.apply_day_edits(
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

      WHEN 'supersets' THEN
        -- Each row gets the number of its group in the list. NULL: in no group.
        SELECT array_agg(
          ROW(
            r.id, r.exercise_id, r.target_sets,
            (
              SELECT min(g.ordinality)::INT
              FROM jsonb_array_elements(v_edit -> 'groups') WITH ORDINALITY AS g
              WHERE g.value ? r.exercise_id::TEXT
            ),
            r.locked
          )::private.plan_row
          ORDER BY r.position
        )
        INTO v_sorted
        FROM unnest(o_rows) WITH ORDINALITY
          AS r(id, exercise_id, target_sets, superset_group, locked, position);
        v_sorted := private.normalize_plan_supersets(coalesce(v_sorted, '{}'));
        -- The same supersets with other group numbers are no change.
        IF v_sorted IS DISTINCT FROM private.normalize_plan_supersets(o_rows) THEN
          o_rows := v_sorted;
        END IF;

      ELSE
        RAISE EXCEPTION 'Unknown edit: %.', v_edit ->> 'op' USING ERRCODE = '22023';
    END CASE;

    IF v_reason IS NOT NULL THEN
      o_skipped := o_skipped || jsonb_build_object('edit', v_index, 'reason', v_reason);
    ELSIF o_rows IS DISTINCT FROM v_before THEN
      o_applied := o_applied || v_index;
    END IF;
  END LOOP;

  IF cardinality(o_applied) > 0 THEN
    o_rows := private.normalize_plan_supersets(o_rows);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.check_plan_edits(p_edits JSONB, p_owner_id UUID)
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
        WHEN 'supersets' THEN (e ->> 'day') IS NOT NULL
          AND jsonb_typeof(e -> 'groups') = 'array'
          AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(e -> 'groups') = 'array' THEN e -> 'groups' ELSE '[]' END
            ) AS g
            WHERE jsonb_typeof(g) <> 'array'
          )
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
