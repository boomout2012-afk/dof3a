BEGIN;
-- fields now includes internal statement anchors. Student reads must use the
-- server's explicit receipt-field DTO rather than exposing this JSON via REST.
REVOKE SELECT(fields) ON public.payment_receipts FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
