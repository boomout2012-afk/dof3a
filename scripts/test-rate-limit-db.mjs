import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

export async function runRateLimitTests(db, connectionString) {
  const url = new URL(connectionString);
  assert(['localhost','127.0.0.1','[::1]'].includes(url.hostname) && /^\/payments_test_\d+$/.test(url.pathname));
  assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, url.pathname.slice(1));
  await db.query(await readFile(new URL('../supabase/migrations/20261126110520_shared_request_rate_limits.sql', import.meta.url), 'utf8'));
  const signature = 'public.consume_request_rate_limit(text,integer,integer)';
  for (const role of ['anon', 'authenticated']) {
    const acl = await db.query(`SELECT has_function_privilege($1,$2,'EXECUTE') AS can_call,
      has_table_privilege($1,'app_private.request_rate_limits','SELECT,INSERT,UPDATE,DELETE') AS can_access`, [role, signature]);
    assert.deepEqual(acl.rows[0], { can_call: false, can_access: false });
  }
  const pool = new Pool({ connectionString, max: 8, options: '-c role=service_role' });
  const login = '1'.repeat(64);
  const study = '2'.repeat(64);
  const reserve = async (bucket, windowMs, max) => (await pool.query(
    'SELECT public.consume_request_rate_limit($1,$2,$3) AS retry', [bucket, windowMs, max],
  )).rows[0].retry;
  try {
    const decisions = await Promise.all(Array.from({ length: 30 }, () => reserve(login, 900000, 10)));
    assert.equal(decisions.filter(retry => retry === 0).length, 10);
    assert.equal(decisions.filter(retry => retry > 0 && retry <= 900).length, 20);
    assert.equal(await reserve(study, 60000, 20), 0, 'independent study budget');
    await db.query(`UPDATE app_private.request_rate_limits
      SET accepted_at[1] = clock_timestamp() - interval '16 minutes' WHERE bucket = $1`, [login]);
    assert.equal(await reserve(login, 900000, 10), 0, 'one old admission expires');
    assert((await reserve(login, 900000, 10)) > 0, 'the remaining admissions still count');
    await db.query(`UPDATE app_private.request_rate_limits SET expires_at = now() - interval '2 hours',
      accepted_at = ARRAY[now() - interval '3 hours'] WHERE bucket = $1`, [study]);
    await reserve('3'.repeat(64), 60000, 20);
    assert.equal((await db.query('SELECT 1 FROM app_private.request_rate_limits WHERE bucket = $1', [study])).rowCount, 0);
    console.log('Shared rate limiting passed: 10 of 30 concurrent reservations admitted, 20 blocked, separate budgets, rolling expiry, cleanup and service-only access.');
  } finally {
    await pool.end();
  }
}
