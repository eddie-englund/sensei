-- Rep ranges in templates. A coach sets a rep range for an exercise in a
-- template. A user who starts a mesocycle from the template gets the range.

-- The range of the exercise in this template. NULL in the two columns: no
-- range, the global range of the user applies. All rows of one exercise in one
-- template hold the same range, like exercise_rep_guidelines holds one range
-- for each exercise of a mesocycle. The limits match exercise_rep_guidelines.
ALTER TABLE public.mesocycle_template_workout_exercises
  ADD COLUMN min_reps SMALLINT,
  ADD COLUMN max_reps SMALLINT,
  ADD CONSTRAINT mesocycle_template_workout_exercises_rep_range CHECK (
    (min_reps IS NULL AND max_reps IS NULL)
    OR (
      min_reps IS NOT NULL AND max_reps IS NOT NULL
      AND min_reps >= 1 AND max_reps >= min_reps AND max_reps <= 100
    )
  );

-- The publish function now also copies the rep ranges of the mesocycle
-- (exercise_rep_guidelines) into the template. The other steps are the same
-- as in 031. CREATE OR REPLACE keeps the grants of 031.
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

  IF NOT EXISTS (
    SELECT 1
    FROM public.mesocycle_workouts w
    JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
    WHERE w.mesocycle_week_id = v_first_week_id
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
    WHERE w.mesocycle_week_id = v_first_week_id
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
    AND w.mesocycle_week_id = v_first_week_id;

  INSERT INTO public.mesocycle_template_workout_exercises
    (mesocycle_template_workout_id, exercise_id, order_index, target_sets, superset_group,
     min_reps, max_reps)
  SELECT two.id, we.exercise_id, we.order_index, we.target_sets, we.superset_group,
    g.min_reps, g.max_reps
  FROM public.mesocycle_template_weeks tw
  JOIN public.mesocycle_template_workouts two ON two.mesocycle_template_week_id = tw.id
  JOIN public.mesocycle_workouts w
    ON w.mesocycle_week_id = v_first_week_id AND w.day_number = two.day_number
  JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
  LEFT JOIN public.exercise_rep_guidelines g
    ON g.mesocycle_id = p_mesocycle_id AND g.exercise_id = we.exercise_id
  WHERE tw.mesocycle_template_id = v_template_id;

  RETURN v_template_id;
END;
$$;
