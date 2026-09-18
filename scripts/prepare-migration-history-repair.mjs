/** Generates the reviewed, one-time metadata repair. Never connects to a database. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const baseline = JSON.parse(await readFile(new URL('scripts/migration-history-baseline.json', root), 'utf8'));
const fingerprint = (await readFile(new URL('scripts/migration-history-schema-fingerprint.sql', root), 'utf8')).trim();
const compactHash = (sql) => createHash('md5').update(sql.replace(/\s/g, '')).digest('hex');
const files = (await readdir(new URL('supabase/migrations/', root))).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
const versions = files.map((file) => file.split('_')[0]);
if (new Set(versions).size !== versions.length) throw new Error('Duplicate local migration versions.');
const sources = new Map();
for (const entry of [...baseline.recorded, ...baseline.missing]) {
  const file = `${entry.version}_${entry.name}.sql`;
  if (!files.includes(file)) throw new Error(`Missing canonical migration: ${file}`);
  const sql = await readFile(new URL(`supabase/migrations/${file}`, root), 'utf8');
  if (compactHash(sql) !== entry.compact_md5) throw new Error(`Migration source drift: ${file}`);
  sources.set(entry.version, sql);
}
const quote = (value, tag) => {
  if (value.includes(`$${tag}$`)) throw new Error(`Unexpected SQL delimiter: ${tag}`);
  return `$${tag}$${value}$${tag}$`;
};
const expected = quote(JSON.stringify(baseline.recorded), 'expected_history');
const assignments = baseline.missing.map((entry, index) => `  source_${index} text := ${quote(sources.get(entry.version), `recorded_source_${index}`)};`).join('\n');
const sourceGuards = baseline.missing.map((entry, index) => `  IF md5(regexp_replace(source_${index}, '[[:space:]]', '', 'g')) <> '${entry.compact_md5}' THEN
    RAISE EXCEPTION 'Repair source fingerprint drift: ${entry.version}';
  END IF;`).join('\n');
const values = baseline.missing.map((entry, index) => `    ('${entry.version}', '${entry.name}', ARRAY[source_${index}])`).join(',\n');
const historyGuards = `  IF (SELECT count(*) FROM supabase_migrations.schema_migrations) <> ${baseline.recorded.length} THEN
    RAISE EXCEPTION 'Migration history count changed; repeat the read-only preflight';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(${expected}::jsonb)
      AS expected(version text, name text, sql_md5 text, compact_md5 text)
    LEFT JOIN supabase_migrations.schema_migrations actual USING (version)
    WHERE actual.version IS NULL OR actual.name IS DISTINCT FROM expected.name
      OR cardinality(actual.statements) IS DISTINCT FROM 1
      OR md5(array_to_string(actual.statements, E'\\n')) IS DISTINCT FROM expected.sql_md5
      OR md5(regexp_replace(array_to_string(actual.statements, E'\\n'), '[[:space:]]', '', 'g')) IS DISTINCT FROM expected.compact_md5
      OR actual.created_by IS NULL OR actual.idempotency_key IS NOT NULL OR actual.rollback IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Recorded migration metadata changed; no history was repaired';
  END IF;
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version IN ('001','20260917150815')) THEN
    RAISE EXCEPTION 'An intended repair version already exists; inspect rather than overwrite';
  END IF;`;
const sql = `-- One-time metadata repair for project ${baseline.project_ref}; prepared from ${baseline.verified_at} read-only evidence.
-- Run before any new migration. Only the two INSERTs below alter the database.
-- Migration SQL is stored as text, never executed. Existing history is never updated or deleted.
-- The original 001 application date is unknown; its numeric version is retained without inventing a date.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.admin_memberships, public.admin_audit_events, public.quiz_questions IN ACCESS SHARE MODE;
DO $history_repair$
DECLARE
  actual_fingerprint text;
  inserted_count integer;
${assignments}
BEGIN
${historyGuards}
  SELECT (${fingerprint}) INTO actual_fingerprint;
  IF actual_fingerprint IS DISTINCT FROM '${baseline.schema_fingerprint}' THEN
    RAISE EXCEPTION 'Live quiz/admin schema drift: expected %, received %', '${baseline.schema_fingerprint}', actual_fingerprint;
  END IF;
${sourceGuards}
  INSERT INTO supabase_migrations.schema_migrations(version, name, statements) VALUES
${values};
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  IF inserted_count <> 2 THEN RAISE EXCEPTION 'Expected exactly two history entries'; END IF;
END
$history_repair$;
COMMIT;
SELECT version, name, cardinality(statements) AS statement_count,
  md5(regexp_replace(array_to_string(statements, E'\\n'), '[[:space:]]', '', 'g')) AS compact_md5
FROM supabase_migrations.schema_migrations ORDER BY version;
`;
await mkdir(new URL('.artifacts/', root), { recursive: true });
const output = new URL('.artifacts/migration-history-repair.sql', root);
await writeFile(output, sql, 'utf8');
console.log(`Verified ${baseline.recorded.length + baseline.missing.length} baseline files; ${files.length - baseline.recorded.length - baseline.missing.length} later local migration(s).`);
console.log(`Prepared ${fileURLToPath(output)}. No database connection or SQL execution occurred.`);
