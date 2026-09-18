-- Remove legacy subjects not in the 2025 exam guide
-- Step 1: Delete chunks for legacy subjects
DELETE FROM public.chunks WHERE subject_id IN (
  SELECT id FROM public.subjects WHERE name_en IN ('Accounting', 'Business Administration', 'Agricultural Production', 'Military Science', 'Business Studies')
);

-- Step 2: Delete documents for legacy subjects
DELETE FROM public.documents WHERE subject_id IN (
  SELECT id FROM public.subjects WHERE name_en IN ('Accounting', 'Business Administration', 'Agricultural Production', 'Military Science', 'Business Studies')
);

-- Step 3: Delete the subjects themselves
DELETE FROM public.subjects WHERE name_en IN ('Accounting', 'Business Administration', 'Agricultural Production', 'Military Science', 'Business Studies');

-- Verify: should be 17 subjects remaining
SELECT COUNT(*) as remaining_subjects FROM public.subjects;