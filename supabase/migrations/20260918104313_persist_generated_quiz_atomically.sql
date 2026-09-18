BEGIN;

-- Only the trusted generation route may persist model output, using the same
-- authenticated owner/UUID that already reserved quota before invoking AI.
CREATE OR REPLACE FUNCTION public.quiz_persist_generated(
 p_user_id uuid,p_quiz_id uuid,p_subject_id uuid,p_chapter text,p_questions jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_reservation public.quiz_generations; q jsonb; v_index bigint; v_type text; v_id uuid;
BEGIN
 IF p_user_id IS NULL OR p_quiz_id IS NULL OR (p_chapter IS NOT NULL AND length(p_chapter)>500)
   OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'invalid_quiz_input' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_questions) NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'invalid_quiz_input' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_reservation FROM public.quiz_generations WHERE quiz_id=p_quiz_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND OR v_reservation.submitted_answers IS NOT NULL OR v_reservation.response IS NOT NULL THEN
   RAISE EXCEPTION 'quiz_reservation_required' USING ERRCODE='42501';
 END IF;
 IF EXISTS(SELECT 1 FROM public.quizzes WHERE id=p_quiz_id) THEN
   RAISE EXCEPTION 'quiz_already_exists' USING ERRCODE='23505';
 END IF;
 FOR q,v_index IN SELECT value,ordinality FROM jsonb_array_elements(p_questions) WITH ORDINALITY LOOP
   v_type:=q->>'question_type';
   IF jsonb_typeof(q) IS DISTINCT FROM 'object' OR v_type IS NULL OR v_type NOT IN ('mcq','short_answer','essay','calculation')
     OR jsonb_typeof(q->'id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(q->'question_text') IS DISTINCT FROM 'string' OR length(btrim(q->>'question_text'))=0
     OR jsonb_typeof(q->'correct_answer') IS DISTINCT FROM 'string' OR length(btrim(q->>'correct_answer'))=0
     OR (q->'explanation' IS NOT NULL AND jsonb_typeof(q->'explanation') NOT IN ('string','null'))
     OR q->>'order_num' IS DISTINCT FROM v_index::text
     OR (q ? 'quiz_id' AND q->>'quiz_id' IS DISTINCT FROM p_quiz_id::text) THEN
     RAISE EXCEPTION 'invalid_quiz_question' USING ERRCODE='22023';
   END IF;
   BEGIN v_id:=(q->>'id')::uuid;
   EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'invalid_quiz_question' USING ERRCODE='22023'; END;
   IF v_type='mcq' THEN
     IF q->>'correct_answer' NOT IN ('A','B','C','D') OR jsonb_typeof(q->'options') IS DISTINCT FROM 'object' THEN
       RAISE EXCEPTION 'invalid_quiz_question' USING ERRCODE='22023';
     END IF;
     IF EXISTS(SELECT 1 FROM unnest(ARRAY['A','B','C','D']) k WHERE jsonb_typeof(q->'options'->k) IS DISTINCT FROM 'string' OR length(btrim(q->'options'->>k))=0)
       OR (SELECT count(*) FROM jsonb_object_keys(q->'options'))<>4 THEN
       RAISE EXCEPTION 'invalid_quiz_question' USING ERRCODE='22023';
     END IF;
   ELSIF q->'options' IS NOT NULL AND jsonb_typeof(q->'options')<>'null' THEN
     RAISE EXCEPTION 'invalid_quiz_question' USING ERRCODE='22023';
   END IF;
 END LOOP;
 -- A failure in either insert aborts this entire RPC, including the quiz row.
 INSERT INTO public.quizzes(id,user_id,subject_id,chapter,question_count,status)
 VALUES(p_quiz_id,p_user_id,p_subject_id,p_chapter,jsonb_array_length(p_questions),'pending');
 INSERT INTO public.quiz_questions(id,quiz_id,question_text,question_type,options,correct_answer,explanation,max_score,order_num)
 SELECT (questions.q->>'id')::uuid,p_quiz_id,questions.q->>'question_text',questions.q->>'question_type',
   CASE WHEN questions.q->>'question_type'='mcq' THEN questions.q->'options' ELSE NULL END,
   questions.q->>'correct_answer',questions.q->>'explanation',
   CASE questions.q->>'question_type' WHEN 'mcq' THEN 1 WHEN 'short_answer' THEN 2 WHEN 'essay' THEN 5 WHEN 'calculation' THEN 3 END,
   questions.ordinality::integer
 FROM jsonb_array_elements(p_questions) WITH ORDINALITY AS questions(q,ordinality);
 RETURN p_quiz_id;
END;
$$;
REVOKE ALL ON FUNCTION public.quiz_persist_generated(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.quiz_persist_generated(uuid,uuid,uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
