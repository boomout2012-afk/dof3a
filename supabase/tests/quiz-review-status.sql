BEGIN;
DO $$ BEGIN
  IF current_database() NOT LIKE '%test%' THEN RAISE EXCEPTION 'Disposable database required'; END IF;
END $$;
INSERT INTO auth.users(id) VALUES ('91000000-0000-4000-8000-000000000001');
INSERT INTO public.quizzes(id,user_id,question_count) VALUES
 ('91000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001',2),
 ('91000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001',1);
INSERT INTO public.quiz_generations(quiz_id,user_id) SELECT id,user_id FROM public.quizzes WHERE user_id='91000000-0000-4000-8000-000000000001';
INSERT INTO public.quiz_questions(id,quiz_id,question_text,question_type,correct_answer,max_score,order_num) VALUES
 ('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000002','Question','mcq','A',1,1),
 ('91000000-0000-4000-8000-000000000005','91000000-0000-4000-8000-000000000002','Question','essay','Model answer',2,2),
 ('91000000-0000-4000-8000-000000000006','91000000-0000-4000-8000-000000000003','Question','essay','Model answer',2,1);
SET LOCAL ROLE service_role;
DO $$
DECLARE actor uuid:='91000000-0000-4000-8000-000000000001'; quiz uuid:='91000000-0000-4000-8000-000000000002';
  r jsonb; first_token uuid; token uuid;
BEGIN
  r:=public.begin_quiz_grading(actor,quiz,NULL);
  ASSERT r->>'state'='invalid_answers', 'Resume submitted an untouched exam';
  ASSERT (SELECT status FROM public.quizzes WHERE id=quiz)='pending';
  r:=public.begin_quiz_grading(actor,quiz,'[{"questionId":"91000000-0000-4000-8000-000000000004","answer":"A"},{"questionId":"91000000-0000-4000-8000-000000000005","answer":"Saved essay"}]');
  ASSERT r->>'state'='acquired';
  first_token:=(r->>'token')::uuid;
  ASSERT (SELECT status FROM public.quizzes WHERE id=quiz)='grading', 'Accepted exam missing review status';
  ASSERT (SELECT user_answer FROM public.quiz_questions WHERE id='91000000-0000-4000-8000-000000000005')='Saved essay';
  r:=public.begin_quiz_grading(actor,quiz,NULL);
  ASSERT r->>'state'='in_progress', 'Duplicate worker permitted';
  PERFORM public.save_quiz_question_score(actor,quiz,first_token,'91000000-0000-4000-8000-000000000004',1,NULL);
  PERFORM public.release_quiz_grading(actor,quiz,first_token);
  r:=public.begin_quiz_grading(actor,quiz,NULL);
  ASSERT r->>'state'='acquired';
  ASSERT (r->'questions'->0->>'earned_score')::numeric=1, 'Resume lost saved score';
  ASSERT r->'questions'->1->>'user_answer'='Saved essay', 'Resume lost answers';
  token:=(r->>'token')::uuid;
  ASSERT token<>first_token;
  PERFORM public.release_quiz_grading(actor,quiz,first_token);
  ASSERT (SELECT lease_until>now() FROM public.quiz_generations WHERE quiz_id=quiz), 'Stale worker released current lease';
  PERFORM public.save_quiz_question_score(actor,quiz,token,'91000000-0000-4000-8000-000000000005',2,'Score: 2/2');
  r:=public.finish_quiz_grading(actor,quiz,token);
  ASSERT (r->>'score')::integer=100;
  ASSERT (SELECT status FROM public.quizzes WHERE id=quiz)='completed';
  r:=public.begin_quiz_grading(actor,quiz,NULL);
  ASSERT r->>'state'='completed';
  ASSERT NOT EXISTS(SELECT FROM public.daily_usage WHERE user_id=actor), 'Review consumed extra usage';

  quiz:='91000000-0000-4000-8000-000000000003';
  r:=public.begin_quiz_grading(actor,quiz,'[{"questionId":"91000000-0000-4000-8000-000000000006","answer":"Saved answer"}]');
  token:=(r->>'token')::uuid;
  PERFORM public.prepare_quiz_question(actor,quiz,token,'91000000-0000-4000-8000-000000000006');
  PERFORM public.prepare_quiz_question(actor,quiz,token,'91000000-0000-4000-8000-000000000006');
  PERFORM public.prepare_quiz_question(actor,quiz,token,'91000000-0000-4000-8000-000000000006');
  PERFORM public.release_quiz_grading(actor,quiz,token);
  ASSERT (SELECT status FROM public.quizzes WHERE id=quiz)='review_required';
  r:=public.begin_quiz_grading(actor,quiz,NULL);
  ASSERT r->>'state'='review_required', 'Exhausted review retried forever';
  ASSERT (SELECT user_answer FROM public.quiz_questions WHERE quiz_id=quiz)='Saved answer';
END $$;
RESET ROLE;
ROLLBACK;
