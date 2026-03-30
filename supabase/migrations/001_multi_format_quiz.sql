-- =============================================================================
-- Migration: Multi-Format Quiz Support
-- Adds question_type, max_score, grading_feedback columns to quiz_questions.
-- Makes options nullable (non-MCQ questions don't have A/B/C/D).
-- Fully additive — no DROP, no breaking changes to existing MCQ data.
-- =============================================================================

-- Add question_type with MCQ default so existing rows are retroactively typed
ALTER TABLE quiz_questions
  ADD COLUMN question_type text NOT NULL DEFAULT 'mcq'
  CHECK (question_type IN ('mcq', 'short_answer', 'essay', 'calculation'));

-- Make options nullable — non-MCQ question types have no options
ALTER TABLE quiz_questions
  ALTER COLUMN options DROP NOT NULL;

-- Partial-credit scoring for essay/calculation (MCQ defaults to 1)
ALTER TABLE quiz_questions
  ADD COLUMN max_score numeric NOT NULL DEFAULT 1;

-- Store AI grading feedback for non-MCQ answers
ALTER TABLE quiz_questions
  ADD COLUMN grading_feedback text;
