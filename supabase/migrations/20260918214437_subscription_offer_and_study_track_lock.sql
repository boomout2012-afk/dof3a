BEGIN;

-- Keep the standard price separate from a dated offer. Existing orders retain
-- their immutable price snapshot; the database prices every new order.
ALTER TABLE public.payment_plans
  ADD COLUMN offer_price_minor bigint,
  ADD COLUMN offer_starts_at timestamptz,
  ADD COLUMN offer_ends_at timestamptz,
  ADD CONSTRAINT payment_plan_offer_valid CHECK (
    (offer_price_minor IS NULL AND offer_starts_at IS NULL AND offer_ends_at IS NULL)
    OR (offer_price_minor IS NOT NULL AND price_minor IS NOT NULL
      AND offer_price_minor > 0 AND offer_price_minor < price_minor
      AND offer_starts_at IS NOT NULL AND offer_ends_at IS NOT NULL
      AND offer_ends_at > offer_starts_at)
  );

UPDATE public.payment_plans SET price_minor=7999900, offer_price_minor=4999900,
  offer_starts_at=now(), offer_ends_at=now()+interval '7 days', updated_at=now()
WHERE id='premium_monthly';

CREATE OR REPLACE FUNCTION public.payment_create_order(p_user_id uuid,p_account_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payment_plans; a public.payment_bank_accounts; o public.payment_orders; v_price bigint;
BEGIN
 IF p_user_id IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||p_user_id::text,0));
 IF (SELECT count(*) FROM public.payment_orders WHERE user_id=p_user_id AND created_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Khartoum') AT TIME ZONE 'Africa/Khartoum')>=10 THEN RAISE EXCEPTION 'rate_limited'; END IF;
 SELECT * INTO p FROM public.payment_plans WHERE id='premium_monthly' AND enabled FOR SHARE;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=p_account_id AND enabled FOR SHARE;
 IF p.id IS NULL OR a.id IS NULL OR p.price_minor IS NULL OR length(public.payment_canonical(a.account_number,true))<3 THEN RAISE EXCEPTION 'checkout_unavailable'; END IF;
 v_price := CASE WHEN p.offer_price_minor IS NOT NULL AND now() >= p.offer_starts_at AND now() < p.offer_ends_at
   THEN p.offer_price_minor ELSE p.price_minor END;
 INSERT INTO public.payment_orders(user_id,account_id,plan_id,bank,destination_identity,snapshot,expires_at)
 VALUES(p_user_id,a.id,p.id,a.bank,public.payment_canonical(a.account_number,true),jsonb_build_object(
   'price_minor',v_price,'currency',p.currency,'duration_days',p.duration_days,'limits',p.limits,
   'account_id',a.id,'bank',a.bank,'display_name',a.display_name,'account_number',a.account_number,'aliases',a.aliases),now()+interval '24 hours') RETURNING * INTO o;
 RETURN to_jsonb(o);
END;
$$;
REVOKE ALL ON FUNCTION public.payment_create_order(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.payment_create_order(uuid,uuid) TO service_role;

-- Slugs match src/lib/constants.ts. Existing selections are retained; only new
-- subjects are validated so historical selections do not block profile updates.
CREATE FUNCTION public.enforce_student_study_choices()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE allowed text[]; previous text[] := '{}';
BEGIN
 IF TG_OP='UPDATE' THEN
   previous := coalesce(OLD.selected_subjects,'{}');
   IF cardinality(previous)>0 THEN
     IF NEW.academic_path IS DISTINCT FROM OLD.academic_path THEN
       RAISE EXCEPTION 'academic_path_locked' USING ERRCODE='23514';
     END IF;
     IF NOT previous <@ coalesce(NEW.selected_subjects,'{}') THEN
       RAISE EXCEPTION 'existing_subjects_locked' USING ERRCODE='23514';
     END IF;
   END IF;
 END IF;
 allowed := ARRAY['arabic','english','islamic'] || CASE NEW.academic_path
   WHEN 'sciences' THEN ARRAY['math','physics','chemistry','biology','computer_science','engineering']
   WHEN 'arts' THEN ARRAY['math_basic','geography','history','islamic_studies','english_literature','french','family_science','arts_design']
   ELSE '{}'::text[] END;
 IF EXISTS(SELECT 1 FROM unnest(NEW.selected_subjects) s
   WHERE s IS NULL OR (NOT s=ANY(allowed) AND NOT s=ANY(previous))) THEN
   RAISE EXCEPTION 'subject_outside_academic_path' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_student_study_choices() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enforce_student_study_choices
BEFORE INSERT OR UPDATE OF academic_path,selected_subjects ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_student_study_choices();
COMMIT;
