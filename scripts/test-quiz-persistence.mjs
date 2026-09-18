/** Run the standalone SQL regression in a disposable local PostgreSQL database. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
const url = new URL(process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres');
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Requires local PostgreSQL');
const admin = new Client({ connectionString:url.href });
await admin.connect();
const database = `quiz_persistence_test_${Date.now()}`;
let db;
try {
 await admin.query(`CREATE DATABASE ${database}`);
 url.pathname=`/${database}`;
 db=new Client({ connectionString:url.href });
 await db.connect();
 await db.query(`
  DO $$ BEGIN
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users(id uuid PRIMARY KEY);
  CREATE TABLE public.subjects(id uuid PRIMARY KEY);
  CREATE TABLE public.quiz_generations(quiz_id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,submitted_answers jsonb,response jsonb);
  CREATE TABLE public.quizzes(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users,subject_id uuid REFERENCES subjects,chapter text,question_count integer,status text);
  CREATE TABLE public.quiz_questions(id uuid PRIMARY KEY,quiz_id uuid NOT NULL REFERENCES quizzes ON DELETE CASCADE,question_text text NOT NULL,question_type text NOT NULL,options jsonb,correct_answer text NOT NULL,explanation text,max_score numeric,order_num integer NOT NULL);
  GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 `);
 const migration=await readFile(new URL('../supabase/migrations/20260918104313_persist_generated_quiz_atomically.sql',import.meta.url),'utf8');
 await db.query(migration);
 await db.query(migration);
 await db.query(await readFile(new URL('../supabase/tests/quiz-persistence.sql',import.meta.url),'utf8'));
 console.log('Atomic quiz persistence passed: all four types, server scores, reservation ownership, invalid input, repeat migration and zero partial rows after question insert failure.');
} finally {
 await db?.end();
 await admin.query(`DROP DATABASE IF EXISTS ${database} WITH(FORCE)`);
 await admin.end();
}
