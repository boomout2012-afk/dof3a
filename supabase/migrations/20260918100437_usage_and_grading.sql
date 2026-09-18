-- Existing free limits are preserved; paid grants supplement them while active.
BEGIN;
CREATE TABLE IF NOT EXISTS public.usage_limits (
  feature text PRIMARY KEY CHECK (feature IN ('chat','quiz','guide')),
  daily_limit integer NOT NULL CHECK (daily_limit >= 0)
);
CREATE TABLE IF NOT EXISTS public.daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('chat','quiz','guide')),
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Khartoum')::date,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, feature, usage_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS usage_limits_feature_unique ON public.usage_limits(feature);
CREATE UNIQUE INDEX IF NOT EXISTS daily_usage_user_feature_day_unique ON public.daily_usage(user_id,feature,usage_date);
INSERT INTO public.usage_limits(feature,daily_limit) VALUES ('chat',5),('quiz',2),('guide',2) ON CONFLICT(feature) DO NOTHING;
ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT tablename,policyname FROM pg_policies WHERE schemaname='public' AND tablename IN ('usage_limits','daily_usage') LOOP
    EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,p.tablename);
  END LOOP;
END $$;
REVOKE ALL ON public.usage_limits, public.daily_usage FROM anon, authenticated;
GRANT SELECT ON public.usage_limits, public.daily_usage TO authenticated;
GRANT ALL ON public.usage_limits, public.daily_usage TO service_role;
DROP POLICY IF EXISTS usage_limits_read ON public.usage_limits;
CREATE POLICY usage_limits_read ON public.usage_limits FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS daily_usage_own_read ON public.daily_usage;
CREATE POLICY daily_usage_own_read ON public.daily_usage FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.effective_usage_limit(p_user_id uuid,p_feature text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT greatest(l.daily_limit, coalesce((
    SELECT max((g.limits ->> p_feature)::integer) FROM public.subscription_grants g
    WHERE g.user_id=p_user_id AND g.revoked_at IS NULL
      AND g.starts_at<=now() AND g.expires_at>now()
  ),0)) FROM public.usage_limits l WHERE l.feature=p_feature;
$$;
REVOKE ALL ON FUNCTION public.effective_usage_limit(uuid,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_and_increment_usage(p_user_id uuid,p_feature text)
RETURNS TABLE(allowed boolean,remaining integer,daily_limit integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_limit integer; v_count integer; v_day date := (now() AT TIME ZONE 'Africa/Khartoum')::date;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  IF p_feature NOT IN ('chat','quiz','guide') THEN RAISE EXCEPTION 'Invalid feature' USING ERRCODE='22023'; END IF;
  v_limit := public.effective_usage_limit(p_user_id,p_feature);
  IF v_limit IS NULL THEN RAISE EXCEPTION 'Missing usage configuration'; END IF;
  INSERT INTO public.daily_usage(user_id,feature,usage_date,count) VALUES(p_user_id,p_feature,v_day,0) ON CONFLICT(user_id,feature,usage_date) DO NOTHING;
  SELECT d.count INTO v_count FROM public.daily_usage d WHERE d.user_id=p_user_id AND d.feature=p_feature AND d.usage_date=v_day FOR UPDATE;
  IF v_count>=v_limit THEN RETURN QUERY SELECT false,0,v_limit; RETURN; END IF;
  UPDATE public.daily_usage d SET count=d.count+1 WHERE d.user_id=p_user_id AND d.feature=p_feature AND d.usage_date=v_day;
  RETURN QUERY SELECT true,v_limit-v_count-1,v_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.check_and_increment_usage(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.check_and_increment_usage(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_usage_summary(p_user_id uuid)
RETURNS TABLE(feature text,used integer,daily_limit integer,remaining integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT l.feature,coalesce(d.count,0),public.effective_usage_limit(p_user_id,l.feature),
    greatest(0,public.effective_usage_limit(p_user_id,l.feature)-coalesce(d.count,0))
  FROM public.usage_limits l LEFT JOIN public.daily_usage d ON d.user_id=p_user_id AND d.feature=l.feature
    AND d.usage_date=(now() AT TIME ZONE 'Africa/Khartoum')::date
  WHERE l.feature IN ('chat','quiz','guide');
END;
$$;
REVOKE ALL ON FUNCTION public.get_usage_summary(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(uuid) TO authenticated;

-- Generation reservations cannot be fabricated by direct table writes. One reservation
-- pays for generation and one immutable set of submitted answers, including retry recovery.
CREATE TABLE IF NOT EXISTS public.quiz_generations (
  quiz_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_answers jsonb,
  lease_token uuid,
  lease_until timestamptz,
  response jsonb
);
ALTER TABLE public.quiz_generations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_generations FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.quiz_generations TO service_role;
ALTER TABLE public.quiz_questions ADD COLUMN IF NOT EXISTS earned_score numeric;
ALTER TABLE public.quiz_questions ADD COLUMN IF NOT EXISTS grading_attempts integer NOT NULL DEFAULT 0;
-- Direct owner writes would permit fabricated questions or resetting completed quizzes.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT tablename,policyname FROM pg_policies WHERE schemaname='public'
    AND tablename IN ('quizzes','quiz_questions') AND cmd IN ('ALL','INSERT','UPDATE','DELETE') LOOP
    EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,p.tablename);
  END LOOP;
END $$;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.quizzes,public.quiz_questions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.quizzes,public.quiz_questions TO authenticated;
GRANT ALL ON public.quizzes,public.quiz_questions TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_quiz_generation(p_user_id uuid,p_quiz_id uuid)
RETURNS TABLE(allowed boolean,remaining integer,daily_limit integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result record;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  -- Reusing a reservation ID aborts the transaction, including any quota increment.
  IF EXISTS(SELECT 1 FROM public.quizzes WHERE id=p_quiz_id) THEN RAISE EXCEPTION 'Quiz already exists'; END IF;
  INSERT INTO public.quiz_generations(quiz_id,user_id) VALUES(p_quiz_id,p_user_id);
  SELECT * INTO v_result FROM public.check_and_increment_usage(p_user_id,'quiz');
  IF NOT v_result.allowed THEN DELETE FROM public.quiz_generations WHERE quiz_id=p_quiz_id; END IF;
  RETURN QUERY SELECT v_result.allowed,v_result.remaining,v_result.daily_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_quiz_generation(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reserve_quiz_generation(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_result_json(p_quiz_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('quizId',q.id,'score',q.score,'totalQuestions',(SELECT count(*) FROM public.quiz_questions x WHERE x.quiz_id=q.id),
    'correctCount',(SELECT count(*) FROM public.quiz_questions x WHERE x.quiz_id=q.id AND x.question_type='mcq' AND x.user_answer=x.correct_answer),
    'questions',coalesce((SELECT jsonb_agg(to_jsonb(x) || jsonb_build_object(
      'score',coalesce(x.earned_score,CASE WHEN x.question_type='mcq' THEN CASE WHEN x.user_answer=x.correct_answer THEN x.max_score ELSE 0 END ELSE NULL END),
      'maxScore',x.max_score,'feedback',x.grading_feedback) ORDER BY x.order_num) FROM public.quiz_questions x WHERE x.quiz_id=q.id),'[]'::jsonb))
  FROM public.quizzes q WHERE q.id=p_quiz_id;
$$;
REVOKE ALL ON FUNCTION public.quiz_result_json(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.begin_quiz_grading(p_user_id uuid,p_quiz_id uuid,p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_quiz public.quizzes; v_job public.quiz_generations; v_answers jsonb; v_token uuid;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','not_found'); END IF;
  SELECT * INTO v_job FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  IF v_quiz.status='completed' THEN RETURN jsonb_build_object('state','completed','result',coalesce(v_job.response,public.quiz_result_json(p_quiz_id))); END IF;
  IF v_job.quiz_id IS NULL THEN RETURN jsonb_build_object('state','regenerate'); END IF;
  IF jsonb_typeof(p_answers)<>'array' OR jsonb_array_length(p_answers)>20 THEN RETURN jsonb_build_object('state','invalid_answers'); END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_answers) a WHERE jsonb_typeof(a->'answer')<>'string' OR length(a->>'answer')>10000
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
  RETURN jsonb_build_object('state','acquired','token',v_token,'subjectId',v_quiz.subject_id,'questions',
    (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.order_num) FROM public.quiz_questions x WHERE x.quiz_id=p_quiz_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.prepare_quiz_question(p_user_id uuid,p_quiz_id uuid,p_token uuid,p_question_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  PERFORM 1 FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id AND lease_token=p_token AND lease_until>now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grading lease lost'; END IF;
  UPDATE public.quiz_questions SET grading_attempts=grading_attempts+1
    WHERE id=p_question_id AND quiz_id=p_quiz_id AND earned_score IS NULL AND grading_attempts<3;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count=1;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_quiz_question_score(p_user_id uuid,p_quiz_id uuid,p_token uuid,p_question_id uuid,p_score numeric,p_feedback text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id AND lease_token=p_token AND lease_until>now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grading lease lost'; END IF;
  UPDATE public.quiz_questions SET earned_score=p_score,grading_feedback=p_feedback
    WHERE id=p_question_id AND quiz_id=p_quiz_id AND earned_score IS NULL AND p_score>=0 AND p_score<=max_score;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid question score'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_quiz_grading(p_user_id uuid,p_quiz_id uuid,p_token uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.quiz_generations SET lease_until=now() WHERE quiz_id=p_quiz_id AND user_id=p_user_id AND lease_token=p_token;
$$;

CREATE OR REPLACE FUNCTION public.finish_quiz_grading(p_user_id uuid,p_quiz_id uuid,p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_score integer; v_subject uuid; v_result jsonb;
BEGIN
  -- Match begin_quiz_grading lock order to avoid a retry/completion deadlock.
  PERFORM 1 FROM public.quizzes WHERE id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
  PERFORM 1 FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id AND lease_token=p_token AND lease_until>now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grading lease lost'; END IF;
  IF EXISTS(SELECT 1 FROM public.quiz_questions WHERE quiz_id=p_quiz_id AND earned_score IS NULL) THEN RAISE EXCEPTION 'Grading incomplete'; END IF;
  SELECT round(coalesce(sum(earned_score)/nullif(sum(max_score),0),0)*100)::integer INTO v_score FROM public.quiz_questions WHERE quiz_id=p_quiz_id;
  UPDATE public.quizzes SET status='completed',score=v_score WHERE id=p_quiz_id AND user_id=p_user_id RETURNING subject_id INTO v_subject;
  v_result := public.quiz_result_json(p_quiz_id);
  UPDATE public.quiz_generations SET response=v_result,lease_until=NULL,lease_token=NULL WHERE quiz_id=p_quiz_id;
  IF v_subject IS NOT NULL THEN
    INSERT INTO public.activity_log(user_id,activity_type,subject_id,title,metadata)
      VALUES(p_user_id,'quiz',v_subject,'Quiz - ' || v_score || '%',jsonb_build_object('quizId',p_quiz_id,'score',v_score));
    INSERT INTO public.subject_progress(user_id,subject_id,total_quizzes,avg_quiz_score,last_activity_at)
      VALUES(p_user_id,v_subject,1,v_score,now()) ON CONFLICT(user_id,subject_id) DO UPDATE SET
      avg_quiz_score=(coalesce(subject_progress.avg_quiz_score,0)*coalesce(subject_progress.total_quizzes,0)+excluded.avg_quiz_score)/(coalesce(subject_progress.total_quizzes,0)+1),
      total_quizzes=coalesce(subject_progress.total_quizzes,0)+1,last_activity_at=now();
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_quiz_grading(uuid,uuid,jsonb),public.prepare_quiz_question(uuid,uuid,uuid,uuid),public.save_quiz_question_score(uuid,uuid,uuid,uuid,numeric,text),public.release_quiz_grading(uuid,uuid,uuid),public.finish_quiz_grading(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_quiz_grading(uuid,uuid,jsonb),public.prepare_quiz_question(uuid,uuid,uuid,uuid),public.save_quiz_question_score(uuid,uuid,uuid,uuid,numeric,text),public.release_quiz_grading(uuid,uuid,uuid),public.finish_quiz_grading(uuid,uuid,uuid) TO service_role;
COMMIT;
