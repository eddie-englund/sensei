-- A coach publishes one of their own mesocycles as a template for all users.

-- The mesocycle that a template was published from. NULL: the template was
-- seeded or built in the template builder. The app uses it to show which
-- mesocycles are published and to remove the template again.
ALTER TABLE public.mesocycle_templates
  ADD COLUMN source_mesocycle_id UUID REFERENCES public.mesocycles(id) ON DELETE SET NULL;

-- One template for each source mesocycle. This is also the index of the foreign key.
CREATE UNIQUE INDEX mesocycle_templates_source_mesocycle_id_key
  ON public.mesocycle_templates (source_mesocycle_id)
  WHERE source_mesocycle_id IS NOT NULL;

-- Supersets go with a published mesocycle. Same meaning as the column on
-- mesocycle_workout_exercises (029).
ALTER TABLE public.mesocycle_template_workout_exercises
  ADD COLUMN superset_group INT CHECK (superset_group IS NULL OR superset_group > 0);

-- Copies the structure of a mesocycle into a new template and returns the
-- template ID. The template gets the number of weeks and the deload weeks of
-- the mesocycle. Each template week gets the workouts and exercises of week 1,
-- because the later weeks hold the progression of one person. Logged sets,
-- notes, and set types are not copied.
--
-- One function call is one transaction: a failure leaves no partial template.
--
-- SECURITY INVOKER: the row level security policies apply. They let the
-- caller read only their own mesocycles and let only an admin insert a
-- template. The checks below give clear messages for the same rules.
CREATE FUNCTION public.publish_mesocycle_as_template(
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
    (mesocycle_template_workout_id, exercise_id, order_index, target_sets, superset_group)
  SELECT two.id, we.exercise_id, we.order_index, we.target_sets, we.superset_group
  FROM public.mesocycle_template_weeks tw
  JOIN public.mesocycle_template_workouts two ON two.mesocycle_template_week_id = tw.id
  JOIN public.mesocycle_workouts w
    ON w.mesocycle_week_id = v_first_week_id AND w.day_number = two.day_number
  JOIN public.mesocycle_workout_exercises we ON we.mesocycle_workout_id = w.id
  WHERE tw.mesocycle_template_id = v_template_id;

  RETURN v_template_id;
END;
$$;

-- Postgres lets every role run a new function. Only signed-in users need this one.
REVOKE EXECUTE ON FUNCTION public.publish_mesocycle_as_template(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_mesocycle_as_template(UUID, TEXT, TEXT) TO authenticated;
