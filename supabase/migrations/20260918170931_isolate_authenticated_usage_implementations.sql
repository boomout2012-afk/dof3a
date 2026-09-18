BEGIN;
SET LOCAL lock_timeout = '5s';

-- Keep this schema outside PostgREST's exposed schemas. Authenticated callers
-- receive only the USAGE/EXECUTE needed by the public invoker wrappers.
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA app_private TO authenticated,service_role;
COMMENT ON SCHEMA app_private IS
  'Internal application function implementations. Do not expose through the Data API.';

-- Moving each function retains its OID, owner, body and existing dependencies.
-- The implementation's auth.uid() guard and quota transaction remain unchanged.
-- A repeated application recognizes the already-moved implementation.
DO $$
DECLARE signature text; original_oid oid; private_oid oid;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'check_and_increment_usage(uuid,text)',
    'get_usage_summary(uuid)',
    'reserve_quiz_generation(uuid,uuid)'
  ] LOOP
    original_oid:=to_regprocedure('public.'||signature);
    private_oid:=to_regprocedure('app_private.'||signature);
    IF private_oid IS NULL THEN
      IF original_oid IS NULL OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid=original_oid) THEN
        RAISE EXCEPTION 'Expected existing guarded usage implementation: %',signature;
      END IF;
      EXECUTE 'ALTER FUNCTION public.'||signature||' SET SCHEMA app_private';
    ELSIF NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid=private_oid)
      OR original_oid IS NULL
      OR (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid=original_oid) THEN
      RAISE EXCEPTION 'Unexpected usage implementation state: %',signature;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_and_increment_usage(p_user_id uuid,p_feature text)
RETURNS TABLE(allowed boolean,remaining integer,daily_limit integer)
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM app_private.check_and_increment_usage(p_user_id,p_feature);
$$;

CREATE OR REPLACE FUNCTION public.get_usage_summary(p_user_id uuid)
RETURNS TABLE(feature text,used integer,daily_limit integer,remaining integer)
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM app_private.get_usage_summary(p_user_id);
$$;

CREATE OR REPLACE FUNCTION public.reserve_quiz_generation(p_user_id uuid,p_quiz_id uuid)
RETURNS TABLE(allowed boolean,remaining integer,daily_limit integer)
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM app_private.reserve_quiz_generation(p_user_id,p_quiz_id);
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_usage(uuid,text),
  public.get_usage_summary(uuid),public.reserve_quiz_generation(uuid,uuid),
  app_private.check_and_increment_usage(uuid,text),app_private.get_usage_summary(uuid),
  app_private.reserve_quiz_generation(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.check_and_increment_usage(uuid,text),
  public.get_usage_summary(uuid),public.reserve_quiz_generation(uuid,uuid),
  app_private.check_and_increment_usage(uuid,text),app_private.get_usage_summary(uuid),
  app_private.reserve_quiz_generation(uuid,uuid) TO authenticated,service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
