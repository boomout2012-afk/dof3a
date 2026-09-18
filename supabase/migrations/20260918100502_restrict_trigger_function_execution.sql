BEGIN;

-- These are trigger entry points, not callable application RPCs. Existing row
-- and event triggers continue invoking them without a caller EXECUTE grant.
-- Keep their definitions, attachments, owners and service_role grants intact.
DO $$
DECLARE target record;
BEGIN
  FOR target IN
    SELECT n.nspname, p.proname
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.pronargs = 0
      AND (
        (p.proname = 'handle_new_user' AND p.prorettype = 'pg_catalog.trigger'::regtype)
        OR (p.proname = 'rls_auto_enable' AND p.prorettype = 'pg_catalog.event_trigger'::regtype)
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %I.%I() FROM PUBLIC, anon, authenticated',
      target.nspname, target.proname);
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
