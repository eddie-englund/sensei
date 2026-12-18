-- Run with: pnpm supabase:test (the local stack must run).
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
CREATE SCHEMA plan_test;
SELECT plan(48);

-- ---------------------------------------------------------------------------
-- Fixtures: one coach, two people, one template of 3 weeks (week 3: deload)
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('c0000000-0000-0000-0000-000000000001', 'coach@test.dev'),
  ('a0000000-0000-0000-0000-000000000001', 'alice@test.dev'),
  ('b0000000-0000-0000-0000-000000000001', 'bob@test.dev');
UPDATE public.profiles SET is_admin = true WHERE id = 'c0000000-0000-0000-0000-000000000001';

INSERT INTO public.exercises (id, name, muscle_group, equipment, created_by, is_custom) VALUES
  ('e0000000-0000-0000-0000-00000000000a', 'T Bench', 'chest', 'free-weight', NULL, false),
  ('e0000000-0000-0000-0000-00000000000b', 'T Row', 'back', 'cable', NULL, false),
  ('e0000000-0000-0000-0000-00000000000c', 'T Squat', 'quads', 'free-weight', NULL, false),
  ('e0000000-0000-0000-0000-00000000000d', 'T Face pull', 'shoulders', 'cable', NULL, false),
  ('e0000000-0000-0000-0000-00000000000e', 'T Curl', 'biceps', 'cable', NULL, false),
  ('e0000000-0000-0000-0000-00000000000f', 'T Coach curl', 'biceps', 'cable',
    'c0000000-0000-0000-0000-000000000001', true);

-- Day 1: Bench, Row. Day 2: Squat.
CREATE FUNCTION plan_test.make_mesocycle(p_id UUID, p_owner UUID, p_name TEXT) RETURNS VOID
LANGUAGE sql AS $$
  INSERT INTO public.mesocycles (id, name, created_by, is_active) VALUES (p_id, p_name, p_owner, true);
  INSERT INTO public.mesocycle_weeks (mesocycle_id, week_number, is_deload)
  SELECT p_id, n, n = 3 FROM generate_series(1, 3) AS n;
  INSERT INTO public.mesocycle_workouts (mesocycle_week_id, day_number, name)
  SELECT wk.id, d, 'Day ' || d FROM public.mesocycle_weeks wk CROSS JOIN generate_series(1, 2) AS d
  WHERE wk.mesocycle_id = p_id;
  INSERT INTO public.mesocycle_workout_exercises (mesocycle_workout_id, exercise_id, order_index, target_sets)
  SELECT w.id, x.exercise_id::UUID, x.position, 2
  FROM public.mesocycle_workouts w
  JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
  JOIN (VALUES
    (1, 'e0000000-0000-0000-0000-00000000000a', 0),
    (1, 'e0000000-0000-0000-0000-00000000000b', 1),
    (2, 'e0000000-0000-0000-0000-00000000000c', 0)
  ) AS x(day, exercise_id, position) ON x.day = w.day_number
  WHERE wk.mesocycle_id = p_id;
$$;

-- "Bench:2 Row:2" for one day
CREATE FUNCTION plan_test.day_plan(p_mesocycle UUID, p_week INT, p_day INT) RETURNS TEXT
LANGUAGE sql AS $$
  SELECT string_agg(substr(e.name, 3) || ':' || we.target_sets, ' ' ORDER BY we.order_index)
  FROM public.mesocycle_workout_exercises we
  JOIN public.exercises e ON e.id = we.exercise_id
  JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id
  JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
  WHERE wk.mesocycle_id = p_mesocycle AND wk.week_number = p_week AND w.day_number = p_day;
$$;

CREATE FUNCTION plan_test.template_plan(p_template UUID, p_week INT, p_day INT) RETURNS TEXT
LANGUAGE sql AS $$
  SELECT string_agg(
    substr(e.name, 3) || ':' || we.target_sets || coalesce('[' || we.min_reps || '-' || we.max_reps || ']', ''),
    ' ' ORDER BY we.order_index)
  FROM public.mesocycle_template_workout_exercises we
  JOIN public.exercises e ON e.id = we.exercise_id
  JOIN public.mesocycle_template_workouts w ON w.id = we.mesocycle_template_workout_id
  JOIN public.mesocycle_template_weeks wk ON wk.id = w.mesocycle_template_week_id
  WHERE wk.mesocycle_template_id = p_template AND wk.week_number = p_week AND w.day_number = p_day;
$$;

CREATE FUNCTION plan_test.log_sets(p_mesocycle UUID, p_week INT, p_day INT, p_exercise TEXT, p_sets INT)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO public.workout_sets (mesocycle_workout_exercise_id, set_number, weight, reps, completed_at)
  SELECT we.id, n, 50, 8, now()
  FROM public.mesocycle_workout_exercises we
  JOIN public.exercises e ON e.id = we.exercise_id
  JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id
  JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
  CROSS JOIN generate_series(1, p_sets) AS n
  WHERE wk.mesocycle_id = p_mesocycle AND wk.week_number = p_week AND w.day_number = p_day
    AND e.name = 'T ' || p_exercise;
$$;

CREATE FUNCTION plan_test.sign_in(p_user TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION plan_test.sign_out() RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('role', 'postgres', true);
$$;
GRANT USAGE ON SCHEMA plan_test TO authenticated;

SELECT plan_test.make_mesocycle('10000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Block');
SELECT plan_test.make_mesocycle('10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Block');
SELECT plan_test.make_mesocycle('10000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'Block');

-- ---------------------------------------------------------------------------
-- Publish links the mesocycle of the coach to the template
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT set_config('test.template', public.publish_mesocycle_as_template(
  '10000000-0000-0000-0000-000000000001', 'Block')::text, true);
SELECT plan_test.sign_out();

SELECT is(
  (SELECT template_id FROM public.mesocycles WHERE id = '10000000-0000-0000-0000-000000000001'),
  current_setting('test.template')::UUID, 'publishing links the source mesocycle to the template');
UPDATE public.mesocycles SET template_id = current_setting('test.template')::UUID
WHERE id IN ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003');

-- Alice: week 1 day 1 is complete, week 2 day 1 has one Bench set.
SELECT plan_test.log_sets('10000000-0000-0000-0000-000000000002', 1, 1, 'Bench', 2);
SELECT plan_test.log_sets('10000000-0000-0000-0000-000000000002', 1, 1, 'Row', 2);
SELECT plan_test.log_sets('10000000-0000-0000-0000-000000000002', 2, 1, 'Bench', 1);
-- Bob swapped Row for Curl in all weeks and has 3 Bench sets in week 2.
UPDATE public.mesocycle_workout_exercises we SET exercise_id = 'e0000000-0000-0000-0000-00000000000e'
FROM public.mesocycle_workouts w JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
WHERE w.id = we.mesocycle_workout_id AND wk.mesocycle_id = '10000000-0000-0000-0000-000000000003'
  AND we.exercise_id = 'e0000000-0000-0000-0000-00000000000b';
UPDATE public.mesocycle_workout_exercises we SET target_sets = 3
FROM public.mesocycle_workouts w JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
WHERE w.id = we.mesocycle_workout_id AND wk.mesocycle_id = '10000000-0000-0000-0000-000000000003'
  AND wk.week_number = 2 AND we.exercise_id = 'e0000000-0000-0000-0000-00000000000a';

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
SELECT set_config('test.add', '[{"op":"add","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000d","sets":3,"after":"e0000000-0000-0000-0000-00000000000a"}]', true);

SELECT plan_test.sign_in('a0000000-0000-0000-0000-000000000001');
SELECT throws_ok(
  format('SELECT * FROM public.list_template_holders(%L)', current_setting('test.template')),
  '42501', NULL, 'a person who is not a coach cannot list the people');
SELECT throws_ok(
  format('SELECT public.push_plan_edits(%L, %L, true, %L, false)', current_setting('test.template'),
    current_setting('test.add'), '{10000000-0000-0000-0000-000000000003}'),
  '42501', NULL, 'a person who is not a coach cannot push');
SELECT throws_ok(
  format('SELECT public.edit_mesocycle(%L, %L)', '10000000-0000-0000-0000-000000000003', current_setting('test.add')),
  'P0002', NULL, 'a person cannot edit the mesocycle of a different person');
SELECT throws_ok(
  'SELECT private.workout_is_complete(gen_random_uuid())', '42501', NULL, 'the private schema is closed');
SELECT plan_test.sign_out();

-- A second coach did not make this template.
UPDATE public.profiles SET is_admin = true WHERE id = 'b0000000-0000-0000-0000-000000000001';
SELECT plan_test.sign_in('b0000000-0000-0000-0000-000000000001');
SELECT throws_ok(
  format('SELECT * FROM public.list_template_holders(%L)', current_setting('test.template')),
  '42501', NULL, 'a different coach cannot list the people');
SELECT plan_test.sign_out();
UPDATE public.profiles SET is_admin = false WHERE id = 'b0000000-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- The list of people
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT results_eq(
  format('SELECT email, is_me, days_completed, days_total FROM public.list_template_holders(%L)', current_setting('test.template')),
  $$VALUES ('alice@test.dev', false, 1, 6), ('bob@test.dev', false, 0, 6), ('coach@test.dev', true, 0, 6)$$,
  'the coach sees the people and their progress');

-- ---------------------------------------------------------------------------
-- Preview changes nothing
-- ---------------------------------------------------------------------------
SELECT set_config('test.preview', public.push_plan_edits(
  current_setting('test.template')::UUID, current_setting('test.add')::JSONB, true,
  '{10000000-0000-0000-0000-000000000002,10000000-0000-0000-0000-000000000003}', true)::text, true);
SELECT plan_test.sign_out();
SELECT is((current_setting('test.preview')::JSONB ->> 'template_days')::INT, 3, 'the preview counts template days');
SELECT is(jsonb_array_length(current_setting('test.preview')::JSONB -> 'people'), 2, 'the preview has each person');
SELECT is(current_setting('test.preview')::JSONB #>> '{people,0,days,0,state}', 'completed', 'the preview shows the completed day');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 3, 1), 'Bench:2 Row:2', 'the preview does not change a mesocycle');
SELECT is(plan_test.template_plan(current_setting('test.template')::UUID, 1, 1), 'Bench:2 Row:2', 'the preview does not change the template');
SELECT is(
  (SELECT count(*)::INT FROM public.mesocycle_updates WHERE mesocycle_id::TEXT LIKE '10000000-%'),
  0, 'the preview writes no note');

-- ---------------------------------------------------------------------------
-- Push: add an exercise
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT public.push_plan_edits(
  current_setting('test.template')::UUID, current_setting('test.add')::JSONB, true,
  '{10000000-0000-0000-0000-000000000002,10000000-0000-0000-0000-000000000003}', false);
SELECT plan_test.sign_out();

SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 1, 1), 'Bench:2 Row:2', 'a completed day does not change');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 2, 1), 'Bench:2 Face pull:3 Row:2', 'a started day gets the new exercise');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 3, 1), 'Bench:2 Face pull:3 Row:2', 'an open day gets the new exercise');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 2, 2), 'Squat:2', 'a different day does not change');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000003', 2, 1), 'Bench:3 Face pull:3 Curl:2', 'personal changes stay');
SELECT is(plan_test.template_plan(current_setting('test.template')::UUID, 1, 1), 'Bench:2 Face pull:3 Row:2', 'the template changes in all weeks');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000001', 1, 1), 'Bench:2 Row:2', 'a person who was not selected does not change');
SELECT is((SELECT count(*)::INT FROM public.workout_sets s JOIN public.mesocycle_workout_exercises we ON we.id = s.mesocycle_workout_exercise_id
  JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
  WHERE wk.mesocycle_id = '10000000-0000-0000-0000-000000000002'), 5, 'no logged set is lost');

-- The same push again adds nothing.
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT public.push_plan_edits(
  current_setting('test.template')::UUID, current_setting('test.add')::JSONB, true,
  '{10000000-0000-0000-0000-000000000002}', false);
SELECT plan_test.sign_out();
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 3, 1), 'Bench:2 Face pull:3 Row:2', 'a second push adds no duplicate');

-- ---------------------------------------------------------------------------
-- The note for the person
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('a0000000-0000-0000-0000-000000000001');
SELECT is((SELECT count(*)::INT FROM public.mesocycle_updates), 1, 'a person sees only their own note, one for each push that changed something');
SELECT is((SELECT changes -> 0 ->> 'exercise' FROM public.mesocycle_updates), 'T Face pull', 'the note has the name of the exercise');
SELECT is((SELECT changes -> 0 ->> 'day_name' FROM public.mesocycle_updates), 'Day 1', 'the note has the name of the day');
SELECT lives_ok('UPDATE public.mesocycle_updates SET seen_at = now()', 'a person can close the note');
SELECT throws_ok($$UPDATE public.mesocycle_updates SET changes = '[]'$$, '42501', NULL, 'a person cannot change the text of the note');
SELECT throws_ok($$INSERT INTO public.mesocycle_updates (mesocycle_id, changes) VALUES ('10000000-0000-0000-0000-000000000002', '[]')$$,
  '42501', NULL, 'a person cannot write a note');
SELECT plan_test.sign_out();

-- ---------------------------------------------------------------------------
-- Push: sets, swap, remove, order, rep range
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT set_config('test.push', public.push_plan_edits(
  current_setting('test.template')::UUID, '[
    {"op":"sets","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000a","delta":1},
    {"op":"swap","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000b","new_exercise_id":"e0000000-0000-0000-0000-00000000000c"},
    {"op":"order","day":1,"exercise_ids":["e0000000-0000-0000-0000-00000000000d","e0000000-0000-0000-0000-00000000000a","e0000000-0000-0000-0000-00000000000c"]},
    {"op":"rep_range","exercise_id":"e0000000-0000-0000-0000-00000000000a","min_reps":6,"max_reps":10}
  ]', true,
  '{10000000-0000-0000-0000-000000000002,10000000-0000-0000-0000-000000000003}', false)::text, true);
SELECT plan_test.sign_out();

SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 2, 1), 'Face pull:3 Bench:2 Squat:2',
  'on a started day, the exercise with logged sets keeps its sets and the others change');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 3, 1), 'Face pull:3 Bench:3 Squat:2', 'an open day gets all edits');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000003', 2, 1), 'Face pull:3 Curl:2 Bench:4',
  'the set change is relative, and a personal swap stays after the same exercise');
SELECT is(plan_test.template_plan(current_setting('test.template')::UUID, 2, 1), 'Face pull:3 Bench:3[6-10] Squat:2', 'the template gets the edits and the rep range');
SELECT is((SELECT count(*)::INT FROM public.exercise_rep_guidelines WHERE min_reps = 6), 2, 'each person gets the rep range');
SELECT ok(current_setting('test.push')::JSONB #> '{people,0,skipped}' @> '[{"edit":0,"reason":"logged","week":2,"day":1}]', 'the result tells why an edit was skipped');
SELECT ok(current_setting('test.push')::JSONB #> '{people,1,skipped}' @> '[{"edit":1,"reason":"missing","week":1,"day":1}]', 'the result tells that the exercise is not in the copy');

-- ---------------------------------------------------------------------------
-- The owner edits
-- ---------------------------------------------------------------------------
SELECT plan_test.sign_in('a0000000-0000-0000-0000-000000000001');
SELECT public.edit_mesocycle('10000000-0000-0000-0000-000000000002',
  '[{"op":"remove","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000a"}]',
  (SELECT w.id FROM public.mesocycle_workouts w JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    WHERE wk.mesocycle_id = '10000000-0000-0000-0000-000000000002' AND wk.week_number = 2 AND w.day_number = 1),
  'workout');
SELECT plan_test.sign_out();
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 2, 1), 'Face pull:3 Squat:2', 'the owner can remove an exercise with logged sets from the workout that is open');
SELECT is(plan_test.day_plan('10000000-0000-0000-0000-000000000002', 3, 1), 'Face pull:3 Bench:3 Squat:2', 'the scope "workout" does not change later weeks');

SELECT plan_test.sign_in('b0000000-0000-0000-0000-000000000001');
SELECT throws_ok(
  $$SELECT public.edit_mesocycle('10000000-0000-0000-0000-000000000003', '[{"op":"add","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000f","sets":2,"after":null}]')$$,
  '22023', NULL, 'a person cannot add the custom exercise of a different person');
SELECT throws_ok(
  $$SELECT public.edit_mesocycle('10000000-0000-0000-0000-000000000003', '[{"op":"nonsense"}]')$$,
  '22023', NULL, 'an unknown edit is refused');
SELECT plan_test.sign_out();

-- ---------------------------------------------------------------------------
-- Custom exercises and ended mesocycles
-- ---------------------------------------------------------------------------
UPDATE public.mesocycles SET is_active = false WHERE id = '10000000-0000-0000-0000-000000000003';
SELECT plan_test.sign_in('c0000000-0000-0000-0000-000000000001');
SELECT throws_ok(
  format($$SELECT public.push_plan_edits(%L, '[{"op":"add","day":1,"exercise_id":"e0000000-0000-0000-0000-00000000000f","sets":2,"after":null}]', true, '{}', false)$$, current_setting('test.template')),
  '22023', NULL, 'a coach cannot push a custom exercise');
SELECT throws_ok(
  format('SELECT public.push_plan_edits(%L, %L, false, %L, false)', current_setting('test.template'),
    current_setting('test.add'), '{10000000-0000-0000-0000-000000000003}'),
  'P0002', NULL, 'an ended mesocycle cannot get a push');
SELECT plan_test.sign_out();

-- A superset stays together when an exercise is added after its first row.
SELECT is(
  (SELECT string_agg((r.exercise_id::text), ',' ) FROM unnest((private.apply_day_edits(
    ARRAY[
      ROW(gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000a', 2, 1, false)::private.plan_row,
      ROW(gen_random_uuid(), 'e0000000-0000-0000-0000-00000000000b', 2, 1, false)::private.plan_row
    ], 1, current_setting('test.add')::JSONB)).o_rows) AS r),
  'e0000000-0000-0000-0000-00000000000a,e0000000-0000-0000-0000-00000000000b,e0000000-0000-0000-0000-00000000000d',
  'an added exercise does not split a superset');

-- ---------------------------------------------------------------------------
-- Supersets
-- ---------------------------------------------------------------------------
-- "1 1 -": the superset group of each row of the result. p_groups: the group of
-- each row before the edit, 0 for a row that is done alone.
CREATE FUNCTION plan_test.superset_result(p_exercises TEXT[], p_groups INT[], p_edit_groups JSONB)
RETURNS TEXT
LANGUAGE sql AS $$
  WITH result AS (
    SELECT * FROM private.apply_day_edits(
      (SELECT array_agg(ROW(gen_random_uuid(), ('e0000000-0000-0000-0000-00000000000' || x.letter)::UUID, 2,
          nullif(p_groups[x.position], 0), true)::private.plan_row ORDER BY x.position)
        FROM unnest(p_exercises) WITH ORDINALITY AS x(letter, position)),
      1, jsonb_build_array(jsonb_build_object('op', 'supersets', 'day', 1, 'groups', p_edit_groups)))
  )
  SELECT (SELECT string_agg(coalesce(r.superset_group::TEXT, '-'), ' ') FROM unnest(result.o_rows) AS r)
    || CASE WHEN cardinality(result.o_applied) > 0 THEN '' ELSE ' (no change)' END
  FROM result;
$$;

SELECT is(plan_test.superset_result('{a,b,c}', '{0,0,0}',
  '[["e0000000-0000-0000-0000-00000000000b","e0000000-0000-0000-0000-00000000000c"]]'),
  '- 1 1', 'the edit makes a superset, also of rows with logged sets');
SELECT is(plan_test.superset_result('{a,b}', '{1,1}', '[]'), '- -', 'an empty list removes the supersets');
SELECT is(plan_test.superset_result('{a,b,c}', '{0,3,3}',
  '[["e0000000-0000-0000-0000-00000000000b","e0000000-0000-0000-0000-00000000000c"]]'),
  '- 3 3 (no change)', 'the same supersets are no change');
SELECT is(plan_test.superset_result('{a,c,b}', '{0,0,0}',
  '[["e0000000-0000-0000-0000-00000000000a","e0000000-0000-0000-0000-00000000000b"]]'),
  '- - - (no change)', 'rows that are not adjacent make no superset');

-- Alice: week 2 has Face pull, Squat. Week 3 has Bench between them.
SELECT plan_test.sign_in('a0000000-0000-0000-0000-000000000001');
SELECT public.edit_mesocycle('10000000-0000-0000-0000-000000000002',
  '[{"op":"supersets","day":1,"groups":[["e0000000-0000-0000-0000-00000000000d","e0000000-0000-0000-0000-00000000000c"]]}]');
SELECT throws_ok(
  $$SELECT public.edit_mesocycle('10000000-0000-0000-0000-000000000002', '[{"op":"supersets","day":1,"groups":["e0000000-0000-0000-0000-00000000000d"]}]')$$,
  '22023', NULL, 'a superset edit with a group that is no list is refused');
SELECT plan_test.sign_out();
SELECT is(
  (SELECT string_agg(wk.week_number || ':' || substr(e.name, 3), ' ' ORDER BY wk.week_number, we.order_index)
    FROM public.mesocycle_workout_exercises we
    JOIN public.exercises e ON e.id = we.exercise_id
    JOIN public.mesocycle_workouts w ON w.id = we.mesocycle_workout_id
    JOIN public.mesocycle_weeks wk ON wk.id = w.mesocycle_week_id
    WHERE wk.mesocycle_id = '10000000-0000-0000-0000-000000000002' AND we.superset_group IS NOT NULL),
  '2:Face pull 2:Squat', 'the owner makes a superset in each open week where the exercises are adjacent');

SELECT * FROM finish();
ROLLBACK;
