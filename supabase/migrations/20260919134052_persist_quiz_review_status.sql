BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.quizzes DROP CONSTRAINT IF EXISTS quizzes_status_check;
ALTER TABLE public.quizzes ADD CONSTRAINT quizzes_status_check
  CHECK (status IN ('pending','grading','review_required','completed'));

CREATE OR REPLACE FUNCTION public.begin_quiz_grading(p_user_id uuid,p_quiz_id uuid,p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_quiz public.quizzes; v_job public.quiz_generations; v_answers jsonb; v_token uuid;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','not_found'); END IF;
  SELECT * INTO v_job FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  IF v_quiz.status='completed' THEN RETURN jsonb_build_object('state','completed','result',coalesce(v_job.response,public.quiz_result_json(p_quiz_id))); END IF;
  IF v_job.quiz_id IS NULL THEN RETURN jsonb_build_object('state','regenerate'); END IF;
  IF v_quiz.status='review_required' THEN RETURN jsonb_build_object('state','review_required'); END IF;
  -- Resume from immutable saved answers, never silently submit an unanswered exam.
  IF p_answers IS NULL THEN p_answers := v_job.submitted_answers; END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers)<>'array' OR jsonb_array_length(p_answers)>20 THEN RETURN jsonb_build_object('state','invalid_answers'); END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_answers) a WHERE jsonb_typeof(a->'answer') IS DISTINCT FROM 'string' OR length(a->>'answer')>10000
    OR NOT EXISTS(SELECT 1 FROM public.quiz_questions x WHERE x.quiz_id=p_quiz_id AND x.id::text=a->>'questionId'))
    OR (SELECT count(*) FROM jsonb_array_elements(p_answers))<>(SELECT count(DISTINCT a->>'questionId') FROM jsonb_array_elements(p_answers) a)
    THEN RETURN jsonb_build_object('state','invalid_answers'); END IF;
  SELECT jsonb_agg(jsonb_build_object('questionId',x.id,'answer',coalesce((SELECT a->>'answer' FROM jsonb_array_elements(p_answers) a WHERE a->>'questionId'=x.id::text),'')) ORDER BY x.id)
    INTO v_answers FROM public.quiz_questions x WHERE x.quiz_id=p_quiz_id;
  IF v_answers IS NULL THEN RETURN jsonb_build_object('state','regenerate'); END IF;
  IF v_job.submitted_answers IS NOT NULL AND v_job.submitted_answers<>v_answers THEN RETURN jsonb_build_object('state','answers_changed'); END IF;
  IF v_job.lease_until>now() THEN RETURN jsonb_build_object('state','in_progress'); END IF;
  v_token := gen_random_uuid();
  UPDATE public.quiz_generations SET submitted_answers=v_answers,lease_token=v_token,lease_until=now()+interval '90 seconds' WHERE quiz_id=p_quiz_id;
  UPDATE public.quiz_questions x SET user_answer=a->>'answer' FROM jsonb_array_elements(v_answers) a WHERE x.quiz_id=p_quiz_id AND x.id::text=a->>'questionId';
  UPDATE public.quizzes SET status='grading' WHERE id=p_quiz_id;
  RETURN jsonb_build_object('state','acquired','token',v_token,'subjectId',v_quiz.subject_id,'questions',
    (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.order_num) FROM public.quiz_questions x WHERE x.quiz_id=p_quiz_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.release_quiz_grading(p_user_id uuid,p_quiz_id uuid,p_token uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Match begin/finish lock order. Stale workers cannot release a newer lease.
  PERFORM 1 FROM public.quizzes WHERE id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  UPDATE public.quiz_generations SET lease_until=now()
    WHERE quiz_id=p_quiz_id AND user_id=p_user_id AND lease_token=p_token;
  IF FOUND THEN
    UPDATE public.quizzes SET status='review_required' WHERE id=p_quiz_id AND status='grading'
      AND EXISTS(SELECT 1 FROM public.quiz_questions WHERE quiz_id=p_quiz_id AND earned_score IS NULL AND grading_attempts>=3);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.begin_quiz_grading(uuid,uuid,jsonb),public.release_quiz_grading(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_quiz_grading(uuid,uuid,jsonb),public.release_quiz_grading(uuid,uuid,uuid) TO service_role;

-- Recover submissions hidden by the old completed-only history query.
UPDATE public.quizzes q SET status=CASE WHEN EXISTS(
  SELECT 1 FROM public.quiz_questions x WHERE x.quiz_id=q.id AND x.earned_score IS NULL AND x.grading_attempts>=3
) THEN 'review_required' ELSE 'grading' END
FROM public.quiz_generations g WHERE g.quiz_id=q.id AND g.submitted_answers IS NOT NULL AND q.status='pending';
CREATE INDEX IF NOT EXISTS quizzes_grading_owner ON public.quizzes(user_id,created_at) WHERE status='grading';
NOTIFY pgrst,'reload schema';
COMMIT;
