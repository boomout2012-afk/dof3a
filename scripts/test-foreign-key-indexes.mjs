/** Disposable PostgreSQL FK-index regression. Never reads production env files. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const url = new URL(process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres');
assert(['postgres:', 'postgresql:'].includes(url.protocol), 'PostgreSQL URL required');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'A disposable loopback PostgreSQL instance is required');
// Connection-string query parameters can override both host and database.
assert.equal(url.search, '', 'Connection URL query overrides are not permitted');
const migration = await readFile(new URL('../supabase/migrations/20260918171045_index_remaining_foreign_keys.sql', import.meta.url), 'utf8');
assert(!migration.includes('\0'), 'Migration contains NUL bytes');
const sql = migration.replace(/--[^\n]*/g, '').trim();
assert(/^BEGIN\s*;/i.test(sql) && /COMMIT\s*;$/i.test(sql), 'Run the complete transactional migration');

// Match the live target FK types, nullability, and delete actions. Unrelated
// business columns are simplified; synthetic parent variety exercises planning.
const targets = [
  ['activity_log', 'subject_id', 'public.subjects', 'uuid', 'SET NULL', true],
  ['admin_audit_events', 'actor_id', 'auth.users', 'uuid', 'NO ACTION', true],
  ['chat_sessions', 'subject_id', 'public.subjects', 'uuid', 'SET NULL', true],
  ['payment_audit_events', 'actor_id', 'auth.users', 'uuid', 'NO ACTION', true],
  ['payment_statement_imports', 'actor_id', 'auth.users', 'uuid', 'NO ACTION', false],
  ['payment_bank_transactions', 'statement_id', 'public.payment_statement_imports', 'uuid', 'NO ACTION', false],
  ['payment_matches', 'actor_id', 'auth.users', 'uuid', 'NO ACTION', false],
  ['payment_orders', 'plan_id', 'public.payment_plans', 'text', 'NO ACTION', false],
  ['quiz_generations', 'user_id', 'auth.users', 'uuid', 'CASCADE', false],
  ['quizzes', 'subject_id', 'public.subjects', 'uuid', 'SET NULL', true],
  ['study_guides', 'subject_id', 'public.subjects', 'uuid', 'SET NULL', true],
  ['subscription_grants', 'user_id', 'auth.users', 'uuid', 'NO ACTION', false],
].map(([table, column, parent, type, action, nullable]) => ({ table, column, parent, type, action, nullable }));
const nonce = `${Date.now()}_${process.pid}`;
const database = `fk_indexes_test_${nonce}`;
const reader = `fk_reader_${nonce}`;
const owner = '10000000-0000-4000-8000-000000000001';
const otherOwner = '10000000-0000-4000-8000-000000000002';
const uuidFor = n => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const seededIdSql = "('20000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid";
const admin = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
let db;
let roleCreated = false;
let databaseCreated = false;

try {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${database}`);
  databaseCreated = true;
  await admin.query(`CREATE ROLE ${reader} NOLOGIN`);
  roleCreated = true;
  url.pathname = `/${database}`;
  db = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  await db.query(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE public.subjects(id uuid PRIMARY KEY);
    CREATE TABLE public.payment_plans(id text PRIMARY KEY);
    INSERT INTO auth.users SELECT ${seededIdSql} FROM generate_series(1,5000) n;
    INSERT INTO public.subjects SELECT id FROM auth.users;
    INSERT INTO public.payment_plans SELECT 'plan_' || n FROM generate_series(1,5000) n;
    GRANT USAGE ON SCHEMA public TO ${reader};
  `);
  for (const { table, column, parent, type, action, nullable } of targets) {
    await db.query(`
      CREATE TABLE public.${table} (
        id uuid PRIMARY KEY,
        ${column} ${type} ${nullable ? '' : 'NOT NULL'} REFERENCES ${parent}(id) ON DELETE ${action},
        fixture_owner_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT '2026-09-18T00:00:00Z',
        payload text NOT NULL DEFAULT repeat('fixture',30)
        ${table === 'subscription_grants' ? ",starts_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days',revoked_at timestamptz" : ''}
      );
      -- Non-leading FK columns do not cover a parent delete/lookup by themselves.
      CREATE INDEX ${table}_existing_owner ON public.${table}(fixture_owner_id,created_at,${column});
      ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY fixture_owner_read ON public.${table} FOR SELECT TO ${reader}
        USING (fixture_owner_id = nullif(current_setting('fixture.owner',true),'')::uuid);
      GRANT SELECT ON public.${table} TO ${reader};
      INSERT INTO public.${table}(id,${column},fixture_owner_id)
      SELECT ${seededIdSql},
        ${nullable ? 'CASE WHEN n % 1000 = 0 THEN NULL ELSE ' : ''}
        ${type === 'text' ? "'plan_' || n" : seededIdSql}
        ${nullable ? 'END' : ''},
        CASE WHEN n % 2 = 0 THEN '${owner}'::uuid ELSE '${otherOwner}'::uuid END
      FROM generate_series(1,5000) n;
      ANALYZE public.${table};
    `);
  }
  await db.query(`CREATE INDEX subscription_grants_entitlements ON public.subscription_grants(user_id,starts_at,expires_at)
    WHERE revoked_at IS NULL;
    UPDATE public.subscription_grants SET revoked_at=now() WHERE id='${uuidFor(1234)}';`);

  const snapshot = async () => {
    const tables = (await db.query(`SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('public','auth') AND c.relkind='r' ORDER BY n.nspname,c.relname`)).rows;
    const constraints = (await db.query(`SELECT conrelid::regclass::text AS relation,conname,pg_get_constraintdef(oid) AS definition
      FROM pg_constraint WHERE connamespace IN ('public'::regnamespace,'auth'::regnamespace)
      ORDER BY conrelid::regclass::text,conname`)).rows;
    const policies = (await db.query("SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname")).rows;
    const columns = (await db.query(`SELECT table_schema,table_name,column_name,data_type,is_nullable,column_default
      FROM information_schema.columns WHERE table_schema IN ('public','auth')
      ORDER BY table_schema,table_name,ordinal_position`)).rows;
    const data = {};
    for (const relation of ['auth.users', 'public.subjects', 'public.payment_plans', ...targets.map(t => `public.${t.table}`)]) {
      data[relation] = (await db.query(`SELECT count(*)::int AS count,
        md5(string_agg(to_jsonb(t)::text, E'\n' ORDER BY id)) AS digest FROM ${relation} t`)).rows[0];
    }
    return { tables, constraints, policies, columns, data };
  };
  const indexes = async () => (await db.query(`SELECT c.relname,pg_get_indexdef(i.indexrelid) AS definition,i.indisvalid,i.indisready
    FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
    WHERE c.relnamespace IN ('public'::regnamespace,'auth'::regnamespace) ORDER BY c.relname`)).rows;
  const missingCoverage = async () => (await db.query(`
    SELECT c.conrelid::regclass::text AS relation,c.conname
    FROM pg_constraint c
    WHERE c.contype='f' AND c.connamespace='public'::regnamespace AND NOT EXISTS (
      SELECT 1 FROM pg_index i JOIN pg_class ix ON ix.oid=i.indexrelid JOIN pg_am am ON am.oid=ix.relam
      WHERE i.indrelid=c.conrelid AND i.indisvalid AND i.indisready
        AND am.amname='btree' AND i.indpred IS NULL AND i.indexprs IS NULL
        AND i.indnkeyatts >= cardinality(c.conkey)
        AND ARRAY(SELECT key FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS k(key,ord)
          WHERE ord <= cardinality(c.conkey) ORDER BY ord) = c.conkey
    ) ORDER BY c.conrelid::regclass::text,c.conname
  `)).rows;
  const checkIsolation = async () => {
    try {
      await db.query(`SET ROLE ${reader}`);
      for (const identity of [owner, otherOwner, '']) {
        await db.query("SELECT set_config('fixture.owner',$1,false)", [identity]);
        for (const { table } of targets) {
          assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n,
            identity ? 2500 : 0, `${table}: owner RLS for ${identity || 'anonymous'}`);
        }
      }
      await assert.rejects(db.query("INSERT INTO public.activity_log(id,fixture_owner_id) VALUES(gen_random_uuid(),$1)", [owner]), { code: '42501' });
    } finally {
      await db.query('RESET ROLE');
    }
  };
  const checkReferentialActions = async () => {
    for (const { table, column, parent, type, action, nullable } of targets) {
      await db.query('BEGIN');
      try {
        const parentId = type === 'text' ? `test_${randomUUID()}` : randomUUID();
        if (parent === 'public.payment_statement_imports') {
          await db.query(`INSERT INTO ${parent}(id,actor_id,fixture_owner_id) VALUES($1,$2,$3)`, [parentId, uuidFor(1), owner]);
        } else {
          await db.query(`INSERT INTO ${parent}(id) VALUES($1)`, [parentId]);
        }
        const childId = randomUUID();
        await db.query(`INSERT INTO public.${table}(id,${column},fixture_owner_id) VALUES($1,$2,$3)`, [childId, parentId, owner]);
        if (action === 'NO ACTION') {
          await db.query('SAVEPOINT before_parent_delete');
          await assert.rejects(db.query(`DELETE FROM ${parent} WHERE id=$1`, [parentId]), { code: '23503' });
          await db.query('ROLLBACK TO SAVEPOINT before_parent_delete');
          assert.equal((await db.query(`SELECT ${column} AS parent FROM public.${table} WHERE id=$1`, [childId])).rows[0].parent, parentId);
        } else {
          await db.query(`DELETE FROM ${parent} WHERE id=$1`, [parentId]);
          const children = (await db.query(`SELECT ${column} AS parent FROM public.${table} WHERE id=$1`, [childId])).rows;
          assert.deepEqual(children, action === 'CASCADE' ? [] : [{ parent: null }], `${table}: ${action}`);
        }
        await db.query('SAVEPOINT before_null_insert');
        const nullInsert = db.query(`INSERT INTO public.${table}(id,${column},fixture_owner_id) VALUES($1,NULL,$2)`, [randomUUID(), owner]);
        if (nullable) await nullInsert;
        else {
          await assert.rejects(nullInsert, { code: '23502' });
          await db.query('ROLLBACK TO SAVEPOINT before_null_insert');
        }
        await db.query('SAVEPOINT before_invalid_insert');
        await assert.rejects(db.query(`INSERT INTO public.${table}(id,${column},fixture_owner_id) VALUES($1,$2,$3)`,
          [randomUUID(), type === 'text' ? 'missing_parent' : randomUUID(), owner]), { code: '23503' });
        await db.query('ROLLBACK TO SAVEPOINT before_invalid_insert');
      } finally {
        await db.query('ROLLBACK');
      }
    }
  };

  assert.equal((await missingCoverage()).length, 12, 'Fixture must reproduce all 12 missing full FK indexes');
  await checkIsolation();
  await checkReferentialActions();
  const before = await snapshot();
  const beforeIndexes = await indexes();
  for (const { table } of targets) assert.equal(before.data[`public.${table}`].count, 5000);
  await db.query(migration);
  assert.deepEqual(await missingCoverage(), [], 'Every FK must have a usable leading-column B-tree index');
  assert.deepEqual(await snapshot(), before, 'Migration must preserve rows, columns, constraints, RLS and ACLs');
  const afterIndexes = await indexes();
  assert.equal(afterIndexes.length - beforeIndexes.length, 12, 'Exactly 12 indexes must be added');
  for (const index of beforeIndexes) assert.deepEqual(afterIndexes.find(i => i.relname === index.relname), index, 'Existing indexes must remain intact');
  // Versioned migrations run once. A repeated CREATE INDEX must fail safely,
  // leaving the original transaction's complete index set intact.
  await assert.rejects(db.query(migration), { code: '42P07' });
  await db.query('ROLLBACK');
  assert.deepEqual(await indexes(), afterIndexes, 'Rejected repeat application must not change indexes');
  assert.deepEqual(await snapshot(), before, 'Rejected repeat application must preserve the database contract');
  await checkIsolation();
  await checkReferentialActions();

  assert.equal((await db.query('SHOW enable_seqscan')).rows[0].enable_seqscan, 'on', 'Do not force index selection');
  const plans = [];
  const collectIndexes = node => [
    ...(node['Index Name'] ? [node['Index Name']] : []),
    ...(node.Plans || []).flatMap(collectIndexes),
  ];
  const newIndexNames = new Set(afterIndexes.filter(i => !beforeIndexes.some(old => old.relname === i.relname)).map(i => i.relname));
  for (const { table, column, type } of targets) {
    await db.query(`ANALYZE public.${table}`);
    const { rows } = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) SELECT id FROM public.${table} WHERE ${column}=$1`, [type === 'text' ? 'plan_1234' : uuidFor(1234)]);
    const plan = rows[0]['QUERY PLAN'][0].Plan;
    const selected = collectIndexes(plan);
    assert.equal(plan['Actual Rows'], 1, `${table}: selective lookup returns the matching row`);
    assert(selected.some(name => newIndexNames.has(name)), `${table}: default planner must choose the new FK index`);
    plans.push({ table, index: selected.find(name => newIndexNames.has(name)), node: plan['Node Type'] });
  }
  console.log(JSON.stringify({ passed: true, rowsPerTable: 5000, missingForeignKeyIndexesBefore: 12,
    missingForeignKeyIndexesAfter: 0, preserved: ['rows', 'columns', 'constraints', 'RLS', 'ACLs', 'existing indexes'],
    checked: ['atomic repeat rejection', 'owner isolation', 'nullability', 'orphan rejection', 'SET NULL', 'CASCADE', 'NO ACTION', 'default planner'], plans }, null, 2));
} finally {
  await db?.end();
  try {
    if (databaseCreated) await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
    if (roleCreated) await admin.query(`DROP ROLE ${reader}`);
  } finally {
    await admin.end();
  }
}
