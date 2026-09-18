BEGIN;
SET LOCAL lock_timeout = '5s';

-- Statement rows become trusted only after an administrator confirms the import.
-- This internal helper never treats an uploaded receipt or a provisional grant as
-- evidence, and returns only exact decimal strings (never floating point IDs).
CREATE OR REPLACE FUNCTION public.payment_receipt_chronology(p_order_id uuid,p_receipt_id uuid,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; r public.payment_receipts; a public.payment_bank_accounts;
 v_ref text; v_paid timestamptz; v_number numeric; v_pattern text; v_reason text;
 v_lower jsonb; v_higher jsonb; v_equal jsonb; v_ambiguous boolean; v_unsafe boolean; v_matched boolean;
BEGIN
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id AND order_id=p_order_id;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=o.account_id;
 v_ref:=public.payment_canonical(p_fields->>'transaction_reference');
 v_pattern:=CASE o.bank WHEN 'bok' THEN '^[0-9]{11}$' WHEN 'ocash' THEN '^[0-9]{19}$' WHEN 'fawri' THEN '^0[0-9]{11}$' END;
 BEGIN v_paid:=(p_fields->>'paid_at')::timestamptz;
 EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN v_paid:=NULL; END;
 IF r.id IS NULL OR v_paid IS NULL OR NOT isfinite(v_paid)
   OR v_paid<r.created_at-interval '72 hours' OR v_paid>r.created_at+interval '5 minutes'
   OR v_paid>now()+interval '5 minutes' THEN
   v_reason:='transaction_date_outside_window';
 ELSIF v_ref IS NULL OR v_pattern IS NULL OR v_ref !~ v_pattern THEN
   v_reason:='reference_chronology_unsupported';
 ELSIF a.adapter_config->>'sharedReferenceValidated' IS DISTINCT FROM 'true' THEN
   v_reason:='reference_chronology_unavailable';
 ELSE
   v_number:=v_ref::numeric;
   -- A second spelling of the same number or a reversed/conflicting exact
   -- reference cannot become an identity/duplicate-check bypass.
   SELECT coalesce(bool_or(t.transaction_reference<>v_ref),false),
          coalesce(bool_or(t.reversed OR cardinality(t.flags)>0),false),
          coalesce(bool_or(EXISTS(SELECT 1 FROM public.payment_matches m WHERE m.transaction_id=t.id AND m.order_id<>o.id)),false)
     INTO v_ambiguous,v_unsafe,v_matched
     FROM public.payment_bank_transactions t
     JOIN public.payment_statement_imports s ON s.id=t.statement_id AND s.account_id=t.account_id AND s.status='confirmed'
     WHERE t.account_id=o.account_id
       AND CASE WHEN t.transaction_reference ~ '^[0-9]{1,120}$' THEN t.transaction_reference::numeric END=v_number;
   IF v_ambiguous THEN v_reason:='reference_chronology_ambiguous';
   ELSIF v_unsafe THEN v_reason:='reference_statement_mismatch';
   ELSIF v_matched THEN v_reason:='duplicate_transaction';
   ELSE
     WITH trusted AS (
       SELECT t.*,CASE WHEN t.transaction_reference ~ v_pattern THEN t.transaction_reference::numeric END AS number
       FROM public.payment_bank_transactions t
       JOIN public.payment_statement_imports s ON s.id=t.statement_id AND s.account_id=t.account_id AND s.status='confirmed'
       WHERE t.account_id=o.account_id AND a.bank=o.bank
         AND t.transaction_reference ~ v_pattern
         AND NOT t.reversed AND cardinality(t.flags)=0 AND t.currency='SDG'
         -- Exact identity must inspect all confirmed history: a forged recent
         -- date cannot hide an older credit outside the neighbor window.
         AND (t.transaction_reference=v_ref OR (t.paid_at>=r.created_at-interval '72 hours' AND t.paid_at<=r.created_at+interval '5 minutes'))
         AND (public.payment_canonical(t.destination_account,true)=o.destination_identity
           OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(o.snapshot->'aliases') x WHERE public.payment_canonical(x,true)=public.payment_canonical(t.destination_account,true)))
         AND NOT EXISTS (
           SELECT 1 FROM public.payment_bank_transactions bad
           WHERE bad.account_id=t.account_id AND (bad.reversed OR cardinality(bad.flags)>0)
             AND CASE WHEN bad.transaction_reference ~ '^[0-9]{1,120}$' THEN bad.transaction_reference::numeric END
               =CASE WHEN t.transaction_reference ~ v_pattern THEN t.transaction_reference::numeric END
         )
     )
     SELECT
       (SELECT jsonb_build_object('reference',transaction_reference,'paid_at',paid_at) FROM trusted WHERE number<v_number AND paid_at>=r.created_at-interval '72 hours' AND paid_at<=r.created_at+interval '5 minutes' ORDER BY number DESC LIMIT 1),
       (SELECT jsonb_build_object('reference',transaction_reference,'paid_at',paid_at) FROM trusted WHERE number>v_number AND paid_at>=r.created_at-interval '72 hours' AND paid_at<=r.created_at+interval '5 minutes' ORDER BY number LIMIT 1),
       (SELECT jsonb_build_object('reference',transaction_reference,'paid_at',paid_at,'amount_minor',amount_minor) FROM trusted WHERE number=v_number LIMIT 1)
     INTO v_lower,v_higher,v_equal;
     IF v_lower IS NULL AND v_higher IS NULL AND v_equal IS NULL THEN v_reason:='reference_chronology_unavailable';
     ELSIF (v_lower IS NOT NULL AND date_trunc('minute',v_paid AT TIME ZONE 'UTC')<date_trunc('minute',(v_lower->>'paid_at')::timestamptz AT TIME ZONE 'UTC'))
       OR (v_higher IS NOT NULL AND date_trunc('minute',v_paid AT TIME ZONE 'UTC')>date_trunc('minute',(v_higher->>'paid_at')::timestamptz AT TIME ZONE 'UTC'))
       OR (v_equal IS NOT NULL AND date_trunc('minute',v_paid AT TIME ZONE 'UTC')<>date_trunc('minute',(v_equal->>'paid_at')::timestamptz AT TIME ZONE 'UTC')) THEN
       v_reason:='reference_chronology_conflict';
     ELSIF v_equal IS NOT NULL AND v_equal->>'amount_minor' IS DISTINCT FROM p_fields->>'amount_minor' THEN
       v_reason:='reference_statement_mismatch';
     END IF;
   END IF;
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN v_reason IS NULL THEN 'consistent' ELSE 'needs_review' END,
   'reason',v_reason,'lower',v_lower,'higher',v_higher,'equal',v_equal-'amount_minor','submitted_at',r.created_at);
END;
$$;
REVOKE ALL ON FUNCTION public.payment_receipt_chronology(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Existing acceptance/uniqueness/grant transaction remains authoritative. The
-- automatic path checks the immutable submission time instead of checkout time.
CREATE OR REPLACE FUNCTION public.payment_accept_order(p_order_id uuid,p_receipt_id uuid,p_fields jsonb,p_sha256 text,p_manual boolean)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; a public.payment_bank_accounts; r public.payment_receipts;
 v_ref text; v_amount bigint; v_paid timestamptz; v_dest text; v_reasons text[] := '{}'; v_accepted timestamptz; v_chronology jsonb;
BEGIN
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id FOR UPDATE;
 IF o.accepted_at IS NOT NULL THEN RETURN '{}'; END IF;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=o.account_id;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id AND order_id=o.id;
 v_ref:=public.payment_canonical(p_fields->>'transaction_reference');
 v_dest:=public.payment_canonical(p_fields->>'destination_account',true);
 BEGIN
   v_amount:=(p_fields->>'amount_minor')::bigint;
   v_paid:=(p_fields->>'paid_at')::timestamptz;
 EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR invalid_datetime_format OR datetime_field_overflow THEN
   RETURN ARRAY['invalid_fields'];
 END;
 IF v_ref IS NULL OR length(v_ref) NOT BETWEEN 1 AND 120 OR v_ref !~ '^[[:alnum:]/_.:-]+$' THEN v_reasons:=array_append(v_reasons,'invalid_reference'); END IF;
 IF p_fields->>'amount_minor' !~ '^[0-9]+$' OR v_amount IS NULL OR v_amount<>(o.snapshot->>'price_minor')::bigint THEN v_reasons:=array_append(v_reasons,'amount_mismatch'); END IF;
 IF p_fields->>'currency' IS DISTINCT FROM o.snapshot->>'currency' THEN v_reasons:=array_append(v_reasons,'currency_mismatch'); END IF;
 IF v_dest IS NULL OR length(v_dest)<3 OR (v_dest<>o.destination_identity AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(o.snapshot->'aliases') x WHERE public.payment_canonical(x,true)=v_dest)) THEN v_reasons:=array_append(v_reasons,'destination_mismatch'); END IF;
 IF v_paid IS NULL OR NOT isfinite(v_paid) OR v_paid>now()+interval '5 minutes' THEN v_reasons:=array_append(v_reasons,'invalid_date'); END IF;
 IF NOT p_manual THEN
   v_chronology:=public.payment_receipt_chronology(o.id,p_receipt_id,p_fields);
   p_fields:=coalesce(p_fields,'{}'::jsonb)||jsonb_build_object('reference_chronology',v_chronology);
   IF v_chronology->>'reason' IS NOT NULL THEN v_reasons:=array_append(v_reasons,v_chronology->>'reason'); END IF;
   IF now()>coalesce(o.replacement_expires_at,o.expires_at) THEN v_reasons:=array_append(v_reasons,'checkout_expired'); END IF;
 END IF;
 IF p_fields->>'status' IS DISTINCT FROM 'success' THEN v_reasons:=array_append(v_reasons,'transfer_not_successful'); END IF;
 IF p_fields ? 'bank' AND p_fields->>'bank' IS DISTINCT FROM o.bank THEN v_reasons:=array_append(v_reasons,'bank_mismatch'); END IF;
 IF NOT p_manual AND (NOT a.enabled OR NOT a.auto_accept_enabled OR a.adapter_config->>'validated' IS DISTINCT FROM 'true'
   OR length(trim(coalesce(a.adapter_config->>'validationEvidence','')))=0) THEN v_reasons:=array_append(v_reasons,'manual_review_required'); END IF;
 IF r.id IS NULL OR p_sha256 IS NULL OR p_sha256 !~ '^[a-f0-9]{64}$' THEN v_reasons:=array_append(v_reasons,'missing_evidence'); END IF;
 IF cardinality(v_reasons)>0 THEN RETURN v_reasons; END IF;
 IF EXISTS(SELECT 1 FROM public.payment_receipts WHERE sha256=p_sha256 AND status='accepted' AND order_id<>o.id) THEN RETURN ARRAY['duplicate_receipt']; END IF;
 IF EXISTS(SELECT 1 FROM public.payment_orders WHERE bank=o.bank AND destination_identity=o.destination_identity AND transaction_reference=v_ref AND id<>o.id) THEN RETURN ARRAY['duplicate_transaction']; END IF;
 v_accepted:=now();
 BEGIN
   UPDATE public.payment_orders SET status='accepted',transaction_reference=v_ref,amount_minor=v_amount,paid_at=v_paid,accepted_at=v_accepted,flags='{}' WHERE id=o.id;
   UPDATE public.payment_receipts SET status='accepted',sha256=p_sha256,fields=p_fields,reasons='{}',processed_at=now(),lease_token=NULL,lease_until=NULL WHERE id=p_receipt_id AND order_id=o.id;
   IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
   INSERT INTO public.subscription_grants(order_id,user_id,accepted_at,starts_at,expires_at,duration_days,limits)
   VALUES(o.id,o.user_id,v_accepted,v_accepted,v_accepted+(o.snapshot->>'duration_days')::integer*interval '24 hours',(o.snapshot->>'duration_days')::integer,o.snapshot->'limits');
 EXCEPTION WHEN unique_violation THEN RETURN ARRAY['duplicate_transaction_or_receipt']; END;
 PERFORM public.payment_recompute_grants(o.user_id);
 RETURN '{}';
END;
$$;
REVOKE ALL ON FUNCTION public.payment_accept_order(uuid,uuid,jsonb,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.payment_finish_receipt(p_receipt_id uuid,p_lease_token uuid,p_fields jsonb,p_reasons text[],p_sha256 text,p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts; o public.payment_orders; v_reasons text[]; v_user uuid; v_account uuid; v_chronology jsonb;
BEGIN
 SELECT r1.user_id,o1.account_id INTO v_user,v_account FROM public.payment_receipts r1 JOIN public.payment_orders o1 ON o1.id=r1.order_id WHERE r1.id=p_receipt_id;
 IF v_user IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 -- Same account-before-order lock order as statement_confirm/reconcile: a
 -- confirmation cannot race between selecting trusted anchors and granting.
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||v_account::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||v_user::text,0));
 SELECT o1.* INTO o FROM public.payment_orders o1 JOIN public.payment_receipts r1 ON r1.order_id=o1.id WHERE r1.id=p_receipt_id FOR UPDATE OF o1;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id FOR UPDATE;
 IF o.accepted_at IS NOT NULL THEN RETURN to_jsonb(o); END IF;
 IF r.status<>'processing' OR r.lease_token IS DISTINCT FROM p_lease_token OR r.lease_until<=now() THEN RAISE EXCEPTION 'lease_expired'; END IF;
 IF (p_sha256 IS NOT NULL AND p_sha256 !~ '^[a-f0-9]{64}$') OR (r.sha256 IS NOT NULL AND r.sha256 IS DISTINCT FROM p_sha256) THEN RAISE EXCEPTION 'invalid_input'; END IF;
 v_chronology:=public.payment_receipt_chronology(o.id,r.id,p_fields);
 p_fields:=coalesce(p_fields,'{}'::jsonb)||jsonb_build_object('reference_chronology',v_chronology);
 v_reasons:=coalesce(p_reasons,'{}');
 IF v_chronology->>'reason' IS NOT NULL THEN v_reasons:=ARRAY(SELECT DISTINCT x FROM unnest(v_reasons||ARRAY[v_chronology->>'reason']) x); END IF;
 UPDATE public.payment_receipts SET fields=p_fields,sha256=p_sha256,reasons=v_reasons,processed_at=now(),lease_token=NULL,lease_until=NULL,status='needs_review' WHERE id=r.id;
 IF p_accept AND cardinality(v_reasons)=0 THEN v_reasons:=public.payment_accept_order(o.id,r.id,p_fields,p_sha256,false); END IF;
 IF NOT coalesce(p_accept,false) AND cardinality(v_reasons)=0 THEN v_reasons:=ARRAY['manual_review_required']; END IF;
 IF cardinality(v_reasons)>0 THEN
   UPDATE public.payment_receipts SET reasons=v_reasons,status='needs_review' WHERE id=r.id;
   UPDATE public.payment_orders SET status='needs_review',flags=v_reasons WHERE id=o.id;
 END IF;
 INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state)
 SELECT o.user_id,o.id,'receipt_processed',array_to_string(v_reasons,','),to_jsonb(o),to_jsonb(o1) FROM public.payment_orders o1 WHERE o1.id=o.id;
 RETURN (SELECT to_jsonb(o1) FROM public.payment_orders o1 WHERE o1.id=o.id);
END;
$$;
REVOKE ALL ON FUNCTION public.payment_finish_receipt(uuid,uuid,jsonb,text[],text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payment_finish_receipt(uuid,uuid,jsonb,text[],text,boolean) TO service_role;
COMMIT;
