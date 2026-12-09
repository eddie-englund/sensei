-- Spell the set markers as "myo-rep" (the correct name for the technique).
-- RENAME VALUE keeps every existing exercise_set_markers row; only the label changes.
ALTER TYPE set_marker_type RENAME VALUE 'myrep' TO 'myo_rep';
ALTER TYPE set_marker_type RENAME VALUE 'myrep_match' TO 'myo_rep_match';
