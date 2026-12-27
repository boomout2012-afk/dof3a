-- Student account deletion.
--
-- Deleting a row in auth.users must remove the student's personal data while
-- keeping payment records for accounting. Before this migration it failed for
-- any student who had ever paid:
--   * payment_orders, payment_receipts and subscription_grants referenced
--     auth.users with NO ACTION, so the delete was refused;
--   * payment_audit_events records the receipt owner as actor_id (receipt
--     processing), also with NO ACTION, and the table is immutable, so the
--     reference can neither be cascaded nor set to NULL.
--
-- After this migration:
--   * payment rows stay, with user_id set to NULL. Their remaining columns hold
--     no personal data (amounts, dates, bank references, our own receiving
--     account). Receipt images are removed by the application before the user
--     is deleted (src/lib/account/delete.ts).
--   * payment_audit_events.actor_id keeps its value but no longer has a foreign
--     key. Once the auth user and profile are gone, the UUID maps to no person.
--     Admin actors are unaffected: admin accounts cannot be deleted this way.
BEGIN;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f'
       AND c.confrelid = 'auth.users'::regclass
       AND (
         (a.attname = 'user_id' AND c.conrelid IN (
            'public.payment_orders'::regclass,
            'public.payment_receipts'::regclass,
            'public.subscription_grants'::regclass))
         OR (a.attname = 'actor_id' AND c.conrelid = 'public.payment_audit_events'::regclass)
       )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

ALTER TABLE public.payment_orders
  ALTER COLUMN user_id DROP NOT NULL,
  ADD CONSTRAINT payment_orders_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.payment_receipts
  ALTER COLUMN user_id DROP NOT NULL,
  ADD CONSTRAINT payment_receipts_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.subscription_grants
  ALTER COLUMN user_id DROP NOT NULL,
  ADD CONSTRAINT subscription_grants_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.payment_orders.user_id IS
  'NULL after the student deleted their account; the order is kept for accounting.';
COMMENT ON COLUMN public.payment_audit_events.actor_id IS
  'No foreign key: audit rows are immutable and must survive student account deletion.';

COMMIT;
