/** Disposable PostgreSQL test for student account deletion. Never uses production URLs.
 * Start a local PostgreSQL instance, then run:
 * PAYMENT_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55439/postgres node scripts/test-account-deletion-db.mjs
 *
 * Proves that, before migration 20261221120000, deleting a student who paid is
 * refused, and that after it the delete succeeds, removes study data, keeps
 * payment rows detached from the person, and leaves the audit log immutable.
 */
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { readFile } from 'node:fs/promises';

const connectionString = process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres';
const parsed = new URL(connectionString);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
  throw new Error('Account deletion tests require a disposable LOCAL PostgreSQL server.');
}
const migration = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');

const STUDENT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const ACCOUNT = '44444444-4444-4444-8444-444444444444';
const ORDER = '55555555-5555-4555-8555-555555555555';
const RECEIPT = '66666666-6666-4666-8666-666666666666';
const OTHER_ORDER = '77777777-7777-4777-8777-777777777777';

const database = `account_deletion_test_${Date.now()}`;
const admin = new Client({ connectionString });
await admin.connect();
let db;
let passed = false;
try {
  await admin.query(`CREATE DATABASE ${database}`);
  parsed.pathname = `/${database}`;
  db = new Client({ connectionString: parsed.href });
  await db.connect();
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.role',true),'');
    $$;
    GRANT USAGE ON SCHEMA auth,public TO authenticated,anon,service_role;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO authenticated,anon,service_role;
    -- Study data as in supabase/schema.sql: cascades from auth.users.
    CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE, full_name text);
    CREATE TABLE public.chat_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE, title text);
  `);
  await db.query(await migration('20260917130248_receipt_payments.sql'));
  await db.query(await migration('20260917150815_admin_workspace.sql'));

  const seed = async () => {
    await db.query(`INSERT INTO auth.users(id) VALUES($1),($2),($3) ON CONFLICT DO NOTHING`, [STUDENT, OTHER, ADMIN]);
    await db.query(`INSERT INTO public.profiles(id,full_name) VALUES($1,'Student'),($2,'Other') ON CONFLICT DO NOTHING`, [STUDENT, OTHER]);
    await db.query(`INSERT INTO public.chat_sessions(user_id,title) VALUES($1,'Physics'),($2,'Chemistry')`, [STUDENT, OTHER]);
    await db.query(`INSERT INTO public.payment_plans(id,price_minor,enabled) VALUES('premium_monthly',500000,true) ON CONFLICT DO NOTHING`);
    await db.query(`INSERT INTO public.payment_bank_accounts(id,bank,display_name,account_number,enabled)
      VALUES($1,'bok','Synthetic account','0000000123',true) ON CONFLICT DO NOTHING`, [ACCOUNT]);
    const order = (id, user, ref) => db.query(`INSERT INTO public.payment_orders(id,user_id,account_id,plan_id,snapshot,bank,destination_identity,
        expires_at,status,transaction_reference,amount_minor,paid_at,accepted_at)
      VALUES($1,$2,$3,'premium_monthly','{}'::jsonb,'bok','0000000123',now()+interval '1 day','accepted',$4,500000,now(),now())`,
      [id, user, ACCOUNT, ref]);
    await order(ORDER, STUDENT, 'REF-STUDENT-1');
    await order(OTHER_ORDER, OTHER, 'REF-OTHER-1');
    await db.query(`INSERT INTO public.payment_receipts(id,order_id,user_id,storage_path,status)
      VALUES($1,$2,$3,$4,'accepted')`, [RECEIPT, ORDER, STUDENT, `${STUDENT}/${ORDER}/${RECEIPT}.jpg`]);
    await db.query(`INSERT INTO public.subscription_grants(order_id,user_id,accepted_at,starts_at,expires_at,duration_days,limits)
      VALUES($1,$2,now(),now(),now()+interval '30 days',30,'{"chat":100,"quiz":20,"guide":20}')`, [ORDER, STUDENT]);
    // Receipt processing records the receipt owner as the audit actor.
    await db.query(`INSERT INTO public.payment_audit_events(actor_id,order_id,event,reason)
      VALUES($1,$2,'receipt_processed','')`, [STUDENT, ORDER]);
  };
  await seed();

  // 1. Before the migration, deleting a student who paid is refused.
  await assert.rejects(db.query(`DELETE FROM auth.users WHERE id=$1`, [STUDENT]), /foreign key/,
    'Without the migration the delete must fail (this is the bug being fixed)');
  console.log('Confirmed: without the migration, deleting a paying student fails');

  // 2. Apply the migration.
  await db.query(await migration('20261221120000_student_account_deletion.sql'));
  const fk = (await db.query(`SELECT conrelid::regclass::text AS tbl, confdeltype FROM pg_constraint
    WHERE contype='f' AND confrelid='auth.users'::regclass
      AND conrelid IN ('public.payment_orders'::regclass,'public.payment_receipts'::regclass,'public.subscription_grants'::regclass)
    ORDER BY 1`)).rows;
  assert.deepEqual(fk.map(r => [r.tbl, r.confdeltype]), [
    ['payment_orders', 'n'], ['payment_receipts', 'n'], ['subscription_grants', 'n'],
  ], 'Each payment table has exactly one user FK, ON DELETE SET NULL');
  const auditFk = (await db.query(`SELECT count(*)::int AS n FROM pg_constraint
    WHERE contype='f' AND conrelid='public.payment_audit_events'::regclass AND confrelid='auth.users'::regclass`)).rows[0].n;
  assert.equal(auditFk, 0, 'payment_audit_events.actor_id has no FK to auth.users');

  // 3. Deleting the student now succeeds.
  await db.query(`DELETE FROM auth.users WHERE id=$1`, [STUDENT]);
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  assert.equal((await one(`SELECT count(*)::int AS n FROM public.profiles WHERE id=$1`, [STUDENT])).n, 0, 'profile removed');
  assert.equal((await one(`SELECT count(*)::int AS n FROM public.chat_sessions WHERE user_id=$1`, [STUDENT])).n, 0, 'study data removed');
  const keptOrder = await one(`SELECT user_id,amount_minor,transaction_reference FROM public.payment_orders WHERE id=$1`, [ORDER]);
  assert.deepEqual(keptOrder, { user_id: null, amount_minor: '500000', transaction_reference: 'REF-STUDENT-1' },
    'order kept for accounting, detached from the person');
  assert.equal((await one(`SELECT user_id FROM public.payment_receipts WHERE id=$1`, [RECEIPT])).user_id, null, 'receipt detached');
  assert.equal((await one(`SELECT user_id FROM public.subscription_grants WHERE order_id=$1`, [ORDER])).user_id, null, 'grant detached');
  const audit = await one(`SELECT actor_id,event FROM public.payment_audit_events WHERE order_id=$1`, [ORDER]);
  assert.deepEqual(audit, { actor_id: STUDENT, event: 'receipt_processed' }, 'audit row unchanged');

  // 4. Nobody else is touched.
  assert.equal((await one(`SELECT user_id FROM public.payment_orders WHERE id=$1`, [OTHER_ORDER])).user_id, OTHER);
  assert.equal((await one(`SELECT count(*)::int AS n FROM public.chat_sessions WHERE user_id=$1`, [OTHER])).n, 1);
  assert.equal((await one(`SELECT count(*)::int AS n FROM public.profiles WHERE id=$1`, [OTHER])).n, 1);

  // 5. The audit log is still immutable.
  await assert.rejects(db.query(`UPDATE public.payment_audit_events SET reason='x' WHERE order_id=$1`, [ORDER]), /immutable_audit/);
  await assert.rejects(db.query(`DELETE FROM public.payment_audit_events WHERE order_id=$1`, [ORDER]), /immutable_audit/);

  // 6. Payment RPCs still work for remaining students (FKs still enforced).
  await assert.rejects(db.query(`INSERT INTO public.payment_orders(user_id,account_id,plan_id,snapshot,bank,destination_identity,expires_at)
    VALUES($1,$2,'premium_monthly','{}'::jsonb,'bok','0000000123',now())`, ['99999999-9999-4999-8999-999999999999', ACCOUNT]), /foreign key/,
    'orders still require an existing user when created');

  passed = true;
  console.log('Account deletion database tests passed');
} finally {
  await db?.end();
  if (passed) await admin.query(`DROP DATABASE IF EXISTS ${database}`);
  else console.error(`Left failed test database for inspection: ${database}`);
  await admin.end();
}
