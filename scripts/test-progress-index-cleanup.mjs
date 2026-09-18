/** Disposable PostgreSQL regression for removal of one covered progress index. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const url = new URL(process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres');
assert(['postgres:', 'postgresql:'].includes(url.protocol), 'PostgreSQL URL required');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'A disposable loopback database is required');
assert.equal(url.search, '', 'Connection URL query overrides are not permitted');
const migration = await readFile(new URL('../supabase/migrations/20260918174245_remove_redundant_progress_user_index.sql', import.meta.url), 'utf8');
assert(!migration.includes('\0'), 'Migration contains NUL bytes');
const nonce = `${Date.now()}_${process.pid}`;
const database = `progress_index_test_${nonce}`;
const reader = `progress_reader_${nonce}`;
const uuidFor = n => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const uuidSql = expression => `('30000000-0000-4000-8000-' || lpad((${expression})::text,12,'0'))::uuid`;
const admin = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
let db;
let databaseCreated = false;
let roleCreated = false;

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
    CREATE TABLE public.subject_progress(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
      total_quizzes integer NOT NULL DEFAULT 0,
      payload text NOT NULL DEFAULT repeat('progress',40),
      CONSTRAINT subject_progress_user_id_subject_id_key UNIQUE(user_id,subject_id)
    );
    CREATE INDEX idx_subject_progress_user_id ON public.subject_progress(user_id);
    CREATE INDEX idx_subject_progress_subject_id ON public.subject_progress(subject_id);
    ALTER TABLE public.subject_progress ENABLE ROW LEVEL SECURITY;
    CREATE POLICY progress_owner ON public.subject_progress FOR SELECT TO ${reader}
      USING(user_id=nullif(current_setting('fixture.user_id',true),'')::uuid);
    GRANT USAGE ON SCHEMA public TO ${reader};
    GRANT SELECT ON public.subject_progress TO ${reader};
    INSERT INTO auth.users SELECT ${uuidSql('n')} FROM generate_series(1,1000) n;
    INSERT INTO public.subjects SELECT ${uuidSql('n')} FROM generate_series(1,5) n;
    INSERT INTO public.subject_progress(id,user_id,subject_id,total_quizzes)
      SELECT ${uuidSql('n')},${uuidSql('(n-1)/5+1')},${uuidSql('(n-1)%5+1')},n%20
      FROM generate_series(1,5000) n;
    ANALYZE public.subject_progress;
  `);

  const snapshot = async () => ({
    data: (await db.query(`SELECT count(*)::int AS count,md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY id)) AS digest
      FROM public.subject_progress p`)).rows,
    columns: (await db.query(`SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns
      WHERE table_schema='public' AND table_name='subject_progress' ORDER BY ordinal_position`)).rows,
    table: (await db.query(`SELECT relrowsecurity,relforcerowsecurity,relacl FROM pg_class WHERE oid='public.subject_progress'::regclass`)).rows,
    constraints: (await db.query(`SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid='public.subject_progress'::regclass ORDER BY conname`)).rows,
    policies: (await db.query(`SELECT * FROM pg_policies WHERE schemaname='public' AND tablename='subject_progress'`)).rows,
  });
  const indexes = async () => (await db.query(`SELECT c.relname,pg_get_indexdef(i.indexrelid) AS definition,i.indisvalid,i.indisready
    FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
    WHERE i.indrelid='public.subject_progress'::regclass ORDER BY c.relname`)).rows;
  const checkBehavior = async () => {
    try {
      await db.query(`SET ROLE ${reader}`);
      for (const userId of [uuidFor(1), uuidFor(1000), '']) {
        await db.query("SELECT set_config('fixture.user_id',$1,false)", [userId]);
        const { rows } = await db.query('SELECT user_id FROM public.subject_progress');
        assert.equal(rows.length, userId ? 5 : 0, 'Owner filtering must remain intact');
        assert(rows.every(row => row.user_id === userId));
      }
      await assert.rejects(db.query('UPDATE public.subject_progress SET total_quizzes=0'), { code: '42501' });
    } finally {
      await db.query('RESET ROLE');
    }
    await assert.rejects(db.query('INSERT INTO public.subject_progress(user_id,subject_id) VALUES($1,$2)', [uuidFor(1), uuidFor(1)]), { code: '23505' });
    await assert.rejects(db.query('INSERT INTO public.subject_progress(user_id,subject_id) VALUES($1,$2)', [randomUUID(), uuidFor(1)]), { code: '23503' });
    await assert.rejects(db.query('INSERT INTO public.subject_progress(user_id,subject_id) VALUES($1,$2)', [uuidFor(1), randomUUID()]), { code: '23503' });
    for (const [parent, column, remaining] of [['auth.users', 'user_id', 4995], ['public.subjects', 'subject_id', 4000]]) {
      await db.query('BEGIN');
      try {
        await db.query(`DELETE FROM ${parent} WHERE id=$1`, [uuidFor(1)]);
        assert.equal((await db.query('SELECT count(*)::int AS n FROM public.subject_progress')).rows[0].n, remaining);
        assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.subject_progress WHERE ${column}=$1`, [uuidFor(1)])).rows[0].n, 0);
      } finally {
        await db.query('ROLLBACK');
      }
    }
  };
  const dropReplacement = 'ALTER TABLE public.subject_progress DROP CONSTRAINT subject_progress_user_id_subject_id_key';
  const addReplacement = 'ALTER TABLE public.subject_progress ADD CONSTRAINT subject_progress_user_id_subject_id_key UNIQUE(user_id,subject_id)';
  const guardCases = [];
  const rejectedDrift = async (name, setup, cleanup) => {
    await db.query(setup);
    const before = await snapshot();
    const beforeIndexes = await indexes();
    await assert.rejects(db.query(migration), { code: 'P0001' });
    await db.query('ROLLBACK');
    assert.deepEqual(await indexes(), beforeIndexes, `${name}: rejected migration must leave all indexes intact`);
    assert.deepEqual(await snapshot(), before, `${name}: rejected migration must preserve the database contract`);
    await db.query(cleanup);
    guardCases.push(name);
  };
  await rejectedDrift('missing replacement', dropReplacement, addReplacement);
  await rejectedDrift('invalid replacement',
    "UPDATE pg_catalog.pg_index SET indisvalid=false WHERE indexrelid='public.subject_progress_user_id_subject_id_key'::regclass",
    "UPDATE pg_catalog.pg_index SET indisvalid=true WHERE indexrelid='public.subject_progress_user_id_subject_id_key'::regclass");
  await rejectedDrift('different leading column',
    `${dropReplacement}; ALTER TABLE public.subject_progress ADD CONSTRAINT subject_progress_user_id_subject_id_key UNIQUE(subject_id,user_id)`,
    `${dropReplacement}; ${addReplacement}`);
  await rejectedDrift('partial replacement',
    `${dropReplacement}; CREATE UNIQUE INDEX subject_progress_user_id_subject_id_key ON public.subject_progress(user_id,subject_id) WHERE total_quizzes>0`,
    `DROP INDEX public.subject_progress_user_id_subject_id_key; ${addReplacement}`);
  await rejectedDrift('different sort direction',
    'DROP INDEX public.idx_subject_progress_user_id; CREATE INDEX idx_subject_progress_user_id ON public.subject_progress(user_id DESC)',
    'DROP INDEX public.idx_subject_progress_user_id; CREATE INDEX idx_subject_progress_user_id ON public.subject_progress(user_id)');

  await checkBehavior();
  const before = await snapshot();
  const beforeIndexes = await indexes();
  assert.equal(before.data[0].count, 5000);
  await db.query(migration);
  const afterIndexes = await indexes();
  assert.deepEqual(afterIndexes, beforeIndexes.filter(index => index.relname !== 'idx_subject_progress_user_id'));
  assert.deepEqual(await snapshot(), before, 'Successful cleanup must preserve all data, columns, RLS, ACLs and constraints');
  await checkBehavior();
  await assert.rejects(db.query(migration), { code: 'P0001' });
  await db.query('ROLLBACK');
  assert.deepEqual(await indexes(), afterIndexes, 'Repeated cleanup must fail without changes');
  assert.deepEqual(await snapshot(), before);
  assert.equal((await db.query('SHOW enable_seqscan')).rows[0].enable_seqscan, 'on');
  await db.query('ANALYZE public.subject_progress');
  const result = await db.query('EXPLAIN (ANALYZE, FORMAT JSON) SELECT id FROM public.subject_progress WHERE user_id=$1', [uuidFor(500)]);
  const plan = result.rows[0]['QUERY PLAN'][0].Plan;
  const indexNames = node => [...(node['Index Name'] ? [node['Index Name']] : []), ...(node.Plans || []).flatMap(indexNames)];
  assert.equal(plan['Actual Rows'], 5);
  assert(indexNames(plan).includes('subject_progress_user_id_subject_id_key'), 'Natural owner lookup must use the surviving unique index');
  console.log(JSON.stringify({ passed: true, rows: 5000, removedIndexes: ['idx_subject_progress_user_id'],
    retainedLookupIndex: 'subject_progress_user_id_subject_id_key', planner: plan['Node Type'], guardCases,
    preserved: ['data', 'columns', 'uniqueness', 'foreign keys and cascades', 'RLS', 'ACLs', 'other indexes'], repeatedMigrationRejected: true }, null, 2));
} finally {
  await db?.end();
  try {
    if (databaseCreated) await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
    if (roleCreated) await admin.query(`DROP ROLE ${reader}`);
  } finally {
    await admin.end();
  }
}
