BEGIN;
SET LOCAL lock_timeout = '5s';

-- These tables are maintained through guarded backend functions. Explicit
-- restrictive policies retain default denial if a future permissive policy and
-- client DML grant are added accidentally. Table owners and BYPASSRLS roles keep
-- their existing access; no table grants, data, ownership or RLS flags change.
DO $$
DECLARE table_name text; relation_oid oid; client_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'admin_audit_events','admin_memberships','payment_admins',
    'payment_audit_events','payment_bank_accounts','payment_bank_transactions',
    'payment_matches','payment_plans','payment_statement_imports','quiz_generations'
  ] LOOP
    relation_oid := to_regclass('public.' || table_name);
    IF relation_oid IS NULL THEN
      RAISE EXCEPTION 'Missing server-only table: %', table_name;
    END IF;
    -- Serialize this catalog check with concurrent policy, ownership or RLS DDL.
    EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE', table_name);
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c
      WHERE c.oid = relation_oid AND c.relkind = 'r'
        AND c.relowner = 'postgres'::regrole
        AND c.relrowsecurity AND NOT c.relforcerowsecurity
    ) THEN
      RAISE EXCEPTION 'Unexpected server-only table state: %', table_name;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid = relation_oid) THEN
      RAISE EXCEPTION 'Unexpected existing server-only policy: %', table_name;
    END IF;
    FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = client_role AND (rolsuper OR rolbypassrls))
        OR has_table_privilege(client_role, relation_oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(client_role, relation_oid, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected server-only client privileges: %.%', client_role, table_name;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('service_role', relation_oid, 'SELECT') THEN
      RAISE EXCEPTION 'Missing existing server read access: %', table_name;
    END IF;
    EXECUTE format(
      'CREATE POLICY server_only_deny_clients ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      table_name
    );
    EXECUTE format(
      'COMMENT ON POLICY server_only_deny_clients ON public.%I IS %L', table_name,
      'Server-only table: deny client reads and writes even alongside an accidental permissive policy. Existing owner and BYPASSRLS backend access is preserved.'
    );
  END LOOP;
END;
$$;

COMMIT;
