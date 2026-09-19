-- All fixture accounts and requests roll back; disposable local database only.
BEGIN;
DO $$ BEGIN
  IF current_database() NOT LIKE '%test%' THEN RAISE EXCEPTION 'Disposable database required'; END IF;
END $$;
INSERT INTO auth.users(id) VALUES
 ('90000000-0000-4000-8000-000000000091'),
 ('90000000-0000-4000-8000-000000000092'),
 ('90000000-0000-4000-8000-000000000093');
INSERT INTO public.admin_memberships(user_id,role) VALUES
 ('90000000-0000-4000-8000-000000000091','owner'),
 ('90000000-0000-4000-8000-000000000092','payments');
INSERT INTO public.payment_admins(user_id) VALUES ('90000000-0000-4000-8000-000000000092');
UPDATE public.usage_limits SET daily_limit=0;
INSERT INTO public.daily_usage(user_id,feature,usage_date,count)
 VALUES ('90000000-0000-4000-8000-000000000091','chat',(now() AT TIME ZONE 'Africa/Khartoum')::date,100);
SET LOCAL ROLE authenticated;
DO $$
DECLARE actor uuid; feature_name text; r record; attempt integer;
BEGIN
  FOREACH actor IN ARRAY ARRAY['90000000-0000-4000-8000-000000000091'::uuid,'90000000-0000-4000-8000-000000000092'::uuid] LOOP
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    FOREACH feature_name IN ARRAY ARRAY['chat','quiz','guide'] LOOP
      FOR attempt IN 1..10 LOOP
        SELECT * INTO r FROM public.check_and_increment_usage(actor,feature_name);
        ASSERT r.allowed AND r.remaining=2147483647 AND r.daily_limit=2147483647, 'Admin quota was enforced';
      END LOOP;
    END LOOP;
    ASSERT (SELECT count(*) FROM public.get_usage_summary(actor) WHERE daily_limit=2147483647 AND remaining=2147483647)=3;
    SELECT * INTO r FROM public.reserve_quiz_generation(actor,gen_random_uuid());
    ASSERT r.allowed, 'Admin quiz reservation failed';
    BEGIN
      PERFORM public.check_and_increment_usage(actor,'invalid');
      RAISE EXCEPTION 'Invalid feature accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
    BEGIN
      PERFORM public.check_and_increment_usage(actor,NULL);
      RAISE EXCEPTION 'Null feature accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
    BEGIN
      PERFORM public.check_and_increment_usage('90000000-0000-4000-8000-000000000093','chat');
      RAISE EXCEPTION 'Admin could consume another user quota';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000093',true);
  PERFORM set_config('request.jwt.claims','{"user_metadata":{"role":"owner","preview":"student"}}',true);
  SELECT * INTO r FROM public.check_and_increment_usage('90000000-0000-4000-8000-000000000093','chat');
  ASSERT NOT r.allowed AND r.daily_limit=0, 'Student metadata granted unlimited access';
  BEGIN
    PERFORM public.check_and_increment_usage('90000000-0000-4000-8000-000000000091','chat');
    RAISE EXCEPTION 'Student impersonated an admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.admin_memberships(user_id,role) VALUES ('90000000-0000-4000-8000-000000000093','owner');
    RAISE EXCEPTION 'Student granted self membership';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count FROM public.daily_usage WHERE user_id='90000000-0000-4000-8000-000000000091' AND feature='chat')=100, 'Admin usage was charged';
  ASSERT NOT EXISTS (SELECT FROM public.daily_usage WHERE user_id='90000000-0000-4000-8000-000000000092');
  ASSERT (SELECT count(*) FROM public.quiz_generations WHERE user_id IN ('90000000-0000-4000-8000-000000000091','90000000-0000-4000-8000-000000000092'))=2;
END $$;

-- An unlimited reservation still authorizes the normal grading workflow.
INSERT INTO public.quizzes(id,user_id,question_count)
 SELECT quiz_id,user_id,1 FROM public.quiz_generations WHERE user_id='90000000-0000-4000-8000-000000000091';
INSERT INTO public.quiz_questions(id,quiz_id,question_text,correct_answer,max_score,order_num)
 SELECT gen_random_uuid(),id,'Synthetic admin preview','A',1,1 FROM public.quizzes WHERE user_id='90000000-0000-4000-8000-000000000091';
DO $$
DECLARE quiz uuid; question uuid; job jsonb; token uuid; result jsonb;
BEGIN
  SELECT q.id,x.id INTO quiz,question FROM public.quizzes q JOIN public.quiz_questions x ON x.quiz_id=q.id WHERE q.user_id='90000000-0000-4000-8000-000000000091';
  job := public.begin_quiz_grading('90000000-0000-4000-8000-000000000091',quiz,jsonb_build_array(jsonb_build_object('questionId',question,'answer','A')));
  ASSERT job->>'state'='acquired';
  token := (job->>'token')::uuid;
  PERFORM public.save_quiz_question_score('90000000-0000-4000-8000-000000000091',quiz,token,question,1,'Correct');
  result := public.finish_quiz_grading('90000000-0000-4000-8000-000000000091',quiz,token);
  ASSERT (result->>'score')::integer=100, 'Admin quiz could not be completed';
END $$;

-- Membership revocation takes effect on the next call, even with a legacy row.
DELETE FROM public.admin_memberships WHERE user_id='90000000-0000-4000-8000-000000000092';
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000092',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.check_and_increment_usage('90000000-0000-4000-8000-000000000092','chat');
  ASSERT NOT r.allowed AND r.daily_limit=0, 'Revoked admin retained unlimited access';
  ASSERT NOT EXISTS (SELECT FROM public.get_usage_summary('90000000-0000-4000-8000-000000000092') WHERE daily_limit=2147483647);
END $$;
RESET ROLE;
ROLLBACK;
