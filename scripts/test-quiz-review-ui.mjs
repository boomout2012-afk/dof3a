/** Production Next.js navigation regression with synthetic loopback services only. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';

const origin = 'http://localhost:55444';
const backend = 'http://127.0.0.1:55443';
const artifacts = '.artifacts/quiz-review';
await mkdir(artifacts, { recursive: true });
const uid = randomUUID(), quizId = randomUUID(), sid = randomUUID();
const now = new Date().toISOString(), exp = Math.floor(Date.now()/1000)+86400;
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'quiz-fixture@example.invalid', created_at: now,
  app_metadata: { provider: 'email' }, user_metadata: { full_name: 'طالب تجريبي' }, identities: [] };
const jwt = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: uid, role: 'authenticated', aud: 'authenticated', exp })).toString('base64url')}.${Buffer.from('synthetic-signature').toString('base64url')}`;
const session = { access_token: jwt, refresh_token: 'synthetic', token_type: 'bearer', expires_in: 86400, expires_at: exp, user };
const quiz = { id: quizId, user_id: uid, subject_id: sid, chapter: 'اختبار حفظ التسليم', question_count: 15, score: null, status: 'pending', created_at: now };
const questions = Array.from({ length: 15 }, (_, index) => ({ id: randomUUID(), quiz_id: quizId,
  question_text: `اشرح مفهوم القوة ${index + 1}.`, question_type: 'essay', options: null, correct_answer: 'القوة تؤثر على الحركة.',
  user_answer: null, explanation: null, max_score: 2, earned_score: null, grading_feedback: null, grading_attempts: 0, order_num: index }));
const tables = { quizzes: [quiz], quiz_questions: questions, subjects: [{ id: sid, name_ar: 'الفيزياء', name_en: 'Physics', path: 'sciences', icon: '⚡' }],
  profiles: [{ id: uid, full_name: 'طالب تجريبي', academic_path: 'sciences', selected_subjects: ['physics'], language_preference: 'ar' }],
  usage_limits: ['chat','quiz','guide'].map(feature => ({ feature, daily_limit: 20 })),
  payment_plans: [{ id: 'premium_monthly', enabled: false, price_minor: 7999900, currency: 'SDG', duration_days: 30, limits: { chat: 100, quiz: 20, guide: 20 } }] };
let savedAnswers = null, lease = null, leaseUntil = 0, completedResult = null;
let active = 0, peak = 0, aiCalls = 0, quotaCalls = 0, starts = 0;
const errors = [], unexpected = [];
const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, backend);
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || '{}');
  const send = value => res.end(JSON.stringify(value));
  if (url.pathname === '/auth/v1/user') return send(user);
  if (url.pathname === '/auth/v1/token') return send(session);
  if (url.pathname === '/api/chat') {
    const call = ++aiCalls; peak = Math.max(peak, ++active);
    // One response fails parsing; all other successful scores must survive retry.
    await new Promise(resolve => setTimeout(resolve, 2500)); active--;
    return send({ message: { content: call === 1 ? 'temporary invalid response' : 'الدرجة: 2/2\nإجابة صحيحة.' } });
  }
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const name = url.pathname.split('/').pop();
    if (name === 'consume_request_rate_limit') return send(0);
    if (name === 'get_usage_summary') return send(['chat','quiz','guide'].map(feature => ({ feature, used: 1, daily_limit: 20, remaining: 19 })));
    if (['check_and_increment_usage','reserve_quiz_generation'].includes(name)) { quotaCalls++; return send([{ allowed: true, remaining: 19, daily_limit: 20 }]); }
    if (name === 'begin_quiz_grading') {
      if (body.p_quiz_id !== quizId || body.p_user_id !== uid) return send({ state: 'not_found' });
      if (completedResult) return send({ state: 'completed', result: completedResult });
      if (leaseUntil > Date.now()) return send({ state: 'in_progress' });
      if (!savedAnswers && !body.p_answers) return send({ state: 'invalid_answers' });
      if (savedAnswers && body.p_answers && JSON.stringify(savedAnswers) !== JSON.stringify(body.p_answers)) return send({ state: 'answers_changed' });
      savedAnswers ||= body.p_answers;
      questions.forEach(question => { question.user_answer = savedAnswers.find(answer => answer.questionId === question.id)?.answer || ''; });
      quiz.status = 'grading'; starts++; lease = randomUUID(); leaseUntil = Date.now()+90000;
      return send({ state: 'acquired', token: lease, subjectId: sid, questions });
    }
    if (name === 'prepare_quiz_question') { questions.find(q => q.id === body.p_question_id).grading_attempts++; return send(true); }
    if (name === 'save_quiz_question_score') {
      assert.equal(body.p_token, lease);
      Object.assign(questions.find(q => q.id === body.p_question_id), { earned_score: body.p_score, grading_feedback: body.p_feedback });
      return send(null);
    }
    if (name === 'release_quiz_grading') { if (body.p_token === lease) leaseUntil = 0; return send(null); }
    if (name === 'finish_quiz_grading') {
      assert(questions.every(q => q.earned_score != null)); quiz.status = 'completed'; quiz.score = 100;
      completedResult = { quizId, score: 100, questions: questions.map(q => ({ ...q, score: q.earned_score, maxScore: q.max_score })) };
      return send(completedResult);
    }
    unexpected.push(name); res.statusCode = 404; return send({ error: name });
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const name = url.pathname.split('/').pop();
    let rows = (tables[name] || []).filter(row => [...url.searchParams].every(([key,value]) => !value.startsWith('eq.') || String(row[key]) === value.slice(3)));
    if (url.searchParams.get('select')?.includes('subjects(')) rows = rows.map(row => ({ ...row, subjects: tables.subjects[0] }));
    res.setHeader('Content-Range', `0-${Math.max(0,rows.length-1)}/${rows.length}`);
    if (req.method === 'HEAD') return res.end();
    return send(req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] || null : rows);
  }
  unexpected.push(url.pathname); res.statusCode = 404; send({ error: 'Unknown fixture route' });
});
await new Promise(resolve => server.listen(55443, '127.0.0.1', resolve));
const env = { ...process.env, NEXT_DIST_DIR: '.next-quiz-review', NEXT_PUBLIC_SUPABASE_URL: backend,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt, SUPABASE_SERVICE_ROLE_KEY: jwt, AI_PROVIDER: 'ollama', OLLAMA_URL: backend,
  GEMINI_API_KEY: 'synthetic-unused', NEXT_TELEMETRY_DISABLED: '1' };
let app, browser, output = '';
const launchNext = args => {
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', ...args], { env, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  return child;
};
try {
  console.log('Building isolated production UI fixture...');
  const build = launchNext(['build']);
  assert.equal(await new Promise(resolve => build.on('exit', resolve)), 0, 'Production build failed');
  app = launchNext(['start','-p','55444','-H','127.0.0.1']);
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await fetch(origin).then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: 'sb-127-auth-token', value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`, url: origin }]);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/quiz/${quizId}`);
  await expect(page.locator('textarea')).toHaveCount(15);
  for (let index = 0; index < 15; index++) await page.locator('textarea').nth(index).fill(`الإجابة المحفوظة ${index + 1}`);
  const accepted = page.waitForResponse(r => r.url().endsWith('/api/quiz/submit') && r.status() === 202);
  await page.getByRole('button', { name: 'تسليم الاختبار', exact: true }).click();
  await accepted;
  assert.equal(quiz.status, 'grading');
  assert.equal(savedAnswers.length, 15);
  await page.goto(`${origin}/dashboard`);
  await expect(page.getByRole('link', { name: /إجاباتك محفوظة.*قيد التصحيح/ })).toBeVisible();
  await page.getByRole('link', { name: /إجاباتك محفوظة.*قيد التصحيح/ }).click();
  await expect(page.getByText('قيد التصحيح', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${artifacts}/history-reviewing.png`, fullPage: true });
  await page.reload();
  await expect(page.getByText('قيد التصحيح', { exact: true })).toBeVisible();
  await page.locator(`a[href="/quiz/${quizId}"]`).click();
  await expect(page.locator('textarea').first()).toBeDisabled();
  await expect(page.locator('textarea').first()).toHaveValue('الإجابة المحفوظة 1');
  await expect(page).toHaveURL(`${origin}/quiz/${quizId}/results`, { timeout: 60000 });
  await expect(page.getByText('100%', { exact: true }).first()).toBeVisible();
  assert.equal(aiCalls, 16, 'Only the failed answer should be retried');
  assert.equal(peak, 4); assert.equal(quotaCalls, 0); assert.equal(starts, 2);
  await page.goto(`${origin}/quiz?tab=history`);
  await expect(page.locator(`a[href="/quiz/${quizId}/results"]`)).toContainText('100%');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${artifacts}/history-completed-mobile.png`, fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log('Production UI passed: 15 answers saved, navigate away, history review badge, reload, locked answer recovery, automatic retry and results, 4 concurrent calls, no extra quota, mobile layout.');
} finally {
  await writeFile(`${artifacts}/server.log`, output);
  await browser?.close();
  app?.kill();
  server.closeAllConnections(); server.close();
}
