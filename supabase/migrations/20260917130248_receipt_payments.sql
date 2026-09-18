-- Receipt acceptance is provisional. Only reconciliation establishes a bank credit.
-- All mutations use authenticated server RPCs; students have owner-only reads.
BEGIN;

CREATE TABLE public.payment_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.payment_plans (
  id text PRIMARY KEY DEFAULT 'premium_monthly' CHECK (id = 'premium_monthly'),
  price_minor bigint CHECK (price_minor > 0 AND price_minor <= 9007199254740991),
  currency text NOT NULL DEFAULT 'SDG' CHECK (currency = 'SDG'),
  duration_days integer NOT NULL DEFAULT 30 CHECK (duration_days = 30),
  limits jsonb NOT NULL DEFAULT '{"chat":100,"quiz":20,"guide":20}',
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR price_minor IS NOT NULL)
);
CREATE TABLE public.payment_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank text NOT NULL CHECK (bank IN ('bok','ocash','fawri')),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  account_number text NOT NULL DEFAULT '',
  aliases text[] NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT false,
  auto_accept_enabled boolean NOT NULL DEFAULT false,
  adapter_config jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR length(account_number) BETWEEN 3 AND 120),
  CHECK (NOT auto_accept_enabled OR (enabled AND coalesce(adapter_config->>'validated' = 'true',false)
    AND length(trim(coalesce(adapter_config->>'validationEvidence','')))>0
    AND coalesce(adapter_config->>'version'=CASE bank WHEN 'bok' THEN 'bankak-ar-v1' WHEN 'ocash' THEN 'ocash-en-v1' ELSE 'fawri-ar-v1' END,false)))
);
CREATE TABLE public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  account_id uuid NOT NULL REFERENCES public.payment_bank_accounts(id),
  plan_id text NOT NULL REFERENCES public.payment_plans(id),
  snapshot jsonb NOT NULL,
  bank text NOT NULL CHECK (bank IN ('bok','ocash','fawri')),
  destination_identity text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_receipt' CHECK (status IN ('awaiting_receipt','processing','accepted','needs_review','rejected')),
  replacement_expires_at timestamptz,
  reconciliation_status text NOT NULL DEFAULT 'awaiting_statement' CHECK (reconciliation_status IN ('awaiting_statement','matched','flagged')),
  flags text[] NOT NULL DEFAULT '{}',
  transaction_reference text,
  amount_minor bigint,
  paid_at timestamptz,
  accepted_at timestamptz,
  UNIQUE (bank,destination_identity,transaction_reference),
  CHECK (status <> 'accepted' OR (transaction_reference IS NOT NULL AND amount_minor > 0 AND paid_at IS NOT NULL AND accepted_at IS NOT NULL))
);
CREATE INDEX payment_orders_owner_created ON public.payment_orders(user_id,created_at DESC);
CREATE INDEX payment_orders_account_reconciliation ON public.payment_orders(account_id,reconciliation_status,paid_at);
CREATE TABLE public.payment_receipts (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.payment_orders(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  storage_path text NOT NULL UNIQUE,
  sha256 text CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  fields jsonb,
  reasons text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded','processing','accepted','needs_review','rejected')),
  lease_token uuid,
  lease_until timestamptz,
  processing_attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE UNIQUE INDEX payment_receipts_accepted_hash ON public.payment_receipts(sha256) WHERE status = 'accepted' AND sha256 IS NOT NULL;
CREATE INDEX payment_receipts_owner_created ON public.payment_receipts(user_id,created_at DESC);
CREATE INDEX payment_receipts_order ON public.payment_receipts(order_id,created_at DESC);
CREATE TABLE public.subscription_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.payment_orders(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  accepted_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  duration_days integer NOT NULL CHECK (duration_days = 30),
  limits jsonb NOT NULL,
  CHECK (expires_at > starts_at)
);
CREATE INDEX subscription_grants_entitlements ON public.subscription_grants(user_id,starts_at,expires_at) WHERE revoked_at IS NULL;
CREATE TABLE public.payment_statement_imports (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES public.payment_bank_accounts(id),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  storage_path text NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded','preview','confirmed')),
  coverage_start timestamptz,
  coverage_end timestamptz,
  complete boolean NOT NULL DEFAULT false,
  rows jsonb,
  issues jsonb NOT NULL DEFAULT '[]',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  UNIQUE (account_id,sha256),
  CHECK (coverage_end IS NULL OR coverage_start <= coverage_end)
);
CREATE INDEX payment_statement_complete_coverage ON public.payment_statement_imports(account_id,coverage_start,coverage_end)
 WHERE status='confirmed' AND complete;
CREATE TABLE public.payment_bank_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.payment_bank_accounts(id),
  statement_id uuid NOT NULL REFERENCES public.payment_statement_imports(id),
  transaction_reference text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency = 'SDG'),
  paid_at timestamptz NOT NULL,
  destination_account text NOT NULL,
  reversed boolean NOT NULL DEFAULT false,
  flags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id,transaction_reference)
);
CREATE INDEX payment_bank_transactions_account_date ON public.payment_bank_transactions(account_id,paid_at);
CREATE TABLE public.payment_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.payment_orders(id),
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.payment_bank_transactions(id),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  method text NOT NULL CHECK (method IN ('manual','reference')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.payment_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users(id),
  order_id uuid REFERENCES public.payment_orders(id),
  event text NOT NULL,
  reason text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_audit_order ON public.payment_audit_events(order_id,created_at DESC);

CREATE FUNCTION public.payment_canonical(p_value text, p_account boolean DEFAULT false)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT upper(regexp_replace(translate(coalesce(p_value,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),
   CASE WHEN p_account THEN '[[:space:]-]+' ELSE '[[:space:]]+' END,'','g'));
$$;
CREATE UNIQUE INDEX payment_bank_accounts_unique_destination ON public.payment_bank_accounts(bank,public.payment_canonical(account_number,true)) WHERE account_number<>'';
CREATE FUNCTION public.payment_assert_admin(p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF p_actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.payment_admins WHERE user_id=p_actor_id) THEN
   RAISE EXCEPTION 'forbidden';
 END IF;
END;
$$;
CREATE FUNCTION public.payment_immutable_audit()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'immutable_audit'; END;
$$;
CREATE TRIGGER payment_audit_no_changes BEFORE UPDATE OR DELETE ON public.payment_audit_events FOR EACH ROW EXECUTE FUNCTION public.payment_immutable_audit();

CREATE FUNCTION public.payment_recompute_grants(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g record; v_end timestamptz; v_start timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||p_user_id::text,0));
 FOR g IN SELECT * FROM public.subscription_grants WHERE user_id=p_user_id AND revoked_at IS NULL ORDER BY accepted_at,id FOR UPDATE LOOP
   v_start := greatest(g.accepted_at, coalesce(v_end,g.accepted_at));
   v_end := v_start + g.duration_days * interval '24 hours';
   UPDATE public.subscription_grants SET starts_at=v_start,expires_at=v_end WHERE id=g.id;
 END LOOP;
END;
$$;

CREATE FUNCTION public.payment_create_order(p_user_id uuid,p_account_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payment_plans; a public.payment_bank_accounts; o public.payment_orders;
BEGIN
 IF p_user_id IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||p_user_id::text,0));
 IF (SELECT count(*) FROM public.payment_orders WHERE user_id=p_user_id AND created_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Khartoum') AT TIME ZONE 'Africa/Khartoum')>=10 THEN RAISE EXCEPTION 'rate_limited'; END IF;
 SELECT * INTO p FROM public.payment_plans WHERE id='premium_monthly' AND enabled FOR SHARE;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=p_account_id AND enabled FOR SHARE;
 IF p.id IS NULL OR a.id IS NULL OR p.price_minor IS NULL OR length(public.payment_canonical(a.account_number,true))<3 THEN RAISE EXCEPTION 'checkout_unavailable'; END IF;
 INSERT INTO public.payment_orders(user_id,account_id,plan_id,bank,destination_identity,snapshot,expires_at)
 VALUES(p_user_id,a.id,p.id,a.bank,public.payment_canonical(a.account_number,true),jsonb_build_object(
   'price_minor',p.price_minor,'currency',p.currency,'duration_days',p.duration_days,'limits',p.limits,
   'account_id',a.id,'bank',a.bank,'display_name',a.display_name,'account_number',a.account_number,'aliases',a.aliases),now()+interval '24 hours') RETURNING * INTO o;
 RETURN to_jsonb(o);
END;
$$;

CREATE FUNCTION public.payment_start_receipt(p_user_id uuid,p_order_id uuid,p_receipt_id uuid,p_storage_path text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; r public.payment_receipts;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||p_user_id::text,0));
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id AND user_id=p_user_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id;
 IF r.id IS NOT NULL THEN
   IF r.order_id<>p_order_id OR r.user_id<>p_user_id OR r.storage_path<>p_storage_path THEN RAISE EXCEPTION 'invalid_input'; END IF;
   RETURN to_jsonb(r);
 END IF;
 IF o.status IN ('accepted','rejected') THEN RAISE EXCEPTION 'order_closed'; END IF;
 IF coalesce(o.replacement_expires_at,o.expires_at)<now() THEN RAISE EXCEPTION 'order_expired'; END IF;
 IF p_receipt_id IS NULL OR p_storage_path IS NULL OR p_storage_path NOT IN (p_user_id||'/'||p_order_id||'/'||p_receipt_id||'.jpg',p_user_id||'/'||p_order_id||'/'||p_receipt_id||'.png') THEN RAISE EXCEPTION 'invalid_input'; END IF;
 IF (SELECT count(*) FROM public.payment_receipts WHERE user_id=p_user_id AND created_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Khartoum') AT TIME ZONE 'Africa/Khartoum')>=10 THEN RAISE EXCEPTION 'rate_limited'; END IF;
 INSERT INTO public.payment_receipts(id,order_id,user_id,storage_path) VALUES(p_receipt_id,p_order_id,p_user_id,p_storage_path) RETURNING * INTO r;
 RETURN to_jsonb(r);
END;
$$;

CREATE FUNCTION public.payment_claim_receipt(p_user_id uuid,p_receipt_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts; o public.payment_orders;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||p_user_id::text,0));
 SELECT o1.* INTO o FROM public.payment_orders o1 JOIN public.payment_receipts r1 ON r1.order_id=o1.id WHERE r1.id=p_receipt_id AND r1.user_id=p_user_id FOR UPDATE OF o1;
 IF o.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id FOR UPDATE;
 IF o.status IN ('accepted','rejected') OR r.status IN ('accepted','rejected','needs_review') OR (r.lease_until>now()) THEN RETURN jsonb_build_object('claimed',false); END IF;
 IF r.processing_attempts>=3 THEN
   UPDATE public.payment_receipts SET status='needs_review',reasons=ARRAY['processing_attempts_exhausted'],lease_token=NULL,lease_until=NULL WHERE id=r.id;
   UPDATE public.payment_orders SET status='needs_review',flags=ARRAY['processing_attempts_exhausted'] WHERE id=o.id;
   RETURN jsonb_build_object('claimed',false);
 END IF;
 UPDATE public.payment_receipts SET status='processing',lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',processing_attempts=processing_attempts+1 WHERE id=r.id RETURNING * INTO r;
 UPDATE public.payment_orders SET status='processing' WHERE id=o.id;
 RETURN to_jsonb(r)||jsonb_build_object('claimed',true);
END;
$$;

-- Internal acceptance helper. Unique constraints remain authoritative under concurrency.
CREATE FUNCTION public.payment_accept_order(p_order_id uuid,p_receipt_id uuid,p_fields jsonb,p_sha256 text,p_manual boolean)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; a public.payment_bank_accounts; v_ref text; v_amount bigint; v_paid timestamptz; v_dest text; v_reasons text[] := '{}'; v_accepted timestamptz;
BEGIN
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id FOR UPDATE;
 IF o.accepted_at IS NOT NULL THEN RETURN '{}'; END IF;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=o.account_id;
 v_ref:=public.payment_canonical(p_fields->>'transaction_reference');
 v_dest:=public.payment_canonical(p_fields->>'destination_account',true);
 BEGIN
   v_amount:=(p_fields->>'amount_minor')::bigint;
   v_paid:=(p_fields->>'paid_at')::timestamptz;
 EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR invalid_datetime_format OR datetime_field_overflow THEN
   RETURN ARRAY['invalid_fields'];
 END;
 IF length(v_ref) NOT BETWEEN 1 AND 120 OR v_ref !~ '^[[:alnum:]/_.:-]+$' THEN v_reasons:=array_append(v_reasons,'invalid_reference'); END IF;
 IF p_fields->>'amount_minor' !~ '^[0-9]+$' OR v_amount IS NULL OR v_amount<>(o.snapshot->>'price_minor')::bigint THEN v_reasons:=array_append(v_reasons,'amount_mismatch'); END IF;
 IF p_fields->>'currency' IS DISTINCT FROM o.snapshot->>'currency' THEN v_reasons:=array_append(v_reasons,'currency_mismatch'); END IF;
 IF length(v_dest)<3 OR (v_dest<>o.destination_identity AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(o.snapshot->'aliases') x WHERE public.payment_canonical(x,true)=v_dest)) THEN v_reasons:=array_append(v_reasons,'destination_mismatch'); END IF;
 IF v_paid IS NULL OR NOT isfinite(v_paid) OR v_paid>now()+interval '5 minutes' THEN v_reasons:=array_append(v_reasons,'invalid_date'); END IF;
 IF NOT p_manual AND (v_paid<o.created_at-interval '5 minutes' OR v_paid>o.expires_at+interval '5 minutes') THEN v_reasons:=array_append(v_reasons,'outside_order_window'); END IF;
 IF p_fields->>'status' IS DISTINCT FROM 'success' THEN v_reasons:=array_append(v_reasons,'transfer_not_successful'); END IF;
 IF p_fields ? 'bank' AND p_fields->>'bank' IS DISTINCT FROM o.bank THEN v_reasons:=array_append(v_reasons,'bank_mismatch'); END IF;
 IF NOT p_manual AND (NOT a.enabled OR NOT a.auto_accept_enabled OR a.adapter_config->>'validated' IS DISTINCT FROM 'true'
   OR length(trim(coalesce(a.adapter_config->>'validationEvidence','')))=0) THEN v_reasons:=array_append(v_reasons,'manual_review_required'); END IF;
 IF p_receipt_id IS NULL OR p_sha256 IS NULL OR p_sha256 !~ '^[a-f0-9]{64}$' THEN v_reasons:=array_append(v_reasons,'missing_evidence'); END IF;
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
 EXCEPTION WHEN unique_violation THEN
   RETURN ARRAY['duplicate_transaction_or_receipt'];
 END;
 PERFORM public.payment_recompute_grants(o.user_id);
 RETURN '{}';
END;
$$;

CREATE FUNCTION public.payment_start_statement(p_actor_id uuid,p_account_id uuid,p_statement_id uuid,p_storage_path text,p_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.payment_statement_imports;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF p_sha256 IS NULL OR p_sha256 !~ '^[a-f0-9]{64}$' OR p_statement_id IS NULL OR p_storage_path IS NULL
   OR p_storage_path NOT IN (p_actor_id||'/'||p_statement_id||'.csv',p_actor_id||'/'||p_statement_id||'.xlsx',p_actor_id||'/'||p_statement_id||'.pdf') THEN RAISE EXCEPTION 'invalid_input'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||p_account_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.payment_bank_accounts WHERE id=p_account_id) THEN RAISE EXCEPTION 'not_found'; END IF;
 SELECT * INTO s FROM public.payment_statement_imports WHERE account_id=p_account_id AND sha256=p_sha256;
 IF s.id IS NOT NULL THEN RETURN to_jsonb(s); END IF;
 INSERT INTO public.payment_statement_imports(id,account_id,actor_id,storage_path,sha256) VALUES(p_statement_id,p_account_id,p_actor_id,p_storage_path,p_sha256) RETURNING * INTO s;
 INSERT INTO public.payment_audit_events(actor_id,event,reason,after_state) VALUES(p_actor_id,'statement_uploaded','Statement evidence uploaded',to_jsonb(s));
 RETURN to_jsonb(s);
END;
$$;

CREATE FUNCTION public.statement_confirm(p_actor_id uuid,p_statement_id uuid,p_rows jsonb,p_coverage_start timestamptz,p_coverage_end timestamptz,p_complete boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.payment_statement_imports; a public.payment_bank_accounts; t public.payment_bank_transactions; r jsonb; v_ref text; v_dest text; v_amount bigint; v_paid timestamptz;
  v_issues jsonb:='[]'; v_count integer:=0; v_index integer:=0; v_problem text; v_account uuid;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>10000
   OR p_coverage_start IS NULL OR p_coverage_end IS NULL OR NOT isfinite(p_coverage_start) OR NOT isfinite(p_coverage_end)
   OR p_coverage_start>p_coverage_end OR p_coverage_end>now()+interval '24 hours' OR p_complete IS NULL THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT account_id INTO v_account FROM public.payment_statement_imports WHERE id=p_statement_id;
 IF v_account IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||v_account::text,0));
 SELECT * INTO s FROM public.payment_statement_imports WHERE id=p_statement_id FOR UPDATE;
 IF s.status='confirmed' THEN RETURN jsonb_build_object('statement',to_jsonb(s),'imported',0,'issues',s.issues); END IF;
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=s.account_id;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   v_index:=v_index+1; v_problem:=NULL;
   IF r->>'status'='debit' THEN CONTINUE; END IF;
   v_ref:=public.payment_canonical(r->>'transaction_reference'); v_dest:=public.payment_canonical(r->>'destination_account',true);
   BEGIN
     v_amount:=(r->>'amount_minor')::bigint; v_paid:=(r->>'paid_at')::timestamptz;
   EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR invalid_datetime_format OR datetime_field_overflow THEN
     v_problem:='invalid_fields';
   END;
   IF length(v_ref) NOT BETWEEN 1 AND 120 OR v_ref !~ '^[[:alnum:]/_.:-]+$' THEN v_problem:='missing_or_invalid_reference'; END IF;
   IF r->>'amount_minor' !~ '^[0-9]+$' OR v_amount IS NULL OR v_amount<=0 OR v_amount>9007199254740991 OR r->>'currency' IS DISTINCT FROM 'SDG' THEN v_problem:='invalid_amount_or_currency'; END IF;
   IF v_paid IS NULL OR NOT isfinite(v_paid) OR v_paid<p_coverage_start OR v_paid>p_coverage_end THEN v_problem:='outside_statement_coverage'; END IF;
   IF r->>'status' IS NULL OR r->>'status' NOT IN ('success','reversal') THEN v_problem:='unsupported_status'; END IF;
   IF length(v_dest)<3 OR (v_dest<>public.payment_canonical(a.account_number,true) AND NOT EXISTS(SELECT 1 FROM unnest(a.aliases) x WHERE public.payment_canonical(x,true)=v_dest)) THEN v_problem:='destination_mismatch'; END IF;
   IF v_problem IS NOT NULL THEN
     v_issues:=v_issues||jsonb_build_array(jsonb_build_object('row',v_index,'reason',v_problem)); CONTINUE;
   END IF;
   SELECT * INTO t FROM public.payment_bank_transactions WHERE account_id=a.id AND transaction_reference=v_ref FOR UPDATE;
   IF t.id IS NULL THEN
     INSERT INTO public.payment_bank_transactions(account_id,statement_id,transaction_reference,amount_minor,currency,paid_at,destination_account,reversed,flags)
     VALUES(a.id,s.id,v_ref,v_amount,'SDG',v_paid,v_dest,r->>'status'='reversal',CASE WHEN r->>'status'='reversal' THEN ARRAY['reversal'] ELSE '{}'::text[] END) RETURNING * INTO t;
     v_count:=v_count+1;
   ELSE
     IF t.amount_minor<>v_amount OR t.paid_at<>v_paid OR t.currency<>r->>'currency' THEN v_problem:='conflicting_statement_rows'; END IF;
     IF r->>'status'='reversal' THEN v_problem:='reversal'; END IF;
     IF v_problem IS NOT NULL THEN
       UPDATE public.payment_bank_transactions SET flags=ARRAY(SELECT DISTINCT x FROM unnest(flags||ARRAY[v_problem]) x),reversed=reversed OR r->>'status'='reversal' WHERE id=t.id;
     END IF;
   END IF;
   IF r->>'status'='reversal' THEN v_problem:='reversal'; END IF;
   IF v_problem IS NOT NULL THEN
     v_issues:=v_issues||jsonb_build_array(jsonb_build_object('row',v_index,'reason',v_problem,'transaction_id',t.id));
     INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state)
       SELECT p_actor_id,o.id,'statement_flagged_payment',v_problem,to_jsonb(o),jsonb_build_object('statement_id',s.id,'transaction_id',t.id,'flag',v_problem)
       FROM public.payment_orders o JOIN public.payment_matches m ON m.order_id=o.id WHERE m.transaction_id=t.id;
     UPDATE public.payment_orders SET reconciliation_status='flagged',flags=ARRAY(SELECT DISTINCT x FROM unnest(flags||ARRAY[v_problem]) x)
       WHERE id IN (SELECT order_id FROM public.payment_matches WHERE transaction_id=t.id);
   END IF;
 END LOOP;
 UPDATE public.payment_statement_imports SET status='confirmed',rows=p_rows,coverage_start=p_coverage_start,coverage_end=p_coverage_end,
   -- Invalid/unparsed rows mean the upload cannot assert exhaustive coverage.
   complete=p_complete AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_issues) x WHERE x->>'reason' NOT IN ('reversal','conflicting_statement_rows')),
   issues=v_issues,confirmed_at=now() WHERE id=s.id RETURNING * INTO s;
 INSERT INTO public.payment_audit_events(actor_id,event,reason,after_state) VALUES(p_actor_id,'statement_confirmed','Admin confirmed receiving account, rows and coverage',jsonb_build_object('statement_id',s.id,'imported',v_count,'complete',s.complete,'issues',v_issues));
 RETURN jsonb_build_object('statement',to_jsonb(s),'imported',v_count,'issues',v_issues);
END;
$$;

CREATE FUNCTION public.payment_match(p_actor_id uuid,p_order_id uuid,p_transaction_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; t public.payment_bank_transactions; m public.payment_matches; v_account uuid;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT account_id INTO v_account FROM public.payment_orders WHERE id=p_order_id;
 IF v_account IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||v_account::text,0));
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id FOR UPDATE;
 SELECT * INTO t FROM public.payment_bank_transactions WHERE id=p_transaction_id FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 IF o.accepted_at IS NULL OR t.account_id<>o.account_id OR t.amount_minor<>o.amount_minor OR t.currency<>o.snapshot->>'currency' OR t.reversed OR cardinality(t.flags)>0 THEN RAISE EXCEPTION 'transaction_conflict'; END IF;
 SELECT * INTO m FROM public.payment_matches WHERE order_id=o.id;
 IF m.id IS NOT NULL THEN
   IF m.transaction_id=t.id THEN RETURN to_jsonb(m); END IF;
   RAISE EXCEPTION 'already_matched';
 END IF;
 IF EXISTS(SELECT 1 FROM public.payment_matches WHERE transaction_id=t.id) THEN RAISE EXCEPTION 'already_matched'; END IF;
 INSERT INTO public.payment_matches(order_id,transaction_id,actor_id,method,reason) VALUES(o.id,t.id,p_actor_id,'manual',p_reason) RETURNING * INTO m;
 UPDATE public.payment_orders SET reconciliation_status='matched',flags='{}' WHERE id=o.id;
 INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state) VALUES(p_actor_id,o.id,'payment_matched',p_reason,to_jsonb(o),to_jsonb(m));
 RETURN to_jsonb(m);
END;
$$;

CREATE FUNCTION public.payment_unmatch(p_actor_id uuid,p_order_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; m public.payment_matches; v_account uuid;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT account_id INTO v_account FROM public.payment_orders WHERE id=p_order_id;
 IF v_account IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||v_account::text,0));
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id FOR UPDATE;
 DELETE FROM public.payment_matches WHERE order_id=o.id RETURNING * INTO m;
 UPDATE public.payment_orders SET reconciliation_status='flagged',flags=ARRAY['manual_unmatch'] WHERE id=o.id;
 INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state) VALUES(p_actor_id,o.id,'payment_unmatched',p_reason,to_jsonb(m));
 RETURN (SELECT to_jsonb(o1) FROM public.payment_orders o1 WHERE o1.id=o.id);
END;
$$;

CREATE FUNCTION public.payment_reconcile(p_actor_id uuid,p_account_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.payment_bank_accounts; o public.payment_orders; t public.payment_bank_transactions; m public.payment_matches; v_matched integer:=0; v_flagged integer:=0; v_awaiting integer:=0; v_problem text;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-account:'||p_account_id::text,0));
 SELECT * INTO a FROM public.payment_bank_accounts WHERE id=p_account_id;
 IF a.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 FOR o IN SELECT * FROM public.payment_orders WHERE account_id=p_account_id AND accepted_at IS NOT NULL ORDER BY id FOR UPDATE LOOP
   v_problem:=NULL;
   SELECT * INTO m FROM public.payment_matches WHERE order_id=o.id;
   IF m.id IS NOT NULL THEN
     SELECT * INTO t FROM public.payment_bank_transactions WHERE id=m.transaction_id;
     IF t.reversed OR cardinality(t.flags)>0 THEN
       UPDATE public.payment_orders SET reconciliation_status='flagged',flags=ARRAY(SELECT DISTINCT x FROM unnest(flags||t.flags) x) WHERE id=o.id;
       v_flagged:=v_flagged+1;
     ELSE v_matched:=v_matched+1; END IF;
     CONTINUE;
   END IF;
   -- Explicit unmatch decisions stay flagged until another explicit admin match.
   IF 'manual_unmatch'=ANY(o.flags) THEN v_flagged:=v_flagged+1; CONTINUE; END IF;
   IF a.adapter_config->>'sharedReferenceValidated'='true' AND length(trim(coalesce(a.adapter_config->>'validationEvidence','')))>0 THEN
     SELECT * INTO t FROM public.payment_bank_transactions WHERE account_id=a.id AND transaction_reference=o.transaction_reference;
     IF t.id IS NOT NULL THEN
       IF t.reversed OR cardinality(t.flags)>0 THEN v_problem:='statement_transaction_flagged';
       ELSIF t.amount_minor<>o.amount_minor OR t.currency<>o.snapshot->>'currency' THEN v_problem:='statement_amount_mismatch';
       ELSIF abs(extract(epoch FROM (t.paid_at-o.paid_at)))>172800 THEN v_problem:='statement_date_mismatch';
       ELSIF EXISTS(SELECT 1 FROM public.payment_matches WHERE transaction_id=t.id) THEN v_problem:='transaction_already_matched';
       ELSE
         INSERT INTO public.payment_matches(order_id,transaction_id,actor_id,method,reason) VALUES(o.id,t.id,p_actor_id,'reference','Validated shared bank reference') RETURNING * INTO m;
         UPDATE public.payment_orders SET reconciliation_status='matched',flags='{}' WHERE id=o.id;
         INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state) VALUES(p_actor_id,o.id,'payment_reconciled','Validated shared bank reference',to_jsonb(o),to_jsonb(m));
         v_matched:=v_matched+1; CONTINUE;
       END IF;
     END IF;
   END IF;
   IF v_problem IS NULL AND o.paid_at<=now()-interval '48 hours' AND coalesce((
     SELECT range_agg(tstzrange(coverage_start,coverage_end,'[]')) @> tstzrange(o.paid_at,o.paid_at+interval '48 hours','[]')
       FROM public.payment_statement_imports WHERE account_id=a.id AND status='confirmed' AND complete
         AND coverage_start<=o.paid_at+interval '48 hours' AND coverage_end>=o.paid_at
   ),false) THEN
     -- Without a validated mapping absence of an exact reference is inconclusive.
     v_problem:=CASE WHEN a.adapter_config->>'sharedReferenceValidated'='true' THEN 'missing_bank_credit' ELSE 'reference_mapping_unverified' END;
   END IF;
   IF v_problem IS NOT NULL THEN
     UPDATE public.payment_orders SET reconciliation_status='flagged',flags=ARRAY(SELECT DISTINCT x FROM unnest(flags||ARRAY[v_problem]) x) WHERE id=o.id;
     IF o.reconciliation_status<>'flagged' OR NOT v_problem=ANY(o.flags) THEN
       INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state) VALUES(p_actor_id,o.id,'reconciliation_flagged',v_problem,to_jsonb(o),jsonb_build_object('flags',v_problem));
     END IF;
     v_flagged:=v_flagged+1;
   ELSE
     IF o.reconciliation_status='flagged' THEN v_flagged:=v_flagged+1;
     ELSE v_awaiting:=v_awaiting+1; END IF;
   END IF;
 END LOOP;
 RETURN jsonb_build_object('matched',v_matched,'flagged',v_flagged,'awaiting',v_awaiting);
END;
$$;

CREATE FUNCTION public.payment_finish_receipt(p_receipt_id uuid,p_lease_token uuid,p_fields jsonb,p_reasons text[],p_sha256 text,p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts; o public.payment_orders; v_reasons text[]; v_user uuid;
BEGIN
 SELECT user_id INTO v_user FROM public.payment_receipts WHERE id=p_receipt_id;
 IF v_user IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||v_user::text,0));
 SELECT o1.* INTO o FROM public.payment_orders o1 JOIN public.payment_receipts r1 ON r1.order_id=o1.id WHERE r1.id=p_receipt_id FOR UPDATE OF o1;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id FOR UPDATE;
 IF o.accepted_at IS NOT NULL THEN RETURN to_jsonb(o); END IF;
 IF r.status<>'processing' OR r.lease_token IS DISTINCT FROM p_lease_token OR r.lease_until<=now() THEN RAISE EXCEPTION 'lease_expired'; END IF;
 IF (p_sha256 IS NOT NULL AND p_sha256 !~ '^[a-f0-9]{64}$') OR (r.sha256 IS NOT NULL AND r.sha256 IS DISTINCT FROM p_sha256) THEN RAISE EXCEPTION 'invalid_input'; END IF;
 v_reasons:=coalesce(p_reasons,'{}');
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

CREATE FUNCTION public.payment_receipt_error(p_receipt_id uuid,p_lease_token uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts; o public.payment_orders; v_user uuid;
BEGIN
 IF p_reason IS NULL OR p_reason !~ '^[a-z_]{3,80}$' THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT user_id INTO v_user FROM public.payment_receipts WHERE id=p_receipt_id;
 IF v_user IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||v_user::text,0));
 SELECT o1.* INTO o FROM public.payment_orders o1 JOIN public.payment_receipts r1 ON r1.order_id=o1.id WHERE r1.id=p_receipt_id FOR UPDATE OF o1;
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id FOR UPDATE;
 IF o.accepted_at IS NOT NULL THEN RETURN to_jsonb(o); END IF;
 IF r.status<>'processing' OR r.lease_token IS DISTINCT FROM p_lease_token OR r.lease_until<=now() THEN RAISE EXCEPTION 'lease_expired'; END IF;
 UPDATE public.payment_receipts SET status=CASE WHEN processing_attempts>=3 THEN 'needs_review' ELSE 'uploaded' END,
   reasons=ARRAY[p_reason],lease_token=NULL,lease_until=NULL WHERE id=r.id;
 UPDATE public.payment_orders SET status='needs_review',flags=ARRAY[p_reason] WHERE id=o.id RETURNING * INTO o;
 INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason) VALUES(v_user,o.id,'receipt_processing_error',p_reason);
 RETURN to_jsonb(o);
END;
$$;

CREATE FUNCTION public.payment_preview_statement(p_actor_id uuid,p_statement_id uuid,p_rows jsonb,p_issues text[],p_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.payment_statement_imports;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>10000 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT * INTO s FROM public.payment_statement_imports WHERE id=p_statement_id FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 IF s.status='confirmed' THEN RAISE EXCEPTION 'order_closed'; END IF;
 IF p_sha256 IS DISTINCT FROM s.sha256 THEN RAISE EXCEPTION 'statement_hash_mismatch'; END IF;
 UPDATE public.payment_statement_imports SET status='preview',rows=p_rows,issues=to_jsonb(coalesce(p_issues,'{}'::text[])),error=NULL WHERE id=s.id RETURNING * INTO s;
 RETURN to_jsonb(s);
END;
$$;

CREATE FUNCTION public.payment_statement_error(p_actor_id uuid,p_statement_id uuid,p_error text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.payment_statement_imports;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF p_error IS NULL OR p_error !~ '^[a-z_]{3,80}$' THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT * INTO s FROM public.payment_statement_imports WHERE id=p_statement_id FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 IF s.status='confirmed' THEN RETURN to_jsonb(s); END IF;
 UPDATE public.payment_statement_imports SET error=p_error WHERE id=s.id RETURNING * INTO s;
 RETURN to_jsonb(s);
END;
$$;

CREATE FUNCTION public.payment_review(p_actor_id uuid,p_order_id uuid,p_action text,p_reason text,p_fields jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.payment_orders; r public.payment_receipts; v_reasons text[]; v_user uuid; v_before jsonb;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 SELECT user_id INTO v_user FROM public.payment_orders WHERE id=p_order_id;
 IF v_user IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-user:'||v_user::text,0));
 SELECT * INTO o FROM public.payment_orders WHERE id=p_order_id FOR UPDATE;
 v_before:=to_jsonb(o)||jsonb_build_object('grant',(SELECT to_jsonb(g) FROM public.subscription_grants g WHERE g.order_id=o.id));
 IF p_action='approve' THEN
   IF o.accepted_at IS NULL THEN
     SELECT * INTO r FROM public.payment_receipts WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
     v_reasons:=public.payment_accept_order(o.id,r.id,coalesce(p_fields,r.fields),r.sha256,true);
     IF cardinality(v_reasons)>0 THEN
       UPDATE public.payment_orders SET status='needs_review',flags=v_reasons WHERE id=o.id;
       UPDATE public.payment_receipts SET reasons=v_reasons,status='needs_review' WHERE id=r.id;
     END IF;
   END IF;
 ELSIF p_action IN ('reject','request_evidence') THEN
   IF o.accepted_at IS NOT NULL THEN RAISE EXCEPTION 'order_closed'; END IF;
   UPDATE public.payment_orders SET status=CASE WHEN p_action='reject' THEN 'rejected' ELSE 'needs_review' END,flags=ARRAY[p_action],
     replacement_expires_at=CASE WHEN p_action='request_evidence' THEN now()+interval '24 hours' ELSE NULL END WHERE id=o.id;
   UPDATE public.payment_receipts SET status=CASE WHEN p_action='reject' THEN 'rejected' ELSE 'needs_review' END,lease_token=NULL,lease_until=NULL WHERE order_id=o.id AND status<>'accepted';
 ELSIF p_action IN ('revoke','restore') THEN
   IF o.accepted_at IS NULL THEN RAISE EXCEPTION 'invalid_action'; END IF;
   UPDATE public.subscription_grants SET revoked_at=CASE WHEN p_action='revoke' THEN coalesce(revoked_at,now()) ELSE NULL END WHERE order_id=o.id;
   PERFORM public.payment_recompute_grants(o.user_id);
 ELSE RAISE EXCEPTION 'invalid_action'; END IF;
 INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason,before_state,after_state)
 SELECT p_actor_id,o.id,p_action,p_reason,v_before,to_jsonb(o1)||jsonb_build_object('grant',(SELECT to_jsonb(g) FROM public.subscription_grants g WHERE g.order_id=o.id)) FROM public.payment_orders o1 WHERE o1.id=o.id;
 RETURN (SELECT to_jsonb(o1) FROM public.payment_orders o1 WHERE o1.id=o.id);
END;
$$;

CREATE FUNCTION public.payment_configure(p_actor_id uuid,p_kind text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_before jsonb; v_after jsonb; v_limits jsonb; v_id uuid; k text; v_value numeric;
BEGIN
 PERFORM public.payment_assert_admin(p_actor_id);
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_input'; END IF;
 IF p_kind='plan' THEN
   v_limits:=p_data->'limits';
   IF p_data->>'price_minor' IS NOT NULL AND p_data->>'price_minor' !~ '^[0-9]+$' THEN RAISE EXCEPTION 'invalid_input'; END IF;
   FOREACH k IN ARRAY ARRAY['chat','quiz','guide'] LOOP
     IF jsonb_typeof(v_limits->k) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'invalid_input'; END IF;
     v_value:=(v_limits->>k)::numeric;
     IF v_value<=0 OR v_value>100000 OR trunc(v_value)<>v_value THEN RAISE EXCEPTION 'invalid_input'; END IF;
   END LOOP;
   SELECT to_jsonb(p) INTO v_before FROM public.payment_plans p WHERE id='premium_monthly' FOR UPDATE;
   UPDATE public.payment_plans SET price_minor=(p_data->>'price_minor')::bigint,currency=coalesce(p_data->>'currency','SDG'),duration_days=coalesce((p_data->>'duration_days')::integer,30),limits=v_limits,enabled=coalesce((p_data->>'enabled')::boolean,false),updated_at=now() WHERE id='premium_monthly' RETURNING to_jsonb(payment_plans.*) INTO v_after;
 ELSIF p_kind='account' THEN
   v_id:=coalesce((p_data->>'id')::uuid,gen_random_uuid());
   SELECT to_jsonb(a) INTO v_before FROM public.payment_bank_accounts a WHERE id=v_id FOR UPDATE;
   IF v_before IS NOT NULL AND (v_before->>'bank' IS DISTINCT FROM p_data->>'bank'
      OR public.payment_canonical(v_before->>'account_number',true)<>public.payment_canonical(p_data->>'account_number',true))
      AND (EXISTS(SELECT 1 FROM public.payment_orders WHERE account_id=v_id) OR EXISTS(SELECT 1 FROM public.payment_statement_imports WHERE account_id=v_id)) THEN
     RAISE EXCEPTION 'account_identity_in_use';
   END IF;
   IF jsonb_typeof(coalesce(p_data->'adapter_config','{}'))<>'object' OR jsonb_typeof(coalesce(p_data->'aliases','[]'))<>'array'
     OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(p_data->'aliases','[]')) x WHERE length(public.payment_canonical(x,true))<3 OR length(x)>120) THEN RAISE EXCEPTION 'invalid_input'; END IF;
   IF EXISTS(
     SELECT 1 FROM public.payment_bank_accounts a
     CROSS JOIN LATERAL unnest(a.aliases||ARRAY[a.account_number]) existing(value)
     CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(p_data->'aliases','[]')||jsonb_build_array(coalesce(p_data->>'account_number',''))) proposed(value)
     WHERE a.id<>v_id AND a.bank=p_data->>'bank' AND length(public.payment_canonical(existing.value,true))>0
       AND public.payment_canonical(existing.value,true)=public.payment_canonical(proposed.value,true)
   ) THEN RAISE EXCEPTION 'duplicate_receiving_account'; END IF;
   INSERT INTO public.payment_bank_accounts(id,bank,display_name,account_number,aliases,enabled,auto_accept_enabled,adapter_config)
   VALUES(v_id,p_data->>'bank',p_data->>'display_name',coalesce(p_data->>'account_number',''),ARRAY(SELECT jsonb_array_elements_text(coalesce(p_data->'aliases','[]'))),coalesce((p_data->>'enabled')::boolean,false),coalesce((p_data->>'auto_accept_enabled')::boolean,false),coalesce(p_data->'adapter_config','{}'))
   ON CONFLICT(id) DO UPDATE SET bank=excluded.bank,display_name=excluded.display_name,account_number=excluded.account_number,aliases=excluded.aliases,enabled=excluded.enabled,auto_accept_enabled=excluded.auto_accept_enabled,adapter_config=excluded.adapter_config,updated_at=now()
   RETURNING to_jsonb(payment_bank_accounts.*) INTO v_after;
 ELSE RAISE EXCEPTION 'invalid_action'; END IF;
 INSERT INTO public.payment_audit_events(actor_id,event,reason,before_state,after_state) VALUES(p_actor_id,'configure_'||p_kind,'Admin configuration',v_before,v_after);
 RETURN v_after;
END;
$$;

INSERT INTO public.payment_plans(id) VALUES('premium_monthly');
INSERT INTO public.payment_bank_accounts(bank,display_name) VALUES('bok','Bank of Khartoum / Bankak'),('ocash','O-Cash'),('fawri','Fawri');

-- Explicit permissions defeat Supabase's permissive default grants on new tables.
DO $$
DECLARE t text; f record;
BEGIN
 FOREACH t IN ARRAY ARRAY['payment_admins','payment_plans','payment_bank_accounts','payment_orders','payment_receipts','subscription_grants','payment_statement_imports','payment_bank_transactions','payment_matches','payment_audit_events'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
   EXECUTE format('GRANT SELECT ON public.%I TO service_role',t);
 END LOOP;
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'payment_%' OR p.proname='statement_confirm') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.signature);
 END LOOP;
END;
$$;
-- Persist evidence identity before invoking an external extractor, so manual review
-- remains possible during an outage. Only the current processing lease may write.
CREATE FUNCTION public.payment_record_receipt_hash(p_receipt_id uuid,p_lease_token uuid,p_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts;
BEGIN
 SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt_id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
 IF r.status<>'processing' OR r.lease_token IS DISTINCT FROM p_lease_token OR r.lease_until<=now() THEN RAISE EXCEPTION 'lease_expired'; END IF;
 IF p_sha256 IS NULL OR p_sha256 !~ '^[a-f0-9]{64}$' OR (r.sha256 IS NOT NULL AND r.sha256<>p_sha256) THEN RAISE EXCEPTION 'invalid_input'; END IF;
 UPDATE public.payment_receipts SET sha256=p_sha256 WHERE id=r.id RETURNING * INTO r;
 RETURN to_jsonb(r);
END;
$$;
REVOKE ALL ON FUNCTION public.payment_record_receipt_hash(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
-- Service role intentionally has read-only table grants: mutations use audited RPCs.
GRANT EXECUTE ON FUNCTION public.payment_create_order(uuid,uuid), public.payment_start_receipt(uuid,uuid,uuid,text),
 public.payment_record_receipt_hash(uuid,uuid,text),
 public.payment_claim_receipt(uuid,uuid), public.payment_finish_receipt(uuid,uuid,jsonb,text[],text,boolean),
 public.payment_receipt_error(uuid,uuid,text), public.payment_preview_statement(uuid,uuid,jsonb,text[],text), public.payment_statement_error(uuid,uuid,text),
 public.payment_review(uuid,uuid,text,text,jsonb), public.payment_configure(uuid,text,jsonb),
 public.payment_start_statement(uuid,uuid,uuid,text,text), public.statement_confirm(uuid,uuid,jsonb,timestamptz,timestamptz,boolean),
 public.payment_match(uuid,uuid,uuid,text), public.payment_unmatch(uuid,uuid,text), public.payment_reconcile(uuid,uuid)
 TO service_role;
GRANT SELECT ON public.payment_orders,public.subscription_grants TO authenticated;
-- Receipt fields are available only through server-selected DTOs (lease_token is secret).
GRANT SELECT (id,order_id,user_id,storage_path,fields,reasons,status,created_at,processed_at) ON public.payment_receipts TO authenticated;
CREATE POLICY payment_orders_owner_read ON public.payment_orders FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
CREATE POLICY payment_receipts_owner_read ON public.payment_receipts FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
CREATE POLICY subscription_grants_owner_read ON public.subscription_grants FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
REVOKE ALL ON SEQUENCE public.payment_audit_events_id_seq FROM PUBLIC,anon,authenticated,service_role;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('payment-receipts','payment-receipts',false,5242880,ARRAY['image/jpeg','image/png']),
 ('payment-statements','payment-statements',false,10485760,ARRAY['text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/pdf'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- A restrictive guard also defeats older broad storage policies in this project.
-- Supabase signed-upload tokens are issued and validated by the trusted storage service.
CREATE POLICY payment_evidence_server_only ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(bucket_id NOT IN ('payment-receipts','payment-statements'))
 WITH CHECK(bucket_id NOT IN ('payment-receipts','payment-statements'));
COMMIT;
