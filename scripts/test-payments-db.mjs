/** Disposable PostgreSQL integration tests. Never uses production environment URLs.
 * Start a local PostgreSQL instance, then run:
 * PAYMENT_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55439/postgres node scripts/test-payments-db.mjs
 */
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { readFile } from 'node:fs/promises';
import { runPaymentDatabaseTests } from './test-payments-db-cases.mjs';
import { runUsageConcurrencyTests } from './test-usage-grading-db-cases.mjs';
import { runAdminTests } from './test-admin-db.mjs';
import { runTriggerSecurityTests } from './test-trigger-security-db.mjs';
import { runRateLimitTests } from './test-rate-limit-db.mjs';

const connectionString = process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres';
const parsed = new URL(connectionString);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
  throw new Error('Payment database tests require a disposable LOCAL PostgreSQL server.');
}
const database = `payments_test_${Date.now()}`;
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
    GRANT ALL ON storage.objects TO authenticated,anon,service_role;
    CREATE POLICY old_broad_storage_policy ON storage.objects FOR ALL TO authenticated USING(true) WITH CHECK(true);
  `);
  await db.query(await readFile(new URL('../supabase/migrations/20260917130248_receipt_payments.sql', import.meta.url), 'utf8'));
  console.log(`Migration 002 applied to disposable ${database}`);
  await runPaymentDatabaseTests(parsed.href);
  // The existing installation has the admin workspace before quiz migration 003.
  // Exercise that rollout order, including the additive authority correction.
  await runAdminTests(db);
  // Reproduce the pre-existing quiz tables, then apply the usage/grading migration.
  await db.query(`
    CREATE TABLE public.quizzes(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),subject_id uuid,
      chapter text,question_count integer DEFAULT 0,score integer,status text DEFAULT 'pending' CHECK(status IN ('pending','completed')),created_at timestamptz DEFAULT now());
    CREATE TABLE public.quiz_questions(id uuid PRIMARY KEY,quiz_id uuid REFERENCES public.quizzes(id) ON DELETE CASCADE,
      question_text text,question_type text DEFAULT 'mcq',options jsonb,correct_answer text,user_answer text,explanation text,max_score numeric DEFAULT 1,grading_feedback text,order_num integer);
    CREATE TABLE public.activity_log(id uuid DEFAULT gen_random_uuid(),user_id uuid,activity_type text,subject_id uuid,title text,metadata jsonb);
    CREATE TABLE public.subject_progress(user_id uuid,subject_id uuid,total_quizzes integer DEFAULT 0,avg_quiz_score numeric DEFAULT 0,last_activity_at timestamptz,UNIQUE(user_id,subject_id));
    ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY quizzes_owner_read ON public.quizzes FOR SELECT TO authenticated USING(user_id=auth.uid());
    CREATE POLICY quiz_questions_owner_read ON public.quiz_questions FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.quizzes q WHERE q.id=quiz_id AND q.user_id=auth.uid()));
    GRANT SELECT ON public.quizzes,public.quiz_questions TO authenticated;
    GRANT SELECT ON auth.users TO service_role;
  `);
  await db.query(await readFile(new URL('../supabase/migrations/20260918100437_usage_and_grading.sql', import.meta.url), 'utf8'));
  const serverOnlyTables = ['admin_audit_events','admin_memberships','payment_admins',
    'payment_audit_events','payment_bank_accounts','payment_bank_transactions',
    'payment_matches','payment_plans','payment_statement_imports','quiz_generations'];
  const serverOnlySnapshot = async () => {
    const metadata = (await db.query(`SELECT oid,relname,relowner,relacl,relrowsecurity,relforcerowsecurity
      FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1) ORDER BY relname`, [serverOnlyTables])).rows;
    const data = {};
    for (const table of serverOnlyTables) data[table] = (await db.query(`SELECT count(*)::int AS count,
      md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY to_jsonb(t)::text)) AS digest FROM public.${table} t`)).rows[0];
    return { metadata, data };
  };
  const serverOnlyPolicies = () => db.query(`SELECT * FROM pg_policies WHERE schemaname='public' AND tablename=ANY($1)
    ORDER BY tablename,policyname`, [serverOnlyTables]);
  const serverOnlyBefore = await serverOnlySnapshot();
  assert.equal(serverOnlyBefore.metadata.length, 10);
  assert.equal((await serverOnlyPolicies()).rows.length, 0);
  const serverOnlySql = await readFile(new URL('../supabase/migrations/20260918174116_enforce_server_only_table_policies.sql', import.meta.url), 'utf8');
  for (const [setup, expected, restore] of [
    ['ALTER TABLE public.quiz_generations DISABLE ROW LEVEL SECURITY', /Unexpected server-only table state/,
      'ALTER TABLE public.quiz_generations ENABLE ROW LEVEL SECURITY'],
    ['GRANT SELECT ON public.quiz_generations TO authenticated', /Unexpected server-only client privileges/,
      'REVOKE SELECT ON public.quiz_generations FROM authenticated'],
    ['CREATE POLICY fixture_preexisting_policy ON public.quiz_generations FOR SELECT TO authenticated USING(false)', /Unexpected existing server-only policy/,
      'DROP POLICY fixture_preexisting_policy ON public.quiz_generations'],
  ]) {
    await db.query(setup);
    await assert.rejects(db.query(serverOnlySql), expected);
    await db.query('ROLLBACK');
    await db.query(restore);
    assert.equal((await serverOnlyPolicies()).rows.length, 0, 'Preflight failure must roll back policies already added to earlier tables');
    assert.deepEqual(await serverOnlySnapshot(), serverOnlyBefore, 'Rejected migration must preserve table data, ownership, grants and RLS');
  }
  await db.query(serverOnlySql);
  assert.deepEqual(await serverOnlySnapshot(), serverOnlyBefore, 'Policies must preserve table data, ownership, grants and RLS');
  const policiesAfter = (await serverOnlyPolicies()).rows;
  assert.equal(policiesAfter.length, 10);
  await assert.rejects(db.query(serverOnlySql), /Unexpected existing server-only policy/);
  await db.query('ROLLBACK');
  assert.deepEqual((await serverOnlyPolicies()).rows, policiesAfter, 'Repeated migration must reject without changing policies');
  const usageNames = ['check_and_increment_usage', 'get_usage_summary', 'reserve_quiz_generation'];
  const implementationRows = schema => db.query(`
    SELECT p.oid,p.proname,p.proowner,p.prosrc,p.proconfig,p.proargnames,p.proargtypes::text,
      p.proallargtypes,p.proargmodes,p.prorettype,p.proretset,p.prosecdef
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname=$1 AND p.proname=ANY($2) ORDER BY p.proname`, [schema, usageNames]);
  const implementationsBefore = (await implementationRows('public')).rows;
  assert.equal(implementationsBefore.length, 3);
  const entitlementBefore = (await db.query("SELECT oid,proacl,prosrc FROM pg_proc WHERE oid='public.effective_usage_limit(uuid,text)'::regprocedure")).rows;
  const tablesBefore = (await db.query("SELECT c.oid,c.relacl,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.oid")).rows;
  const privateUsageSql = await readFile(new URL('../supabase/migrations/20260918170931_isolate_authenticated_usage_implementations.sql', import.meta.url), 'utf8');
  await db.query(privateUsageSql);
  assert.deepEqual((await implementationRows('app_private')).rows, implementationsBefore, 'Moving implementations must preserve OIDs, bodies, guards and signatures');
  const wrappersBeforeRepeat = (await implementationRows('public')).rows;
  assert(wrappersBeforeRepeat.every(row => !row.prosecdef));
  await db.query(privateUsageSql);
  assert.deepEqual((await implementationRows('public')).rows, wrappersBeforeRepeat, 'Repeat application must preserve wrapper identity and behavior');
  assert.deepEqual((await implementationRows('app_private')).rows, implementationsBefore);
  assert.deepEqual((await db.query("SELECT oid,proacl,prosrc FROM pg_proc WHERE oid='public.effective_usage_limit(uuid,text)'::regprocedure")).rows, entitlementBefore, 'Server-only entitlement helper remains unchanged');
  assert.deepEqual((await db.query("SELECT c.oid,c.relacl,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.oid")).rows, tablesBefore, 'Table ACLs and RLS remain unchanged');
  await db.query(await readFile(new URL('../supabase/tests/server-only-policies.sql', import.meta.url), 'utf8'));
  assert.deepEqual(await serverOnlySnapshot(), serverOnlyBefore, 'Adversarial grants and workflow fixtures must fully roll back');
  assert.deepEqual((await serverOnlyPolicies()).rows, policiesAfter);
  console.log('Server-only policy checks passed: 10 restrictive policies, preflight rollback, unchanged data/ACL/RLS, denial despite accidental grants/permissive policies, and backend workflows.');
  await db.query(await readFile(new URL('../supabase/migrations/20260919125600_unlimited_admin_student_preview.sql', import.meta.url), 'utf8'));
  await db.query(await readFile(new URL('../supabase/migrations/20260919134052_persist_quiz_review_status.sql', import.meta.url), 'utf8'));
  await db.query(await readFile(new URL('../supabase/tests/quiz-review-status.sql', import.meta.url), 'utf8'));
  console.log('Quiz review persistence checks passed: accepted status, immutable answers, resume without resubmission, saved scores, terminal review, and unchanged usage.');
  await db.query(await readFile(new URL('../supabase/tests/admin-preview-usage.sql', import.meta.url), 'utf8'));
  console.log('Unlimited admin preview checks passed: both roles, all features, exhausted allowance, uncharged usage, grading, forged metadata, impersonation and revocation.');
  await db.query(await readFile(new URL('../supabase/tests/private-usage-functions.sql', import.meta.url), 'utf8'));
  await db.query(await readFile(new URL('../supabase/tests/usage-grading.sql', import.meta.url), 'utf8'));
  await runUsageConcurrencyTests(parsed.href);
  await runRateLimitTests(db, parsed.href);
  console.log('Usage/grading and private implementation checks passed: preserved OIDs/bodies/signatures, repeated migration, public invoker/private definer permissions, ownership guards, quota atomicity and concurrency.');
  await runTriggerSecurityTests(db);
  passed = true;
} finally {
  await db?.end();
  await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await admin.end();
  if (passed) console.log('Payment database integration tests passed; disposable database removed.');
}
