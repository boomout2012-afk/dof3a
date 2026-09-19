BEGIN;
SET LOCAL lock_timeout = '5s';

-- Preserve the RPC signatures for deployed clients. INT_MAX is an unlimited
-- marker, not a quota: authorized admins return before any counting or limit.
-- The existing private definer functions retain their self-only auth guards.
CREATE OR REPLACE FUNCTION app_private.check_and_increment_usage(p_user_id uuid,p_feature text)
RETURNS TABLE(allowed boolean,remaining integer,daily_limit integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_limit integer; v_count integer; v_day date := (now() AT TIME ZONE 'Africa/Khartoum')::date;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  IF p_feature IS NULL OR p_feature NOT IN ('chat','quiz','guide') THEN RAISE EXCEPTION 'Invalid feature' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.admin_memberships WHERE user_id=p_user_id AND role IN ('owner','payments')) THEN
    RETURN QUERY SELECT true,2147483647,2147483647;
    RETURN;
  END IF;
  v_limit := public.effective_usage_limit(p_user_id,p_feature);
  IF v_limit IS NULL THEN RAISE EXCEPTION 'Missing usage configuration'; END IF;
  INSERT INTO public.daily_usage(user_id,feature,usage_date,count) VALUES(p_user_id,p_feature,v_day,0) ON CONFLICT(user_id,feature,usage_date) DO NOTHING;
  SELECT d.count INTO v_count FROM public.daily_usage d WHERE d.user_id=p_user_id AND d.feature=p_feature AND d.usage_date=v_day FOR UPDATE;
  IF v_count>=v_limit THEN RETURN QUERY SELECT false,0,v_limit; RETURN; END IF;
  UPDATE public.daily_usage d SET count=d.count+1 WHERE d.user_id=p_user_id AND d.feature=p_feature AND d.usage_date=v_day;
  RETURN QUERY SELECT true,v_limit-v_count-1,v_limit;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.get_usage_summary(p_user_id uuid)
RETURNS TABLE(feature text,used integer,daily_limit integer,remaining integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.admin_memberships WHERE user_id=p_user_id AND role IN ('owner','payments')) THEN
    RETURN QUERY SELECT f.feature,0,2147483647,2147483647 FROM unnest(ARRAY['chat','quiz','guide']) AS f(feature);
    RETURN;
  END IF;
  RETURN QUERY SELECT l.feature,coalesce(d.count,0),public.effective_usage_limit(p_user_id,l.feature),
    greatest(0,public.effective_usage_limit(p_user_id,l.feature)-coalesce(d.count,0))
  FROM public.usage_limits l LEFT JOIN public.daily_usage d ON d.user_id=p_user_id AND d.feature=l.feature
    AND d.usage_date=(now() AT TIME ZONE 'Africa/Khartoum')::date
  WHERE l.feature IN ('chat','quiz','guide');
END;
$$;

-- Quiz reservations continue through the existing guarded RPC and remain
-- mandatory for generation persistence and grading, even with unlimited usage.
REVOKE ALL ON FUNCTION app_private.check_and_increment_usage(uuid,text),
  app_private.get_usage_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.check_and_increment_usage(uuid,text),
  app_private.get_usage_summary(uuid) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
