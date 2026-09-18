-- Disposable integration database only. Temporary grants, fixtures and the
-- intentionally unsafe permissive policies below are all rolled back.
BEGIN;
DO $$
DECLARE table_name text; client_role text; update_column text; row_count bigint; expected_count bigint;
  affected bigint; sample jsonb; p record;
BEGIN
  IF current_database() NOT LIKE 'payments_test_%' THEN
    RAISE EXCEPTION 'Server-only policy checks require a disposable payment test database';
  END IF;
  ASSERT (SELECT rolbypassrls FROM pg_roles WHERE rolname='service_role'), 'Service role must exercise BYPASSRLS';
  INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-000000000091');
  INSERT INTO public.quiz_generations(quiz_id,user_id)
    VALUES ('00000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000091');

  FOREACH table_name IN ARRAY ARRAY[
    'admin_audit_events','admin_memberships','payment_admins',
    'payment_audit_events','payment_bank_accounts','payment_bank_transactions',
    'payment_matches','payment_plans','payment_statement_imports','quiz_generations'
  ] LOOP
    SELECT * INTO STRICT p FROM pg_policies
      WHERE schemaname='public' AND tablename=table_name AND policyname='server_only_deny_clients';
    ASSERT p.permissive='RESTRICTIVE' AND p.cmd='ALL', 'Unexpected policy command or mode';
    ASSERT p.roles @> ARRAY['anon','authenticated']::name[] AND cardinality(p.roles)=2, 'Unexpected policy roles';
    ASSERT p.qual='false' AND p.with_check='false', 'Both policy expressions must deny';
    ASSERT (SELECT count(*)=1 FROM pg_policies WHERE schemaname='public' AND tablename=table_name);
    ASSERT (SELECT relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole
      FROM pg_class WHERE oid=to_regclass('public.'||table_name));
    EXECUTE format('SELECT count(*) FROM public.%I',table_name) INTO expected_count;
    ASSERT expected_count > 0, 'Each table must contain a real fixture row';
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t LIMIT 1',table_name) INTO sample;
    update_column := CASE WHEN table_name='payment_plans' THEN 'updated_at' ELSE 'created_at' END;

    EXECUTE 'SET LOCAL ROLE service_role';
    EXECUTE format('SELECT count(*) FROM public.%I',table_name) INTO row_count;
    ASSERT row_count=expected_count, 'Service read access changed';
    EXECUTE 'RESET ROLE';

    FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      EXECUTE format('SET LOCAL ROLE %I',client_role);
      BEGIN
        EXECUTE format('SELECT * FROM public.%I',table_name);
        RAISE EXCEPTION 'Client read grant unexpectedly exists';
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      BEGIN
        EXECUTE format('INSERT INTO public.%I DEFAULT VALUES',table_name);
        RAISE EXCEPTION 'Client insert grant unexpectedly exists';
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I=%I',table_name,update_column,update_column);
        RAISE EXCEPTION 'Client update grant unexpectedly exists';
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      BEGIN
        EXECUTE format('DELETE FROM public.%I',table_name);
        RAISE EXCEPTION 'Client delete grant unexpectedly exists';
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      EXECUTE 'RESET ROLE';
    END LOOP;

    -- Simulate a later accidental exposure. The restrictive AND predicate must
    -- defeat both ordinary SQL grants and a matching permissive TRUE policy.
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO anon,authenticated',table_name);
    EXECUTE format('CREATE POLICY fixture_accidental_allow ON public.%I AS PERMISSIVE FOR ALL TO anon,authenticated USING(true) WITH CHECK(true)',table_name);
    FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      EXECUTE format('SET LOCAL ROLE %I',client_role);
      EXECUTE format('SELECT count(*) FROM public.%I',table_name) INTO row_count;
      ASSERT row_count=0, 'Permissive policy bypassed the restrictive read denial';
      EXECUTE format('UPDATE public.%I SET %I=%I',table_name,update_column,update_column);
      GET DIAGNOSTICS affected = ROW_COUNT;
      ASSERT affected=0, 'Permissive policy exposed rows for update';
      EXECUTE format('DELETE FROM public.%I',table_name);
      GET DIAGNOSTICS affected = ROW_COUNT;
      ASSERT affected=0, 'Permissive policy exposed rows for deletion';
      BEGIN
        -- Reuse a valid row so a constraint failure cannot mask the RLS result.
        EXECUTE format('INSERT INTO public.%I OVERRIDING SYSTEM VALUE SELECT (jsonb_populate_record(NULL::public.%I,$1)).*',table_name,table_name) USING sample;
        RAISE EXCEPTION 'Permissive policy bypassed restrictive insert denial';
      EXCEPTION WHEN insufficient_privilege THEN
        ASSERT SQLERRM LIKE '%row-level security%', 'Insert must fail specifically because of RLS';
      END;
      EXECUTE 'RESET ROLE';
    END LOOP;
    EXECUTE format('SELECT count(*) FROM public.%I',table_name) INTO row_count;
    ASSERT row_count=expected_count, 'Denied client attempts changed row counts';
    EXECUTE format('DROP POLICY fixture_accidental_allow ON public.%I',table_name);
    EXECUTE format('REVOKE SELECT,INSERT,UPDATE,DELETE ON public.%I FROM anon,authenticated',table_name);
  END LOOP;
END;
$$;

-- Real guarded backend workflows must still read and mutate their server tables.
SELECT set_config('fixture.policy_owner',(SELECT user_id::text FROM public.admin_memberships WHERE role='owner' LIMIT 1),true);
SELECT set_config('fixture.policy_account',(SELECT id::text FROM public.payment_bank_accounts WHERE bank='bok' AND enabled LIMIT 1),true);
SET LOCAL ROLE service_role;
DO $$
DECLARE actor uuid:=current_setting('fixture.policy_owner')::uuid;
  account uuid:=current_setting('fixture.policy_account')::uuid; result jsonb;
BEGIN
  ASSERT actor IS NOT NULL AND account IS NOT NULL;
  SELECT public.admin_overview(actor) INTO result;
  ASSERT result ? 'students', 'Admin definer cannot read server-only membership';
  SELECT public.admin_students(actor,'',1) INTO result;
  ASSERT result ? 'rows', 'Admin student lookup no longer works';
  SELECT to_jsonb(public.payment_create_order('00000000-0000-4000-8000-000000000091',account)) INTO result;
  ASSERT result->>'status'='awaiting_receipt', 'Payment order could not read private plan/account';
  SELECT to_jsonb(public.payment_start_statement(actor,account,'00000000-0000-4000-8000-000000000093',
    actor::text||'/00000000-0000-4000-8000-000000000093.csv',repeat('a',64))) INTO result;
  ASSERT result->>'status'='uploaded', 'Backend statement/audit insert no longer works';
END;
$$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE result record;
BEGIN
  SELECT * INTO result FROM public.reserve_quiz_generation(
    '00000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000094');
  ASSERT result.allowed, 'Authenticated wrapper/definer could not insert generation reservation';
END;
$$;
RESET ROLE;
ROLLBACK;
