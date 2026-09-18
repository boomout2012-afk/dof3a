-- Disposable database only. All fixtures and quota mutations roll back.
BEGIN;
DO $$
DECLARE schema_name text; function_signature text; role_name text; function_oid oid;
BEGIN
  IF current_database() NOT LIKE '%test%' THEN
    RAISE EXCEPTION 'Private usage checks require a disposable test database';
  END IF;
  ASSERT NOT has_schema_privilege('anon','app_private','USAGE');
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    ASSERT NOT has_schema_privilege(role_name,'app_private','CREATE'), 'Client role can create private objects';
  END LOOP;
  ASSERT has_schema_privilege('authenticated','app_private','USAGE');
  ASSERT has_schema_privilege('service_role','app_private','USAGE');
  ASSERT NOT has_function_privilege('authenticated','public.effective_usage_limit(uuid,text)','EXECUTE');
  ASSERT NOT has_function_privilege('anon','public.effective_usage_limit(uuid,text)','EXECUTE');
  FOREACH schema_name IN ARRAY ARRAY['public','app_private'] LOOP
    FOREACH function_signature IN ARRAY ARRAY[
      'check_and_increment_usage(uuid,text)','get_usage_summary(uuid)','reserve_quiz_generation(uuid,uuid)'
    ] LOOP
      function_oid:=to_regprocedure(schema_name||'.'||function_signature);
      ASSERT function_oid IS NOT NULL;
      ASSERT (SELECT prosecdef=(schema_name='app_private') FROM pg_proc WHERE oid=function_oid), 'Unexpected function privilege mode';
      ASSERT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=function_oid), 'Function search_path is not empty';
      ASSERT NOT has_function_privilege('anon',function_oid,'EXECUTE');
      ASSERT has_function_privilege('authenticated',function_oid,'EXECUTE');
      ASSERT has_function_privilege('service_role',function_oid,'EXECUTE');
      ASSERT NOT EXISTS (
        SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE p.oid=function_oid AND a.grantee=0 AND a.privilege_type='EXECUTE'
      ), 'PUBLIC retains function execution';
    END LOOP;
  END LOOP;
END;
$$;

INSERT INTO auth.users(id) VALUES
 ('00000000-0000-4000-8000-000000000081'),('00000000-0000-4000-8000-000000000082');
UPDATE public.usage_limits SET daily_limit=2;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000081',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE namespace text; r record;
BEGIN
  SELECT * INTO r FROM public.check_and_increment_usage('00000000-0000-4000-8000-000000000081','chat');
  ASSERT r.allowed AND r.remaining=1 AND r.daily_limit=2;
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000081') WHERE feature='chat';
  ASSERT r.used=1 AND r.remaining=1;
  SELECT * INTO r FROM public.reserve_quiz_generation('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000083');
  ASSERT r.allowed AND r.remaining=1;
  -- A duplicate reservation rolls back any attempted additional quota mutation.
  BEGIN
    PERFORM public.reserve_quiz_generation('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000083');
    RAISE EXCEPTION 'Duplicate reservation was accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  SELECT * INTO r FROM public.get_usage_summary('00000000-0000-4000-8000-000000000081') WHERE feature='quiz';
  ASSERT r.used=1;

  -- Even direct SQL access to a private implementation retains the ownership guard.
  FOREACH namespace IN ARRAY ARRAY['public','app_private'] LOOP
    BEGIN
      EXECUTE format('SELECT * FROM %I.get_usage_summary($1)',namespace) USING '00000000-0000-4000-8000-000000000082'::uuid;
      RAISE EXCEPTION 'Cross-user summary allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.check_and_increment_usage($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000082'::uuid,'chat';
      RAISE EXCEPTION 'Cross-user quota increment allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.reserve_quiz_generation($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000082'::uuid,'00000000-0000-4000-8000-000000000084'::uuid;
      RAISE EXCEPTION 'Cross-user reservation allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  BEGIN
    INSERT INTO public.daily_usage(user_id,feature,usage_date,count) VALUES('00000000-0000-4000-8000-000000000081','guide',CURRENT_DATE,0);
    RAISE EXCEPTION 'Direct usage insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.daily_usage SET count=0 WHERE user_id='00000000-0000-4000-8000-000000000081';
    RAISE EXCEPTION 'Direct usage update allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM public.daily_usage WHERE user_id='00000000-0000-4000-8000-000000000081';
    RAISE EXCEPTION 'Direct usage delete allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    EXECUTE 'CREATE TABLE app_private.client_created(value integer)';
    RAISE EXCEPTION 'Private schema creation allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.effective_usage_limit('00000000-0000-4000-8000-000000000082','chat');
    RAISE EXCEPTION 'Private entitlement helper became client callable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;

SELECT set_config('request.jwt.claim.sub','',true);
DO $$
DECLARE namespace text;
BEGIN
  FOREACH namespace IN ARRAY ARRAY['public','app_private'] LOOP
    BEGIN
      EXECUTE format('SELECT * FROM %I.get_usage_summary($1)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid;
      RAISE EXCEPTION 'Summary without authentication allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.check_and_increment_usage($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid,'chat';
      RAISE EXCEPTION 'Increment without authentication allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.reserve_quiz_generation($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid,'00000000-0000-4000-8000-000000000084'::uuid;
      RAISE EXCEPTION 'Reservation without authentication allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END;
$$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$
DECLARE namespace text;
BEGIN
  FOREACH namespace IN ARRAY ARRAY['public','app_private'] LOOP
    BEGIN
      EXECUTE format('SELECT * FROM %I.get_usage_summary($1)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid;
      RAISE EXCEPTION 'Anonymous summary allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.check_and_increment_usage($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid,'chat';
      RAISE EXCEPTION 'Anonymous quota mutation allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('SELECT * FROM %I.reserve_quiz_generation($1,$2)',namespace) USING '00000000-0000-4000-8000-000000000081'::uuid,'00000000-0000-4000-8000-000000000084'::uuid;
      RAISE EXCEPTION 'Anonymous reservation allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM public.daily_usage WHERE user_id='00000000-0000-4000-8000-000000000082');
  ASSERT NOT EXISTS (SELECT 1 FROM public.quiz_generations WHERE quiz_id='00000000-0000-4000-8000-000000000084');
END;
$$;
ROLLBACK;
