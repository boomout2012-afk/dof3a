BEGIN;

-- The hosted database may grant service_role ALL through default privileges.
-- GRANT SELECT alone does not remove those inherited write/truncate privileges.
REVOKE ALL ON public.admin_memberships, public.admin_audit_events
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_memberships, public.admin_audit_events TO service_role;

-- After the admin workspace is installed, membership is the sole authority.
-- A leftover legacy payment_admins row must not keep a revoked actor authorized.
-- Installations without that workspace retain migration 002's legacy helper.
CREATE OR REPLACE FUNCTION public.payment_assert_admin(p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.admin_memberships
    WHERE user_id = p_actor_id AND role IN ('owner', 'payments')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.payment_assert_admin(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
