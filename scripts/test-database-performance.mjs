/** Standalone disposable PostgreSQL regression; never reads production env files. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const url = new URL(process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'A disposable local PostgreSQL instance is required');
const migration = await readFile(new URL('../supabase/migrations/20260918102332_optimize_owner_policies_and_usage_indexes.sql', import.meta.url), 'utf8');
const admin = new Client({ connectionString: url.href });
await admin.connect();
const database = `performance_test_${Date.now()}`;
let db;
try {
  await admin.query(`CREATE DATABASE ${database}`);
  url.pathname = `/${database}`;
  db = new Client({ connectionString: url.href });
  await db.connect();
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE chat_sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL);
    CREATE TABLE chat_messages(id uuid PRIMARY KEY,session_id uuid REFERENCES chat_sessions);
    CREATE TABLE quizzes(id uuid PRIMARY KEY,user_id uuid NOT NULL);
    CREATE TABLE quiz_questions(id uuid PRIMARY KEY,quiz_id uuid REFERENCES quizzes);
    CREATE TABLE study_guides(id uuid PRIMARY KEY,user_id uuid NOT NULL);
    CREATE TABLE activity_log(id uuid PRIMARY KEY,user_id uuid NOT NULL);
    CREATE TABLE subject_progress(id uuid PRIMARY KEY,user_id uuid NOT NULL);
    CREATE TABLE usage_limits(feature text PRIMARY KEY,daily_limit integer NOT NULL);
    CREATE UNIQUE INDEX usage_limits_feature_unique ON usage_limits(feature);
    CREATE TABLE daily_usage(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,feature text NOT NULL,usage_date date NOT NULL,count integer NOT NULL DEFAULT 0,
      CONSTRAINT daily_usage_user_id_feature_usage_date_key UNIQUE(user_id,feature,usage_date));
    CREATE UNIQUE INDEX daily_usage_user_feature_day_unique ON daily_usage(user_id,feature,usage_date);
    CREATE INDEX daily_usage_lookup_idx ON daily_usage(user_id,feature,usage_date);
    GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
  `);
  const policies = [
    ['profiles','profile','id', ['view','insert','update']],
    ['chat_sessions','chat sessions','user_id',['view','insert','update','delete']],
    ['study_guides','study guides','user_id',['view','insert','update','delete']],
    ['activity_log','activity','user_id',['view','insert']],
    ['subject_progress','progress','user_id',['view','insert','update']],
    ['quizzes','quizzes','user_id',['view']],
  ];
  for (const [table, label, column, verbs] of policies) {
    await db.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    for (const verb of verbs) await db.query(`CREATE POLICY "Users can ${verb} own ${label}" ON ${table}
      FOR ${verb === 'view' ? 'SELECT' : verb.toUpperCase()} ${verb === 'insert' ? 'WITH CHECK' : 'USING'}(auth.uid()=${column})`);
  }
  await db.query(`
    ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Users can view messages in own sessions" ON chat_messages FOR SELECT USING(EXISTS(SELECT 1 FROM chat_sessions WHERE id=chat_messages.session_id AND user_id=auth.uid()));
    CREATE POLICY "Users can insert messages in own sessions" ON chat_messages FOR INSERT WITH CHECK(EXISTS(SELECT 1 FROM chat_sessions WHERE id=chat_messages.session_id AND user_id=auth.uid()));
    ALTER TABLE quiz_questions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Users can view questions in own quizzes" ON quiz_questions FOR SELECT USING(EXISTS(SELECT 1 FROM quizzes WHERE id=quiz_questions.quiz_id AND user_id=auth.uid()));
    ALTER TABLE daily_usage ENABLE ROW LEVEL SECURITY;
    CREATE POLICY daily_usage_own_read ON daily_usage FOR SELECT TO authenticated USING(user_id=auth.uid());
  `);
  const users = ['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
  for (const user of users) {
    await db.query('INSERT INTO profiles VALUES($1)', [user]);
    for (const table of ['chat_sessions','quizzes','study_guides','activity_log','subject_progress'])
      await db.query(`INSERT INTO ${table}(id,user_id) VALUES($1,$1)`, [user]);
    await db.query('INSERT INTO chat_messages VALUES($1,$1);', [user]);
    await db.query('INSERT INTO quiz_questions VALUES($1,$1);', [user]);
    await db.query("INSERT INTO daily_usage(user_id,feature,usage_date) VALUES($1,'chat',CURRENT_DATE)", [user]);
  }
  const tables = ['profiles','chat_sessions','chat_messages','quizzes','quiz_questions','study_guides','activity_log','subject_progress','daily_usage'];
  const snapshot = async () => (await db.query(`SELECT tablename,policyname,permissive,roles,cmd FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`)).rows;
  const acl = async () => (await db.query(`SELECT relname,relacl FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname`)).rows;
  const isolation = async () => {
    for (const role of ['authenticated','anon','service_role']) {
      await db.query(`SET ROLE ${role}`);
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [role === 'anon' ? '' : users[0]]);
      for (const table of tables) {
        const total = (await db.query(`SELECT count(*)::int AS total FROM ${table}`)).rows[0].total;
        assert.equal(total, role === 'service_role' ? 2 : role === 'anon' ? 0 : 1, `${role} isolation for ${table}`);
      }
      await db.query('RESET ROLE');
    }
  };
  await isolation();
  const initialPolicies = await snapshot(), initialAcl = await acl();
  assert.equal(initialPolicies.length, 21);
  await db.query('SET ROLE authenticated');
  const beforePlan = (await db.query('EXPLAIN(FORMAT JSON) SELECT id FROM chat_sessions')).rows[0]['QUERY PLAN'];
  await db.query('RESET ROLE');
  await db.query(migration);
  const firstExpressions = (await db.query("SELECT qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname")).rows;
  await db.query(migration);
  assert.deepEqual(await snapshot(), initialPolicies, 'commands, roles and policy modes must not change');
  assert.deepEqual(await acl(), initialAcl, 'table permissions must not change');
  assert.deepEqual((await db.query("SELECT qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname")).rows, firstExpressions, 'reapply must not nest extra InitPlans');
  await isolation();
  await db.query('SET ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [users[0]]);
  const afterPlan = (await db.query('EXPLAIN(FORMAT JSON) SELECT id FROM chat_sessions')).rows[0]['QUERY PLAN'];
  assert(!JSON.stringify(beforePlan).includes('InitPlan'));
  assert(JSON.stringify(afterPlan).includes('InitPlan'), 'identity must be cached once by the planner');
  await assert.rejects(db.query('UPDATE study_guides SET user_id=$1 WHERE id=$2', [users[1],users[0]]), /row-level security/);
  await assert.rejects(db.query('INSERT INTO chat_messages(id,session_id) VALUES(gen_random_uuid(),$1)', [users[1]]), /row-level security/);
  await db.query('RESET ROLE');
  for (const index of ['usage_limits_feature_unique','daily_usage_user_feature_day_unique','daily_usage_lookup_idx'])
    assert.equal((await db.query('SELECT to_regclass($1) AS index', [index])).rows[0].index, null);
  await db.query("INSERT INTO usage_limits VALUES('chat',5) ON CONFLICT(feature) DO NOTHING");
  await db.query("INSERT INTO daily_usage(user_id,feature,usage_date,count) VALUES($1,'chat',CURRENT_DATE,1) ON CONFLICT(user_id,feature,usage_date) DO UPDATE SET count=daily_usage.count+1", [users[0]]);
  await assert.rejects(db.query("INSERT INTO usage_limits VALUES('chat',9)"), /duplicate key/);
  await assert.rejects(db.query("INSERT INTO daily_usage(user_id,feature,usage_date) VALUES($1,'chat',CURRENT_DATE)", [users[0]]), /duplicate key/);
  // A lone surviving unique index must never be removed by the cleanup.
  await db.query('CREATE UNIQUE INDEX usage_limits_feature_unique ON usage_limits(feature); ALTER TABLE usage_limits DROP CONSTRAINT usage_limits_pkey;');
  await db.query(migration);
  assert.equal((await db.query("SELECT to_regclass('usage_limits_feature_unique') AS index")).rows[0].index, 'usage_limits_feature_unique');
  console.log('Database performance regression passed:21 policies, owner/anonymous/service isolation, InitPlan, repeat apply, unchanged ACLs and preserved quota uniqueness/upserts.');
} finally {
  await db?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await admin.end();
}
