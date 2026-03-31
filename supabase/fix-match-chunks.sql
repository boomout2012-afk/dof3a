-- =============================================================================
-- Fix match_chunks search_path to include extensions (for pgvector operators)
-- Run this in Supabase Dashboard → SQL Editor
-- =============================================================================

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
SET search_path = public, extensions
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

-- Verify it works
SELECT 'match_chunks fixed ✅' AS result;
