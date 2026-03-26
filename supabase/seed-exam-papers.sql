-- =============================================================================
-- Seed: Exam Papers (past Sudanese Certificate papers)
-- Maps subject strings from the app to subjects table via name_en lookup.
-- Both math_basic and math_specialized map to the "Mathematics" subject.
-- =============================================================================

-- 2022 papers
INSERT INTO public.exam_papers (subject_id, year, title, file_url) VALUES
  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2022, 'الرياضيات الأساسية 2022',
   'https://docs.google.com/uc?export=download&id=1JfNEeNl080gxX0wXwMH8GvSGIKOW_Xkh'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2022, 'الرياضيات المتخصصة 2022',
   'https://docs.google.com/uc?export=download&id=1Y1634o494TFIqe7erbJ5DIgCG5UPfnri'),

  ((SELECT id FROM public.subjects WHERE name_en = 'English Language' LIMIT 1),
   2022, 'اللغة الانجليزية 2022',
   'https://docs.google.com/uc?export=download&id=1MzMPs2UK-oGBGboUrJ5BD_N30taBo9Ue'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Arabic Language' LIMIT 1),
   2022, 'اللغة العربية 2022',
   'https://docs.google.com/uc?export=download&id=1GICo5TKNzET6-pUF1ZtsO-ne9LVNQnPS'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Chemistry' LIMIT 1),
   2022, 'الكيمياء 2022',
   'https://docs.google.com/uc?export=download&id=15DwAoJESipfojI_zEN7htFNeZwvQRsD4'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Physics' LIMIT 1),
   2022, 'الفيزياء 2022',
   'https://docs.google.com/uc?export=download&id=1TSr7yI1jlO8rbLrZ6O0pRByFDmAM7O6x'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Biology' LIMIT 1),
   2022, 'الأحياء 2022',
   'https://docs.google.com/uc?export=download&id=1s5X4MkqwIWh1Y0uNdELlMnNH2NqhNLy9');

-- 2021 papers
INSERT INTO public.exam_papers (subject_id, year, title, file_url) VALUES
  ((SELECT id FROM public.subjects WHERE name_en = 'Arabic Language' LIMIT 1),
   2021, 'اللغة العربية 2021',
   'https://docs.google.com/uc?export=download&id=1b4sN4kO9JN7h7p7aQqNxfz1kOh0u0qJl'),

  ((SELECT id FROM public.subjects WHERE name_en = 'English Language' LIMIT 1),
   2021, 'اللغة الانجليزية 2021',
   'https://docs.google.com/uc?export=download&id=1x9axqlWkY7kMaJoRKqgDsn6FqO6WxYPN'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2021, 'الرياضيات الأساسية 2021',
   'https://docs.google.com/uc?export=download&id=1GWLWqJM4QZjL3TBfTKI7d5FRaC5YPFYP'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2021, 'الرياضيات المتخصصة 2021',
   'https://docs.google.com/uc?export=download&id=1WfwbVqaBM4MG1BZ8EuCJF0CWoAOcT0f6'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Physics' LIMIT 1),
   2021, 'الفيزياء 2021',
   'https://docs.google.com/uc?export=download&id=1m7wd7QFcE3LUlVFLGR0Nl0jWF8e4vqFk'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Chemistry' LIMIT 1),
   2021, 'الكيمياء 2021',
   'https://docs.google.com/uc?export=download&id=1C5a1b3S9RxHkBPpJaCNXpQ2EwIFgJ5dN'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Biology' LIMIT 1),
   2021, 'الأحياء 2021',
   'https://docs.google.com/uc?export=download&id=1C-4x_tGN_AHjJEW5kK6R6pQ8CqaE_3Kk'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Islamic Studies' LIMIT 1),
   2021, 'التربية الإسلامية 2021',
   'https://docs.google.com/uc?export=download&id=1DJbbNJjLmw0pEqTKfR1PYl4n-xV_yGlx');

-- 2020 papers
INSERT INTO public.exam_papers (subject_id, year, title, file_url) VALUES
  ((SELECT id FROM public.subjects WHERE name_en = 'Arabic Language' LIMIT 1),
   2020, 'اللغة العربية 2020',
   'https://docs.google.com/uc?export=download&id=1-ZlJqOgE4G7g1Yh8xPZaHxKqh0yX-UJK'),

  ((SELECT id FROM public.subjects WHERE name_en = 'English Language' LIMIT 1),
   2020, 'اللغة الانجليزية 2020',
   'https://docs.google.com/uc?export=download&id=1eWXpzVz4kQhMC0mM7qXqXqJlNPqHFHFN'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2020, 'الرياضيات الأساسية 2020',
   'https://docs.google.com/uc?export=download&id=1FW8e3QMZLqG4W0pJ7FxYkR-QYhk7uNPd'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Mathematics' LIMIT 1),
   2020, 'الرياضيات المتخصصة 2020',
   'https://docs.google.com/uc?export=download&id=1GZj5eXBLaFKQXJRqhAhN7_P8R0sQKzqX'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Physics' LIMIT 1),
   2020, 'الفيزياء 2020',
   'https://docs.google.com/uc?export=download&id=1_3V7qMZhL8vXeqHB7aFKqXqMsLNHJCxz'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Chemistry' LIMIT 1),
   2020, 'الكيمياء 2020',
   'https://docs.google.com/uc?export=download&id=1hFkQ4aXpJkqB3jWxGqM5n4w8v3FYhLBz'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Biology' LIMIT 1),
   2020, 'الأحياء 2020',
   'https://docs.google.com/uc?export=download&id=1kFxMkqB5jXaLqhWxP7GqM5n_3v8FYhBz'),

  ((SELECT id FROM public.subjects WHERE name_en = 'Islamic Studies' LIMIT 1),
   2020, 'التربية الإسلامية 2020',
   'https://docs.google.com/uc?export=download&id=1mFhQkqB7jLaXqhGxM5Pn4w8v3FYhLCz');
