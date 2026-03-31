-- =============================================================================
-- Dof3a Database Fix Script
-- Run this in Supabase Dashboard → SQL Editor → New Query → paste → Run
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Apply multi-format quiz migration (adds max_score, grading_feedback)
--    Safe to run even if columns already exist — uses IF NOT EXISTS pattern
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  -- Add question_type if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'quiz_questions' AND column_name = 'question_type'
  ) THEN
    ALTER TABLE public.quiz_questions 
      ADD COLUMN question_type text NOT NULL DEFAULT 'mcq'
      CHECK (question_type IN ('mcq', 'short_answer', 'essay', 'calculation'));
    RAISE NOTICE 'Added question_type column';
  ELSE
    RAISE NOTICE 'question_type already exists — skipped';
  END IF;

  -- Make options nullable (for non-MCQ questions)
  ALTER TABLE public.quiz_questions ALTER COLUMN options DROP NOT NULL;
  RAISE NOTICE 'options is now nullable';

  -- Add max_score if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'quiz_questions' AND column_name = 'max_score'
  ) THEN
    ALTER TABLE public.quiz_questions 
      ADD COLUMN max_score numeric NOT NULL DEFAULT 1;
    RAISE NOTICE 'Added max_score column';
  ELSE
    RAISE NOTICE 'max_score already exists — skipped';
  END IF;

  -- Add grading_feedback if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'quiz_questions' AND column_name = 'grading_feedback'
  ) THEN
    ALTER TABLE public.quiz_questions 
      ADD COLUMN grading_feedback text;
    RAISE NOTICE 'Added grading_feedback column';
  ELSE
    RAISE NOTICE 'grading_feedback already exists — skipped';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Fix overly permissive RLS policies on activity_log & subject_progress
--    Replace WITH CHECK (true) with proper user ownership checks
-- ─────────────────────────────────────────────────────────────────────────────

-- Drop the overly permissive policies
DROP POLICY IF EXISTS "Allow public insert activity" ON public.activity_log;
DROP POLICY IF EXISTS "Allow public insert progress" ON public.subject_progress;
DROP POLICY IF EXISTS "Allow public select progress" ON public.subject_progress;
DROP POLICY IF EXISTS "Users can manage own activity" ON public.activity_log;
DROP POLICY IF EXISTS "Users can manage own progress" ON public.subject_progress;

-- Re-create with proper ownership checks
CREATE POLICY "Users can view own activity"
  ON public.activity_log FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own activity"
  ON public.activity_log FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own progress"
  ON public.subject_progress FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own progress"
  ON public.subject_progress FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own progress"
  ON public.subject_progress FOR UPDATE
  USING (auth.uid() = user_id);


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Fix subject paths: family_science → arts, arts_design → arts
-- ─────────────────────────────────────────────────────────────────────────────

UPDATE public.subjects SET path = 'arts' WHERE name_en = 'Family Science' AND path != 'arts';
UPDATE public.subjects SET path = 'arts' WHERE name_en = 'Arts & Design' AND path != 'arts';


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Fix mutable search_path on functions (security lint warning)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding vector(768),
  match_threshold float DEFAULT 0.5,
  match_count int DEFAULT 5,
  filter_subject_id uuid DEFAULT null
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  subject_id uuid,
  content text,
  chapter text,
  page_number integer,
  similarity float
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    chunks.id,
    chunks.document_id,
    chunks.subject_id,
    chunks.content,
    chunks.chapter,
    chunks.page_number,
    1 - (chunks.embedding <=> query_embedding) AS similarity
  FROM public.chunks
  WHERE
    (filter_subject_id IS NULL OR chunks.subject_id = filter_subject_id)
    AND 1 - (chunks.embedding <=> query_embedding) > match_threshold
  ORDER BY chunks.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Add missing FK indexes (performance)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_documents_subject_id ON public.documents(subject_id);
CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON public.chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_subject_id ON public.chunks(subject_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_id ON public.chat_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON public.chat_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_quizzes_user_id ON public.quizzes(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz_id ON public.quiz_questions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_study_guides_user_id ON public.study_guides(user_id);
CREATE INDEX IF NOT EXISTS idx_exam_papers_subject_id ON public.exam_papers(subject_id);
CREATE INDEX IF NOT EXISTS idx_activity_log_user_id ON public.activity_log(user_id);
CREATE INDEX IF NOT EXISTS idx_subject_progress_user_id ON public.subject_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_subject_progress_subject_id ON public.subject_progress(subject_id);


-- Done! All fixes applied.
SELECT 'All fixes applied successfully ✅' AS result;
