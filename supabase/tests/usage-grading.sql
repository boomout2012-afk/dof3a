-- Disposable database only. All fixtures and config changes roll back.
BEGIN;
DO $$ BEGIN
  IF current_database() NOT LIKE '%test%' THEN RAISE EXCEPTION 'Run usage/grading checks only in a disposable test database'; END IF;
END $$;
INSERT INTO auth.users(id) VALUES('00000000-0000-4000-8000-000000000031'),('00000000-0000-4000-8000-000000000032') ON CONFLICT DO NOTHING;
UPDATE public.usage_limits SET daily_limit=2 WHERE feature IN ('chat','quiz','guide');
DELETE FROM public.daily_usage WHERE user_id IN ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000032');
INSERT INTO public.daily_usage(user_id,feature,usage_date,count) VALUES('00000000-0000-4000-8000-000000000031','chat',(now() AT TIME ZONE 'Africa/Khartoum')::date-1,2);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000031',true);
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.used=0 AND r.remaining=2, 'Yesterday must not consume today allowance';
  SELECT * INTO r FROM public.check_and_increment_usage('00000000-0000-4000-8000-000000000031','chat');
  ASSERT r.allowed AND r.remaining=1;
  SELECT * INTO r FROM public.check_and_increment_usage('00000000-0000-4000-8000-000000000031','chat');
  ASSERT r.allowed AND r.remaining=0;
  SELECT * INTO r FROM public.check_and_increment_usage('00000000-0000-4000-8000-000000000031','chat');
  ASSERT NOT r.allowed AND r.remaining=0;
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.used=2, 'Over-limit calls must not increase counters';
  BEGIN
    PERFORM public.check_and_increment_usage('00000000-0000-4000-8000-000000000032','chat');
    RAISE EXCEPTION 'Cross-user quota call allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.daily_usage(user_id,feature,usage_date,count) VALUES('00000000-0000-4000-8000-000000000031','guide',CURRENT_DATE,0);
    RAISE EXCEPTION 'Direct counter write allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.quizzes(id,user_id) VALUES('00000000-0000-4000-8000-000000000039','00000000-0000-4000-8000-000000000031');
    RAISE EXCEPTION 'Forged quiz write allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033','[]');
    RAISE EXCEPTION 'Client privileged grading call allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.reserve_quiz_generation('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033');
END $$;
RESET ROLE;
INSERT INTO public.quizzes(id,user_id,question_count) VALUES
  ('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000031',2),
  ('00000000-0000-4000-8000-000000000037','00000000-0000-4000-8000-000000000031',0);
INSERT INTO public.quiz_questions(id,quiz_id,question_text,question_type,correct_answer,max_score,order_num) VALUES
 ('00000000-0000-4000-8000-000000000034','00000000-0000-4000-8000-000000000033','MCQ','mcq','A',1,1),
 ('00000000-0000-4000-8000-000000000035','00000000-0000-4000-8000-000000000033','Essay','essay','Model',5,2);
SET LOCAL ROLE service_role;
DO $$ DECLARE r jsonb; v_token uuid; v_answers jsonb := '[{"questionId":"00000000-0000-4000-8000-000000000034","answer":"A"},{"questionId":"00000000-0000-4000-8000-000000000035","answer":"Answer"}]'; BEGIN
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000033',v_answers);
  ASSERT r->>'state'='not_found', 'Cross-owner grading allowed';
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000037','[]');
  ASSERT r->>'state'='regenerate', 'Legacy pending must require regeneration';
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_answers);
  ASSERT r->>'state'='acquired';
  v_token := (r->>'token')::uuid;
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_answers);
  ASSERT r->>'state'='in_progress', 'Second lease must not start AI work';
  PERFORM public.save_quiz_question_score('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_token,'00000000-0000-4000-8000-000000000034',1,NULL);
  PERFORM public.release_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_token);
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',jsonb_set(v_answers,'{1,answer}','"Changed"'));
  ASSERT r->>'state'='answers_changed', 'Frozen answers must remain immutable';
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_answers);
  ASSERT r->>'state'='acquired' AND (r->'questions'->0->>'earned_score')::numeric=1, 'Resume must retain saved scoring';
  v_token := (r->>'token')::uuid;
  ASSERT public.prepare_quiz_question('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_token,'00000000-0000-4000-8000-000000000035');
  PERFORM public.save_quiz_question_score('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_token,'00000000-0000-4000-8000-000000000035',4,'Score: 4/5');
  r := public.finish_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_token);
  ASSERT (r->>'score')::integer=83, 'Weighted score must include every question';
  r := public.begin_quiz_grading('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033',v_answers);
  ASSERT r->>'state'='completed' AND (r->'result'->>'score')::integer=83, 'Completed retries must return cached result';
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='quiz';
  ASSERT r.used=1, 'Generation and all grading retries must consume only one quiz unit';
END $$;
RESET ROLE;
-- Entitlement lookup uses the immutable grant snapshot and current validity window.
INSERT INTO public.payment_orders(id,user_id,account_id,plan_id,snapshot,bank,destination_identity,expires_at)
SELECT '00000000-0000-4000-8000-000000000038','00000000-0000-4000-8000-000000000031',id,'premium_monthly','{}','bok','usage-test',now()+interval '1 hour'
FROM public.payment_bank_accounts WHERE bank='bok' LIMIT 1;
INSERT INTO public.subscription_grants(order_id,user_id,accepted_at,starts_at,expires_at,duration_days,limits)
VALUES('00000000-0000-4000-8000-000000000038','00000000-0000-4000-8000-000000000031',now(),now()-interval '1 hour',now()+interval '1 hour',30,'{"chat":7,"quiz":4,"guide":3}');
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.daily_limit=7 AND r.used=2 AND r.remaining=5, 'Active paid grant must lift the same counter limit';
END $$;
RESET ROLE;
UPDATE public.subscription_grants SET revoked_at=now() WHERE order_id='00000000-0000-4000-8000-000000000038';
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.daily_limit=2 AND r.remaining=0, 'Revocation must restore free allowance without resetting usage';
END $$;
RESET ROLE;
UPDATE public.subscription_grants SET revoked_at=NULL,expires_at=now()-interval '1 minute' WHERE order_id='00000000-0000-4000-8000-000000000038';
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.daily_limit=2, 'Expired grants must not enable paid limits';
END $$;
RESET ROLE;
UPDATE public.subscription_grants SET starts_at=now()+interval '1 minute',expires_at=now()+interval '1 hour' WHERE order_id='00000000-0000-4000-8000-000000000038';
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000031') WHERE feature='chat';
  ASSERT r.daily_limit=2, 'Future grants must not begin early';
END $$;
RESET ROLE;
ROLLBACK;
