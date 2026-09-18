-- Disposable database only. Every fixture rolls back; production is rejected.
BEGIN;
DO $$ BEGIN
 IF current_database() NOT LIKE '%test%' THEN RAISE EXCEPTION 'Requires disposable test database'; END IF;
END $$;
INSERT INTO auth.users(id) VALUES('71000000-0000-4000-8000-000000000001'),('71000000-0000-4000-8000-000000000002');
INSERT INTO public.quiz_generations(quiz_id,user_id)
 SELECT ('72000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'71000000-0000-4000-8000-000000000001'::uuid FROM generate_series(1,8) n;
CREATE TEMP TABLE quiz_fixture(value jsonb);
INSERT INTO quiz_fixture VALUES('[
 {"id":"73000000-0000-4000-8000-000000000001","question_type":"mcq","question_text":"Pick one","correct_answer":"A","options":{"A":"One","B":"Two","C":"Three","D":"Four"},"explanation":"Because","max_score":999,"order_num":1},
 {"id":"73000000-0000-4000-8000-000000000002","question_type":"short_answer","question_text":"Explain","correct_answer":"Reference answer","options":null,"order_num":2},
 {"id":"73000000-0000-4000-8000-000000000003","question_type":"essay","question_text":"Discuss","correct_answer":"Complete reference","options":null,"order_num":3},
 {"id":"73000000-0000-4000-8000-000000000004","question_type":"calculation","question_text":"Compute","correct_answer":"42","options":null,"order_num":4}
]');
GRANT SELECT ON quiz_fixture TO service_role;
SET LOCAL ROLE service_role;
SELECT public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001',NULL,'Synthetic chapter',(SELECT value FROM quiz_fixture));
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.quizzes WHERE id='72000000-0000-4000-8000-000000000001' AND user_id='71000000-0000-4000-8000-000000000001' AND question_count=4 AND status='pending')<>1 THEN RAISE EXCEPTION 'Quiz not saved'; END IF;
 IF (SELECT array_agg(max_score ORDER BY order_num) FROM public.quiz_questions WHERE quiz_id='72000000-0000-4000-8000-000000000001')<>ARRAY[1,2,5,3]::numeric[] THEN RAISE EXCEPTION 'Scores not server authoritative'; END IF;
 IF has_function_privilege('anon','public.quiz_persist_generated(uuid,uuid,uuid,text,jsonb)','EXECUTE')
   OR has_function_privilege('authenticated','public.quiz_persist_generated(uuid,uuid,uuid,text,jsonb)','EXECUTE')
   OR NOT has_function_privilege('service_role','public.quiz_persist_generated(uuid,uuid,uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Incorrect RPC permissions'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000005',NULL,NULL,'[]');
  RAISE EXCEPTION 'Student RPC call unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$ DECLARE q jsonb; BEGIN
 SELECT value INTO q FROM quiz_fixture;
 -- Existing question IDs cause a real unique failure AFTER the quiz insert.
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000002',NULL,NULL,q);
  RAISE EXCEPTION 'Duplicate question IDs unexpectedly saved';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000003',NULL,NULL,q);
  RAISE EXCEPTION 'Cross-owner reservation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000099',NULL,NULL,q);
  RAISE EXCEPTION 'Missing reservation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,'[]');
  RAISE EXCEPTION 'Empty questions accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{0,correct_answer}','"Z"'));
  RAISE EXCEPTION 'Invalid MCQ answer accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{0,options}','{}'));
  RAISE EXCEPTION 'Invalid MCQ options accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{1,correct_answer}','" "'));
  RAISE EXCEPTION 'Empty model answer accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{0,order_num}','9'));
  RAISE EXCEPTION 'Invalid question sequence accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{0,id}','"invalid-uuid"'));
  RAISE EXCEPTION 'Invalid question UUID accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000004',NULL,NULL,jsonb_set(q,'{0,question_type}','"unknown"'));
  RAISE EXCEPTION 'Unknown question type accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.quiz_persist_generated('71000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001',NULL,NULL,q);
  RAISE EXCEPTION 'Existing quiz overwritten';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.quizzes WHERE id::text LIKE '72000000-%')<>1 THEN RAISE EXCEPTION 'Partial quiz persisted after failure'; END IF;
 IF (SELECT count(*) FROM public.quiz_questions WHERE id::text LIKE '73000000-%')<>4 THEN RAISE EXCEPTION 'Partial questions persisted after failure'; END IF;
 IF (SELECT count(*) FROM public.quiz_generations WHERE quiz_id::text LIKE '72000000-%')<>8 THEN RAISE EXCEPTION 'Quota reservation unexpectedly removed'; END IF;
END $$;
ROLLBACK;
