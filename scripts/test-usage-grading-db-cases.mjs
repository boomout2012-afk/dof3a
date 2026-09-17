import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

/** Called only by the disposable local database harness. */
export async function runUsageConcurrencyTests(connectionString) {
  const url = new URL(connectionString);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || !url.pathname.includes('test')) {
    throw new Error('Usage concurrency tests require a disposable local test database');
  }
  const admin = new Client({ connectionString });
  const students = Array.from({ length: 12 }, () => new Client({ connectionString }));
  const services = Array.from({ length: 2 }, () => new Client({ connectionString }));
  const all = [admin, ...students, ...services];
  await Promise.all(all.map((client) => client.connect()));
  try {
    const userId = randomUUID();
    const quizId = randomUUID();
    const questionId = randomUUID();
    await admin.query('INSERT INTO auth.users(id) VALUES($1)', [userId]);
    await admin.query("UPDATE public.usage_limits SET daily_limit=2 WHERE feature IN ('chat','quiz')");
    await Promise.all(students.map(async (client) => {
      await client.query('SET ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [userId]);
    }));
    const attempts = await Promise.all(students.map((client) => client
      .query("SELECT * FROM public.check_and_increment_usage($1,'chat')", [userId])));
    assert.equal(attempts.filter((result) => result.rows[0].allowed).length, 2, 'Concurrent requests must reserve exactly the configured allowance');
    assert.equal((await admin.query("SELECT count FROM daily_usage WHERE user_id=$1 AND feature='chat'", [userId])).rows[0].count, 2);
    await students[0].query('SELECT * FROM public.reserve_quiz_generation($1,$2)', [userId, quizId]);
    await admin.query('INSERT INTO quizzes(id,user_id,question_count) VALUES($1,$2,1)', [quizId,userId]);
    await admin.query("INSERT INTO quiz_questions(id,quiz_id,question_text,question_type,correct_answer,max_score,order_num) VALUES($1,$2,'Question','mcq','A',1,1)", [questionId,quizId]);
    await Promise.all(services.map((client) => client.query('SET ROLE service_role')));
    const answers = JSON.stringify([{ questionId, answer: 'A' }]);
    const claims = await Promise.all(services.map((client) => client.query('SELECT begin_quiz_grading($1,$2,$3) AS result', [userId,quizId,answers])));
    assert.equal(claims.filter((result) => result.rows[0].result.state === 'acquired').length, 1, 'Only one competing request may grade');
    assert.equal(claims.filter((result) => result.rows[0].result.state === 'in_progress').length, 1);
    const oldToken = claims.find((result) => result.rows[0].result.state === 'acquired').rows[0].result.token;
    await admin.query("UPDATE quiz_generations SET lease_until=now()-interval '1 second' WHERE quiz_id=$1", [quizId]);
    const resumed = (await services[0].query('SELECT begin_quiz_grading($1,$2,$3) AS result', [userId,quizId,answers])).rows[0].result;
    assert.equal(resumed.state, 'acquired', 'A crashed worker lease must expire and permit recovery');
    assert.notEqual(resumed.token, oldToken);
    await assert.rejects(() => services[1].query('SELECT save_quiz_question_score($1,$2,$3,$4,1,NULL)', [userId,quizId,oldToken,questionId]), /Grading lease lost/);
    console.log('Usage/grading concurrent reservation and expired-lease checks passed.');
  } finally { await Promise.all(all.map((client) => client.end())); }
}
