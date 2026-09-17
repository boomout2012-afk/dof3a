BEGIN;
CREATE TABLE public.admin_memberships (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','payments')),
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.admin_memberships(user_id,role) SELECT user_id,'payments' FROM public.payment_admins;
CREATE TABLE public.admin_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid REFERENCES auth.users(id),
  action text NOT NULL, target_id uuid, reason text NOT NULL,
  before_state jsonb, after_state jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_created ON public.admin_audit_events(created_at DESC,id);
ALTER TABLE public.admin_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_memberships,public.admin_audit_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.admin_memberships,public.admin_audit_events TO service_role;
CREATE TRIGGER admin_audit_no_changes BEFORE UPDATE OR DELETE ON public.admin_audit_events FOR EACH ROW EXECUTE FUNCTION public.payment_immutable_audit();

CREATE FUNCTION public.admin_assert(p_actor uuid,p_area text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r text;
BEGIN
 SELECT role INTO r FROM public.admin_memberships WHERE user_id=p_actor;
 IF r IS NULL OR NOT (r='owner' OR (r='payments' AND p_area='payments')) THEN
   RAISE EXCEPTION 'admin_forbidden' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_assert(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.admin_students(p_actor uuid,p_search text DEFAULT '',p_page integer DEFAULT 1)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.admin_assert(p_actor,'payments');
 IF p_page<1 OR p_page>100000 OR length(p_search)>100 THEN RAISE EXCEPTION 'invalid_request'; END IF;
 WITH filtered AS (
 SELECT u.id,u.email,coalesce(p.full_name,'') AS full_name,u.created_at,
   EXISTS(SELECT 1 FROM public.subscription_grants g WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()) AS premium,
   (SELECT max(g.expires_at) FROM public.subscription_grants g WHERE g.user_id=u.id AND g.revoked_at IS NULL AND g.expires_at>now()) AS expires_at
 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
 WHERE NOT EXISTS(SELECT 1 FROM public.admin_memberships m WHERE m.user_id=u.id)
 AND (p_search='' OR position(lower(p_search) IN lower(coalesce(u.email,'')||' '||coalesce(p.full_name,'')||' '||u.id::text))>0)
 ), page AS (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 25 OFFSET (p_page-1)*25)
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(page)) FROM page),'[]'::jsonb),'total',(SELECT count(*) FROM filtered)) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.admin_overview(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r text; result jsonb;
BEGIN
 SELECT role INTO r FROM public.admin_memberships WHERE user_id=p_actor;
 IF r IS NULL THEN RAISE EXCEPTION 'admin_forbidden'; END IF;
 result:='{}'::jsonb;
 IF r IN ('owner','payments') THEN
 result:= result || jsonb_build_object(
 'students',(SELECT count(*) FROM auth.users u WHERE NOT EXISTS(SELECT 1 FROM public.admin_memberships m WHERE m.user_id=u.id)),
 'activeSubscriptions',(SELECT count(DISTINCT user_id) FROM public.subscription_grants WHERE revoked_at IS NULL AND starts_at<=now() AND expires_at>now()),
 'review',(SELECT count(*) FROM public.payment_orders WHERE status='needs_review'),
 'flagged',(SELECT count(*) FROM public.payment_orders WHERE reconciliation_status='flagged'),
 'awaiting',(SELECT count(*) FROM public.payment_orders WHERE status='accepted' AND reconciliation_status='awaiting_statement'),
 'matchedTotal',(SELECT coalesce(sum((snapshot->>'price_minor')::bigint),0) FROM public.payment_orders WHERE status='accepted' AND reconciliation_status='matched'),
 'pendingTotal',(SELECT coalesce(sum((snapshot->>'price_minor')::bigint),0) FROM public.payment_orders WHERE status='accepted' AND reconciliation_status<>'matched'));
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_students(uuid,text,integer),public.admin_overview(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_students(uuid,text,integer),public.admin_overview(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
