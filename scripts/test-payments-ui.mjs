/** Real local UI with synthetic auth/storage/payment data only.
 * Requires installed Chrome and @playwright/test. Uses its own Next output in
 * .artifacts/admin-ui-next; screenshots/logs stay in .artifacts/payments-ui.
 * Both browser requests and SSR Supabase reads use synthetic localhost fixtures.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

// Next dev normalizes loopback request URLs to localhost. Keep the browser's
// Origin identical so the real same-origin login guard is exercised unchanged.
const origin = 'http://localhost:55442';
const supabaseOrigin = 'http://127.0.0.1:55441';
const artifactDir = new URL('../.artifacts/payments-ui/', import.meta.url);
await mkdir(artifactDir, { recursive: true });
const ids = { user: '10000000-0000-4000-8000-000000000001', account: '10000000-0000-4000-8000-000000000002',
  order: '10000000-0000-4000-8000-000000000003', receipt: '10000000-0000-4000-8000-000000000004', statement: '10000000-0000-4000-8000-000000000005' };
const now = new Date().toISOString();
const future = new Date(Date.now() + 30 * 86400000).toISOString();
const expiration = Math.floor(Date.now() / 1000) + 86400;
const jwt = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: ids.user, role: 'authenticated', aud: 'authenticated', exp: expiration })).toString('base64url')}.${Buffer.from('local-synthetic-signature').toString('base64url')}`;
const user = { id: ids.user, aud: 'authenticated', role: 'authenticated', email: 'ui-fixture@example.invalid', created_at: now,
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { full_name: 'طالب تجريبي' }, identities: [] };
const session = { access_token: jwt, refresh_token: 'local-synthetic-refresh', token_type: 'bearer', expires_in: 86400, expires_at: expiration, user };
const plan = { id: 'premium_monthly', price_minor: 100000, currency: 'SDG', duration_days: 30, limits: { chat: 100, quiz: 20, guide: 20 }, enabled: true };
const account = { id: ids.account, bank: 'bok', display_name: 'حساب دفعة التجريبي', account_number: '00123456', aliases: [], enabled: true, auto_accept_enabled: false,
  adapter_config: { validated: false, version: 'bankak-ar-v1', referenceMinLength: 1, referenceMaxLength: 30, referenceType: 'digits', dateOrder: 'DMY', currencyPolicy: 'explicit', allowSuccessIcon: false, sharedReferenceValidated: false, validationEvidence: '' } };
const order = { id: ids.order, user_id: ids.user, account_id: ids.account, plan_id: plan.id, snapshot: { ...plan, ...account }, created_at: now,
  expires_at: new Date(Date.now() + 86400000).toISOString(), status: 'awaiting_receipt', reconciliation_status: 'awaiting_statement', flags: [], transaction_reference: null, amount_minor: null, paid_at: null, accepted_at: null };
const receiptFields = { transaction_reference: '000001', amount_minor: 100000, currency: 'SDG', paid_at: now, destination_account: account.account_number, status: 'success' };
const receipt = { id: ids.receipt, order_id: ids.order, user_id: ids.user, storage_path: `${ids.user}/${ids.order}/${ids.receipt}.png`, sha256: 'a'.repeat(64), fields: receiptFields, reasons: ['manual_review_required'], status: 'needs_review', created_at: now };
const chronology = { status: 'needs_review', reason: 'reference_chronology_conflict', submitted_at: now,
  lower: { reference: '000000000000000000000000000095', paid_at: new Date(Date.now() - 3600000).toISOString() },
  equal: null,
  higher: { reference: '000000000000000000000000000105', paid_at: new Date(Date.now() - 1800000).toISOString() } };
const delayedReceiptFields = { ...receiptFields, transaction_reference: '000000000000000000000000000100', paid_at: new Date(Date.now() - 48 * 3600000).toISOString() };
const chronologyReceipt = { ...receipt, fields: { ...delayedReceiptFields, reference_chronology: chronology }, reasons: ['reference_chronology_conflict'] };
const statement = { id: ids.statement, account_id: ids.account, storage_path: `${ids.user}/${ids.statement}.csv`, sha256: 'b'.repeat(64), status: 'preview',
  rows: [{ ...receiptFields, status: 'unknown' }], coverage_start: new Date(Date.now() - 86400000).toISOString(), coverage_end: new Date(Date.now() + 60000).toISOString(), complete: false, created_at: now, issues: ['نوع حركة غير واضح يحتاج تأكيداً'] };
let billing = { plan, accounts: [account], orders: [], receipts: [], isAdmin: true, subscription: { tier: 'free', expires_at: null, provisional: false, grants: [] } };
const fixtureId = number => `20000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const adminOrders = Array.from({ length: 26 }, (_, index) => ({ ...order, id: index ? fixtureId(index) : order.id,
  status: index === 0 || index === 25 ? 'needs_review' : 'rejected', transaction_reference: `ORDER-${index + 1}` }));
const adminStatements = Array.from({ length: 26 }, (_, index) => index ? { ...statement, id: fixtureId(100 + index), status: 'confirmed', rows: [] } : statement);
const adminTransactions = Array.from({ length: 27 }, (_, index) => ({ ...receiptFields, id: fixtureId(200 + index), account_id: ids.account,
  statement_id: ids.statement, transaction_reference: `BANK-${index + 1}`, status: index === 26 ? 'reversal' : 'success' }));
const adminAudit = Array.from({ length: 26 }, (_, index) => ({ id: fixtureId(300 + index), action: `fixture_audit_${index + 1}`, actor_id: ids.user, reason: 'قرار تجريبي محفوظ', created_at: now, data: {} }));
let adminSummary = { plan, accounts: [account], orders: adminOrders, receipts: [chronologyReceipt], statements: adminStatements, transactions: adminTransactions, matches: [], audit: adminAudit, grants: [], metrics: { review: 2, awaiting: 0, flagged: 0, matched: 0 } };
const recorded = [];
const queries = [];
const errors = [];
const notices = [];
let storageUploads = 0;
let selectedSubjects = ['math'];
let profileAvailable = true;
let profileReads = 0;
let browserProfileReads = 0;
let expectedLoginFailure = false;
const expectedTransportReports = [];
let adminForbidden = false;
let adminRole = null;
const serverReads = [];
const unexpectedRequests = [];
const forbiddenMessage = 'هذه الصفحة متاحة لمسؤولي المدفوعات فقط.';
const expectedForbiddenReports = [];
let nextOutput = '';
let nextProcess;
let browser;
let page;
const navigationEvents = [];
const logoutScopes = [];

const stub = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] || '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  response.setHeader('Content-Type', 'application/json');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  const url = new URL(request.url, supabaseOrigin);
  if (url.pathname === '/rest/v1/rpc/consume_request_rate_limit') { response.end('0'); return; }
  if (url.pathname === '/auth/v1/user') { response.end(JSON.stringify(user)); return; }
  if (url.pathname === '/auth/v1/token') { response.end(JSON.stringify(session)); return; }
  if (url.pathname === '/auth/v1/logout') { logoutScopes.push(url.searchParams.get('scope')); response.end('{}'); return; }
  if (url.pathname === '/rest/v1/profiles') {
    profileReads++;
    if (!profileAvailable) { response.writeHead(404); response.end(JSON.stringify({ message: 'No synthetic student profile exists' })); return; }
    response.end(JSON.stringify({ id: ids.user, full_name: 'طالب تجريبي', academic_path: 'sciences', selected_subjects: selectedSubjects, language_preference: 'ar' })); return;
  }
  if (url.pathname === '/rest/v1/admin_memberships') {
    response.end(JSON.stringify(adminRole ? { role: adminRole } : null)); return;
  }
  if (url.pathname === '/rest/v1/rpc/admin_overview') {
    response.end(JSON.stringify({ students: 1, activeSubscriptions: 1, review: 2, flagged: 0, awaiting: 0, matchedTotal: 0, pendingTotal: 100000 })); return;
  }
  const tables = {
    payment_plans: [adminSummary.plan], payment_bank_accounts: adminSummary.accounts,
    payment_orders: adminSummary.orders, payment_receipts: adminSummary.receipts,
    subscription_grants: adminSummary.grants, payment_matches: adminSummary.matches,
    payment_statement_imports: adminSummary.statements,
    payment_bank_transactions: adminSummary.transactions.map(row => ({ ...row, reversed: row.status === 'reversal', flags: [], created_at: now, payment_matches: [] })),
    payment_audit_events: adminSummary.audit.map(row => ({ ...row, event: row.action, before_state: null, after_state: row.data })),
  };
  const table = url.pathname.replace('/rest/v1/', '');
  if (Object.hasOwn(tables, table)) {
    serverReads.push({ table, query: Object.fromEntries(url.searchParams) });
    let rows = tables[table].filter(Boolean);
    for (const [key, filter] of url.searchParams) {
      if (['select', 'order', 'offset', 'limit'].includes(key)) continue;
      if (key === 'or') {
        const alternatives = filter.slice(1, -1).split(',').map(value => value.split('.eq.'));
        rows = rows.filter(row => alternatives.some(([column, value]) => String(row[column]).toLowerCase() === value.toLowerCase()));
      } else if (filter.startsWith('eq.')) rows = rows.filter(row => String(Array.isArray(row[key]) ? `{${row[key].join(',')}}` : row[key]) === filter.slice(3));
      else if (filter.startsWith('in.(')) { const values = filter.slice(4, -1).split(','); rows = rows.filter(row => values.includes(String(row[key]))); }
      else if (filter.startsWith('gte.')) rows = rows.filter(row => String(row[key]) >= filter.slice(4));
      else if (filter.startsWith('ilike.')) rows = rows.filter(row => String(row[key]).toLowerCase().includes(filter.slice(6).replaceAll('%', '').toLowerCase()));
      else if (filter === 'is.null') rows = rows.filter(row => row[key] == null || (Array.isArray(row[key]) && row[key].length === 0));
      else throw new Error(`Unsupported synthetic PostgREST filter: ${key}=${filter}`);
    }
    const total = rows.length;
    const offset = Number(url.searchParams.get('offset') || 0);
    const limit = Number(url.searchParams.get('limit') || total);
    const range = request.headers.range?.match(/(\d+)-(\d+)/);
    rows = range ? rows.slice(Number(range[1]), Number(range[2]) + 1) : rows.slice(offset, offset + limit);
    response.setHeader('Content-Range', `${rows.length ? `${offset}-${offset + rows.length - 1}` : '*'}/${total}`);
    if (request.method === 'HEAD') { response.end(); return; }
    response.end(JSON.stringify(rows)); return;
  }
  if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
    for await (const chunk of request) { void chunk; }
    storageUploads++;
    response.end(JSON.stringify({ Key: receipt.storage_path })); return;
  }
  unexpectedRequests.push({ method: request.method, path: url.pathname });
  response.writeHead(404); response.end(JSON.stringify({ error: 'Unknown local fixture endpoint', path: url.pathname }));
});

const respond = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const adminPage = url => {
  const query = new URL(url).searchParams;
  queries.push(Object.fromEntries(query));
  const pageSize = Number(query.get('pageSize') || 25);
  const paginate = (rows, key) => {
    const page = Number(query.get(`${key}Page`) || 1);
    const size = key === 'statement' ? Math.min(pageSize, 5) : pageSize;
    return { rows: rows.slice((page - 1) * size, page * size), metadata: { page, pageSize: size, total: rows.length, hasNext: page * size < rows.length } };
  };
  const orderStatus = query.get('orderStatus') || 'all';
  const orderSearch = query.get('orderSearch') || '';
  const statementStatus = query.get('statementStatus') || 'all';
  const transactionStatus = query.get('transactionStatus') || 'unclaimed';
  const transactionSearch = query.get('transactionSearch') || '';
  const orders = paginate(adminSummary.orders.filter(row => (orderStatus === 'all' || row.status === orderStatus || row.reconciliation_status === orderStatus)
    && `${row.id} ${row.user_id} ${row.transaction_reference}`.includes(orderSearch)), 'order');
  const statements = paginate(adminSummary.statements.filter(row => statementStatus === 'all' || row.status === statementStatus), 'statement');
  const transactions = paginate(adminSummary.transactions.filter(row => (transactionStatus === 'all' || (transactionStatus === 'reversal' ? row.status === 'reversal' : row.status === 'success'))
    && row.transaction_reference.includes(transactionSearch) && (!query.get('transactionAccountId') || row.account_id === query.get('transactionAccountId'))), 'transaction');
  const audit = paginate(adminSummary.audit, 'audit');
  return { ...adminSummary, orders: orders.rows, statements: statements.rows, transactions: transactions.rows, audit: audit.rows,
    pagination: { orders: orders.metadata, statements: statements.metadata, transactions: transactions.metadata, audit: audit.metadata } };
};
const screenshot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name, artifactDir)), fullPage: false, animations: 'disabled', caret: 'initial' });
const checkWidth = async (page, label) => {
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, body: document.body.scrollWidth,
    main: [...document.querySelectorAll('main')].map(el => ({ width: el.clientWidth, scroll: el.scrollWidth })) }));
  assert(dimensions.body <= dimensions.viewport + 1, `${label}: document overflow ${JSON.stringify(dimensions)}`);
  for (const main of dimensions.main) assert(main.scroll <= main.width + 1, `${label}: main overflow ${JSON.stringify(dimensions)}`);
};
try {
  await new Promise((resolve, reject) => { stub.once('error', reject); stub.listen(55441, '127.0.0.1', resolve); });
  nextProcess = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '55442', '-H', 'localhost'], {
    cwd: new URL('../', import.meta.url), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabaseOrigin, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt, SUPABASE_SERVICE_ROLE_KEY: jwt,
      GEMINI_API_KEY: 'local-ui-never-called', PAYMENT_GEMINI_API_KEY: 'local-ui-never-called', PAYMENT_GEMINI_BILLING_ENABLED: 'false',
      NEXT_DIST_DIR: '.artifacts/admin-ui-next', NEXT_TELEMETRY_DISABLED: '1' },
  });
  nextProcess.stdout.on('data', chunk => { nextOutput += chunk.toString(); });
  nextProcess.stderr.on('data', chunk => { nextOutput += chunk.toString(); });
  const deadline = Date.now() + 120000;
  while (true) {
    if (nextProcess.exitCode !== null) throw new Error(`Next exited: ${nextOutput}`);
    try { const ready = await fetch(`${origin}/favicon.ico`); if (ready.status < 500) break; } catch { /* startup */ }
    if (Date.now() > deadline) throw new Error(`Next startup timed out: ${nextOutput}`);
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ channel: process.env.PAYMENT_UI_BROWSER_CHANNEL || 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: 'ar-SD' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (![origin, supabaseOrigin].includes(url.origin)) {
      unexpectedRequests.push({ method: route.request().method(), url: url.href });
      return route.abort('blockedbyclient');
    }
    // Registered payment/usage mocks take precedence. Only account/auth endpoints
    // may reach the local Next server; an accidental AI call fails closed here.
    if (url.origin === origin && url.pathname.startsWith('/api/') && !['/api/profile', '/api/auth/login'].includes(url.pathname)) {
      unexpectedRequests.push({ method: route.request().method(), url: url.href });
      return respond(route, { error: 'Unmocked application API request' }, 501);
    }
    return route.continue();
  });
  await context.addCookies([{ name: 'sb-127-auth-token', value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`, url: origin }]);
  await context.route('**/api/payments', async route => {
    if (route.request().method() === 'GET') return respond(route, billing);
    const body = route.request().postDataJSON(); recorded.push(body);
    if (body.action === 'create_order') { billing = { ...billing, orders: [order] }; return respond(route, { order }); }
    if (body.action === 'start_receipt') return respond(route, { bucket: 'payment-receipts', path: receipt.storage_path, token: 'local-upload-ticket', receiptId: ids.receipt });
    if (body.action === 'process_receipt') {
      const accepted = { ...order, status: 'accepted', accepted_at: now, transaction_reference: '000001', amount_minor: 100000, paid_at: now };
      billing = { ...billing, orders: [accepted], receipts: [{ ...receipt, status: 'accepted', reasons: [] }], subscription: { tier: 'premium', expires_at: future, provisional: true, grants: [] } };
      return respond(route, { order: accepted });
    }
    return respond(route, { error: `Unmocked payment action ${body.action}` }, 400);
  });
  await context.route('**/api/usage', route => respond(route, { usage: ['chat', 'quiz', 'guide'].map(feature => ({ feature, used: 0, dailyLimit: 10, remaining: 10 })) }));
  await context.route('**/api/admin/session', route => respond(route, { role: adminRole }));
  await context.route(/\/api\/admin\/payments(?:\?.*)?$/, async route => {
    if (adminForbidden) return respond(route, { error: 'forbidden', message: forbiddenMessage }, 403);
    if (route.request().method() === 'GET') return respond(route, adminPage(route.request().url()));
    const body = route.request().postDataJSON(); recorded.push(body);
    if (body.action === 'review') {
      adminSummary = { ...adminSummary, orders: adminSummary.orders.map(row => row.id === body.orderId ? { ...row, status: body.decision === 'accept' ? 'accepted' : 'rejected' } : row) };
      return respond(route, { order: adminSummary.orders.find(row => row.id === body.orderId) });
    }
    if (body.action === 'confirm_statement') {
      adminSummary = { ...adminSummary, statements: adminSummary.statements.map(row => row.id === body.statementId ? { ...row, rows: body.rows, status: 'confirmed', complete: body.complete } : row) };
      return respond(route, { statement: adminSummary.statements[0] });
    }
    return respond(route, { error: `Unmocked admin action ${body.action}` }, 400);
  });
  page = await context.newPage();
  page.on('requestfailed', request => navigationEvents.push({ kind: 'failed', url: request.url(), error: request.failure()?.errorText }));
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/profile') browserProfileReads++;
    if (/\/(?:dashboard|onboarding|auth\/login)(?:\?|$)/.test(request.url())) navigationEvents.push({ kind: 'request', url: request.url(), method: request.method() });
  });
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigationEvents.push({ kind: 'navigation', url: frame.url() }); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const value = message.text();
    // This origin deliberately differs from the production-only report-only CSP.
    if (adminForbidden && /Failed to load resource.*403/.test(value)) expectedForbiddenReports.push(value);
    else if (expectedLoginFailure && /Failed to load resource.*ERR_FAILED/.test(value)) expectedTransportReports.push(value);
    else if (/Content Security Policy|report-only|violates.*directive/i.test(value)) notices.push(value);
    else errors.push(value);
  });
  await page.goto(`${origin}/billing`);
  console.log('Checking student billing and synthetic receipt upload.');
  await expect(page.getByRole('heading', { name: 'الاشتراك والمدفوعات', exact: true })).toBeVisible({ timeout: 60000 });
  await page.waitForLoadState('networkidle');
  assert.equal(browserProfileReads, 0, 'student profile is included in the server render, with no hydration API waterfall');
  await expect(page.getByRole('button', { name: 'بدء الاشتراك', exact: true })).toBeEnabled();
  await checkWidth(page, 'billing desktop');
  await screenshot(page, 'billing-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  await checkWidth(page, 'billing mobile');
  await screenshot(page, 'billing-mobile.png');
  await page.getByRole('button', { name: 'بدء الاشتراك', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'حوّل المبلغ وارفع الإيصال' })).toBeVisible();
  await expect(page.getByText('يمكنك رفع إيصال تحويل أُجري خلال آخر 72 ساعة (3 أيام)، حتى لو كان التحويل قبل إنشاء هذا الطلب. ارفع الإيصال قبل انتهاء مهلة الطلب.', { exact: true })).toBeVisible();
  const uploadButton = page.getByRole('button', { name: 'رفع الإيصال وتفعيل الاشتراك', exact: true });
  await expect(uploadButton).toBeDisabled();
  await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-receipt.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMZkAAAAASUVORK5CYII=', 'base64') });
  await expect(uploadButton).toBeDisabled();
  await page.getByRole('checkbox').check();
  await uploadButton.click();
  await expect(page.getByText('اشتراكك المميز مفعّل', { exact: true })).toBeVisible({ timeout: 15000 });
  assert.equal(storageUploads, 1, 'one evidence upload');
  assert.equal(recorded.filter(item => item.action === 'process_receipt').length, 1);
  // Match the student DTO: own extracted fields only, without bank-statement anchors.
  billing = { ...billing, orders: [{ ...order, status: 'needs_review', paid_at: delayedReceiptFields.paid_at, flags: ['reference_chronology_conflict'] }],
    receipts: [{ ...receipt, fields: delayedReceiptFields, reasons: ['reference_chronology_conflict'] }],
    subscription: { tier: 'free', expires_at: null, provisional: false, grants: [] } };
  await page.reload();
  const studentHistory = page.getByRole('region', { name: 'سجل المدفوعات', exact: true });
  await expect(studentHistory.getByText('ملاحظات المراجعة', { exact: true })).toBeVisible();
  await expect(studentHistory.getByText('وقت التحويل لا يتوافق مع ترتيب رقم العملية في سجلات البنك.', { exact: true })).toBeVisible();
  await expect(studentHistory.getByText('وقت التحويل', { exact: true })).toBeVisible();
  await expect(studentHistory.getByText('رفع الإيصال', { exact: true })).toBeVisible();
  await expect(studentHistory.getByText(delayedReceiptFields.transaction_reference, { exact: true })).toBeVisible();
  const displayDate = value => new Intl.DateTimeFormat('ar-SD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Khartoum' }).format(new Date(value));
  await expect(studentHistory.locator('dd').filter({ hasText: displayDate(delayedReceiptFields.paid_at) })).toBeVisible();
  await expect(studentHistory.locator('dd').filter({ hasText: displayDate(receipt.created_at) })).toBeVisible();
  await expect(studentHistory).not.toContainText('reference_chronology_conflict');
  await expect(studentHistory).not.toContainText(chronology.lower.reference);
  await expect(studentHistory).not.toContainText(chronology.higher.reference);
  await checkWidth(page, 'student chronology review mobile');
  await studentHistory.scrollIntoViewIfNeeded();
  await screenshot(page, 'billing-chronology-mobile.png');
  billing = { ...billing, plan: { ...plan, enabled: false }, accounts: [], orders: [], receipts: [], subscription: { tier: 'free', expires_at: null, provisional: false, grants: [] } };
  await page.reload();
  await expect(page.getByText('الاشتراكات المدفوعة غير متاحة حالياً.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'بدء الاشتراك', exact: true })).toHaveCount(0);

  console.log('Checking server profile bootstrap, outage recovery, and onboarding.');
  profileAvailable = false;
  await page.goto(`${origin}/dashboard`);
  await expect(page.getByRole('alert').filter({ hasText: 'تعذّر تحميل حسابك.' })).toBeVisible({ timeout: 60000 });
  await expect(page.locator('main')).toHaveCount(0);
  assert.equal(browserProfileReads, 0, 'an unavailable SSR profile waits for an explicit retry');
  profileAvailable = true;
  await page.getByRole('button', { name: 'إعادة المحاولة', exact: true }).click();
  await expect(page.locator('main h1')).toBeVisible();
  assert.equal(browserProfileReads, 1, 'profile retry makes exactly one browser read');
  selectedSubjects = [];
  await page.goto(`${origin}/dashboard`);
  await expect(page).toHaveURL(`${origin}/onboarding`, { timeout: 60000 });
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#study-content')).toHaveCount(0);
  selectedSubjects = ['math'];

  await page.setViewportSize({ width: 1280, height: 1000 });
  const studentProfileReads = profileReads;
  adminRole = 'owner';
  console.log('Checking server-rendered admin pages and mobile navigation.');
  await page.goto(`${origin}/admin/payments`);
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true }).first()).toBeVisible({ timeout: 60000 });
  assert.equal(profileReads, studentProfileReads, 'admin shell never requests a student profile');
  await expect(page.getByText('مساحة الإدارة', { exact: true })).toBeVisible();
  await expect(page.locator('a[href="/chat"],a[href="/quiz"],a[href="/guides"],a[href="/exams"],a[href="/progress"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'معاينة الطالب', exact: true })).toHaveAttribute('href', '/dashboard?preview=student');
  const adminSections = page.getByRole('navigation', { name: 'أقسام الإدارة', exact: true });
  await adminSections.getByRole('link', { name: 'الخطط والأسعار', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/plans$/);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await expect(adminSections.getByRole('link', { name: 'الخطط والأسعار', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/plans$/);
  // The heading arrives in SSR HTML; exercise a client action before browser
  // history so the test does not race the App Router's hydration listeners.
  await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/admin/payments?') && response.url().includes('view=plans')),
    page.getByRole('button', { name: 'تحديث البيانات', exact: true }).click(),
  ]);
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/admin/payments' && (!url.searchParams.has('section') || url.searchParams.get('section') === 'orders'));
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true }).first()).toBeVisible();
  await page.goto(`${origin}/admin/plans`);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await checkWidth(page, 'admin settings desktop');
  await screenshot(page, 'admin-settings-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  const menuButton = page.getByRole('button', { name: 'قائمة الإدارة', exact: true });
  await expect(menuButton).toBeVisible();
  await expect(page.locator('aside#admin-navigation')).toHaveCount(0);
  await menuButton.click();
  const mobileMenu = page.getByRole('dialog', { name: 'قائمة الإدارة', exact: true });
  const closeMenu = mobileMenu.getByRole('button', { name: 'إغلاق قائمة الإدارة', exact: true });
  await expect(closeMenu).toBeFocused();
  assert(await mobileMenu.evaluate(element => element.matches(':modal')), 'native modal makes the background inert');
  await mobileMenu.getByRole('link').last().focus();
  await page.keyboard.press('Tab');
  await expect(closeMenu).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(mobileMenu.getByRole('link').last()).toBeFocused();
  await page.getByRole('link', { name: 'معاينة الطالب', exact: true, includeHidden: true }).focus();
  assert(await mobileMenu.evaluate(element => element.contains(document.activeElement)), 'background links cannot steal modal focus');
  await screenshot(page, 'admin-menu-mobile.png');
  await page.keyboard.press('Escape');
  await expect(mobileMenu).toHaveCount(0);
  await expect(menuButton).toBeFocused();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await menuButton.press('Enter');
  await closeMenu.press('Enter');
  await expect(menuButton).toBeFocused();
  await menuButton.click();
  await mobileMenu.getByRole('link', { name: 'الحسابات البنكية', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/banks$/);
  await expect(mobileMenu).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'الحسابات المستلمة', exact: true })).toBeVisible();
  await menuButton.click();
  await page.mouse.click(5, 450);
  await expect(mobileMenu).toHaveCount(0);
  await expect(menuButton).toBeFocused();
  await checkWidth(page, 'admin settings mobile');
  await screenshot(page, 'admin-settings-mobile.png');
  await menuButton.click();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect(mobileMenu).toHaveCount(0);
  await expect(adminSections).toBeVisible();
  assert.equal(await page.evaluate(() => document.body.style.overflow), '', 'resizing restores page scroll');
  await adminSections.getByRole('link', { name: 'طلبات الدفع', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByText('26–26 من 26 · صفحة 2', { exact: true })).toBeVisible();
  await expect(page.getByText(fixtureId(25), { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'التالي', exact: true })).toBeDisabled();
  await page.getByLabel('تصفية حالة الدفع', { exact: true }).selectOption('needs_review');
  await expect(page.getByText('1–2 من 2 · صفحة 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'السابق', exact: true })).toBeDisabled();
  await page.getByLabel('البحث برقم الطلب أو المستخدم أو العملية', { exact: true }).fill(fixtureId(25));
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  await expect(page.getByText('1–1 من 1 · صفحة 1', { exact: true })).toBeVisible();
  await expect(page.getByText(fixtureId(25), { exact: true })).toBeVisible();
  await expect(page.getByText(order.id, { exact: true })).toHaveCount(0);
  await page.getByLabel('البحث برقم الطلب أو المستخدم أو العملية', { exact: true }).fill(order.id);
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  await expect(page.getByText(order.id, { exact: true })).toBeVisible();
  const timeline = page.locator('section').filter({ has: page.getByRole('heading', { name: 'مقارنة رقم العملية بوقت التحويل', exact: true }) }).last();
  await expect(timeline).toBeVisible();
  await expect(timeline.getByText('وقت التحويل لا يتوافق مع ترتيب رقم العملية في سجلات البنك.', { exact: true })).toBeVisible();
  await expect(timeline.getByText('أقرب رقم أصغر', { exact: true })).toBeVisible();
  await expect(timeline.getByText('أقرب رقم أكبر', { exact: true })).toBeVisible();
  await expect(timeline.getByText(chronology.lower.reference, { exact: true })).toBeVisible();
  await expect(timeline.getByText(chronology.higher.reference, { exact: true })).toBeVisible();
  await expect(timeline).toContainText('تُقبل التحويلات خلال 72 ساعة قبل الرفع.');
  await expect(page.locator('main')).not.toContainText('reference_chronology_conflict');
  await timeline.scrollIntoViewIfNeeded();
  await screenshot(page, 'admin-chronology-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  await checkWidth(page, 'admin chronology review mobile');
  const clippedTimelineFields = await timeline.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll('dd,bdi,dd span')].flatMap(field => [...field.getClientRects()]
      .filter(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
      .map(rect => ({ text: field.textContent, left: rect.left, right: rect.right, containerLeft: bounds.left, containerRight: bounds.right })));
  });
  assert.deepEqual(clippedTimelineFields, [], 'long reference anchors and their dates stay inside the mobile timeline card');
  await timeline.scrollIntoViewIfNeeded();
  await screenshot(page, 'admin-chronology-mobile.png');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.getByRole('button', { name: 'قبول الإيصال وتفعيل الاشتراك', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'تأكيد القرار', exact: true })).toBeDisabled();
  await dialog.getByLabel('سبب القرار', { exact: false }).fill('راجعت الإيصال التجريبي والتحويل الصحيح');
  await dialog.getByRole('button', { name: 'تأكيد القرار', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  assert.equal(recorded.filter(item => item.action === 'review').length, 1);
  assert.equal(recorded.find(item => item.action === 'review').fields.amount_minor, 100000);
  await adminSections.getByRole('link', { name: 'سجل المدفوعات', exact: true }).click();
  await page.getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByText('fixture_audit_26', { exact: true })).toBeVisible();
  await expect(page.getByText('26–26 من 26 · صفحة 2', { exact: true })).toBeVisible();
  await adminSections.getByRole('link', { name: 'الكشوف والمطابقة', exact: true }).click();
  await page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(0).getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(0)).toContainText('6–10 من 26 · صفحة 2');
  await page.getByLabel('حالة الكشف', { exact: true }).selectOption('preview');
  await expect(page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(0)).toContainText('1–1 من 1 · صفحة 1');
  await page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(1).getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByText('BANK-26', { exact: true })).toBeVisible();
  await page.getByLabel('تصفية الحركات البنكية', { exact: true }).selectOption('reversal');
  await expect(page.getByText('BANK-27', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(1)).toContainText('1–1 من 1 · صفحة 1');
  await page.getByLabel('تصفية الحركات البنكية', { exact: true }).selectOption('all');
  await page.getByLabel('البحث برقم العملية في جميع الحركات', { exact: true }).fill('BANK-26');
  await page.locator('section').filter({ has: page.getByRole('heading', { name: 'الحركات البنكية المعتمدة', exact: true }) }).getByRole('button', { name: 'بحث', exact: true }).click();
  await expect(page.getByText('BANK-26', { exact: true })).toBeVisible();
  await expect(page.getByText('BANK-27', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'مراجعة وتصحيح الصفوف', exact: true }).click();
  const confirmButton = page.getByRole('button', { name: 'اعتماد الكشف وتشغيل المطابقة', exact: true });
  await page.getByRole('checkbox', { name: 'راجعت الحساب والتغطية والصفوف والإجمالي مقابل كشف البنك الأصلي.' }).check();
  await expect(confirmButton).toBeDisabled();
  assert.equal(recorded.filter(item => item.action === 'confirm_statement').length, 0, 'unknown row cannot be submitted');
  await page.getByLabel('نوع حركة الصف 1', { exact: true }).selectOption('success');
  await expect(confirmButton).toBeDisabled();
  await page.getByRole('checkbox', { name: 'راجعت الحساب والتغطية والصفوف والإجمالي مقابل كشف البنك الأصلي.' }).check();
  await expect(confirmButton).toBeEnabled();
  await checkWidth(page, 'admin statement desktop');
  await page.getByRole('heading', { name: 'مراجعة كشف الحساب قبل اعتماده', exact: true }).scrollIntoViewIfNeeded();
  await screenshot(page, 'admin-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  await checkWidth(page, 'admin statement mobile');
  await page.getByRole('heading', { name: 'مراجعة كشف الحساب قبل اعتماده', exact: true }).scrollIntoViewIfNeeded();
  await screenshot(page, 'admin-mobile.png');
  await confirmButton.click();
  await expect(page.getByRole('heading', { name: 'مراجعة كشف الحساب قبل اعتماده' })).toHaveCount(0);
  assert.equal(recorded.filter(item => item.action === 'confirm_statement').length, 1);
  // The standalone admin area does not depend on a student profile at all.
  selectedSubjects = [];
  profileAvailable = false;
  const beforeFreshAdmin = profileReads;
  await page.goto(`${origin}/admin/payments`);
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true }).first()).toBeVisible({ timeout: 60000 });
  await expect(page).toHaveURL(`${origin}/admin/payments`);
  assert.equal(profileReads, beforeFreshAdmin, 'fresh administrator needs no student profile or subject selection');
  await expect(page.locator('a[href="/chat"],a[href="/quiz"],a[href="/guides"],a[href="/exams"],a[href="/progress"]')).toHaveCount(0);
  await screenshot(page, 'admin-without-student-onboarding.png');
  await page.setViewportSize({ width: 1280, height: 1000 });
  profileAvailable = true;
  await page.goto(`${origin}/dashboard`);
  await expect(page).toHaveURL(`${origin}/admin`, { timeout: 60000 });
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'معاينة الطالب', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/dashboard?preview=student`, { timeout: 60000 });
  await expect(page.locator('main h1')).toBeVisible();
  await screenshot(page, 'fresh-admin-student-preview.png');
  await page.waitForLoadState('networkidle');
  await page.getByRole('navigation', { name: 'أدوات المذاكرة', exact: true }).getByRole('link', { name: 'اسأل دفعة', exact: true }).click();
  // The first visit compiles the chat bundle on this isolated dev server.
  await expect(page).toHaveURL(`${origin}/chat`, { timeout: 60000 });
  await expect(page.getByRole('link', { name: 'معاينة الطالب · العودة للإدارة', exact: true })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(`${origin}/chat`);
  await expect(page.getByRole('link', { name: 'معاينة الطالب · العودة للإدارة', exact: true })).toBeVisible();
  // A direct navigation remounts the provider just like a deployment-triggered
  // full navigation, without carrying the original preview query parameter.
  await page.goto(`${origin}/dashboard`);
  await expect(page.getByRole('link', { name: 'معاينة الطالب · العودة للإدارة', exact: true })).toBeVisible();
  const freshTab = await context.newPage();
  await freshTab.goto(`${origin}/dashboard`);
  await expect(freshTab).toHaveURL(`${origin}/admin`, { timeout: 60000 });
  await freshTab.close();
  assert.equal(browserProfileReads, 1, 'preview entry and navigation reuse the server-provided identity');
  await page.getByRole('link', { name: 'معاينة الطالب · العودة للإدارة', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/admin`, { timeout: 60000 });
  await page.goto(`${origin}/dashboard`);
  await expect(page).toHaveURL(`${origin}/admin`, { timeout: 60000 });
  adminRole = 'payments';
  await page.goto(`${origin}/admin/audit`);
  await expect(page.getByRole('alert').filter({ hasText: 'هذا القسم غير متاح لدورك الحالي.' })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('link', { name: 'سجل الإدارة', exact: true })).toHaveCount(0);
  await screenshot(page, 'admin-restricted-role.png');
  adminRole = null;
  selectedSubjects = ['math'];
  await page.goto(`${origin}/admin/plans`);
  await expect(page).toHaveURL(`${origin}/dashboard`, { timeout: 60000 });
  await expect(page.getByRole('button', { name: 'حفظ الخطة', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('السعر بالجنيه السوداني', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toHaveCount(0);
  await screenshot(page, 'admin-forbidden.png');
  adminRole = 'owner';
  await page.goto(`${origin}/admin/plans`);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await page.evaluate(userId => sessionStorage.setItem(`dof3a:student-preview:${userId}`, '1'), ids.user);
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/auth/login' && url.searchParams.get('next') === '/admin', { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'حلو إنك رجعت!', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toHaveCount(0);
  assert.deepEqual(logoutScopes, ['local'], 'admin signs out only the current session');
  assert.equal(await page.evaluate(userId => sessionStorage.getItem(`dof3a:student-preview:${userId}`), ids.user), null, 'successful admin logout clears a leftover preview preference');
  await screenshot(page, 'admin-signed-out.png');

  let loginAttempts = 0;
  await context.route('**/api/auth/login', route => {
    loginAttempts++;
    if (loginAttempts === 1) {
      expectedLoginFailure = true;
      return route.abort('failed');
    }
    return route.continue();
  });
  adminRole = null;
  selectedSubjects = ['math'];
  await page.getByLabel('البريد الإلكتروني', { exact: true }).fill(user.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill('synthetic-local-password');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'تعذر الاتصال.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'دخول', exact: true })).toBeEnabled();
  expectedLoginFailure = false;
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/dashboard`, { timeout: 60000 });
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'أقسام الإدارة', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'معاينة الطالب · العودة للإدارة', exact: true })).toHaveCount(0);
  assert.equal(loginAttempts, 2, 'network failure resets the form and retry succeeds');
  assert.equal(browserProfileReads, 1, 'a new login still renders profile without a browser fetch');
  assert.deepEqual(errors, [], `Application/browser console errors: ${errors.join('\n')}`);
  assert.deepEqual(unexpectedRequests, [], 'no unexpected database or external requests');
  assert(serverReads.some(read => read.table === 'payment_orders'), 'admin SSR data was served by the synthetic database');
  assert(queries.some(query => query.orderPage === '2'), 'order pagination issues a server query');
  assert(queries.some(query => query.statementPage === '2'), 'statement pagination issues a server query');
  assert(queries.some(query => query.transactionPage === '2'), 'transaction pagination issues a server query');
  assert(queries.some(query => query.auditPage === '2'), 'audit pagination issues a server query');
  await writeFile(new URL('report.json', artifactDir), JSON.stringify({ passed: true, recordedActions: recorded.map(item => item.action), adminQueries: queries, serverReads, storageUploads, errors, unexpectedRequests, navigationEvents, logoutScopes, expectedLocalCspReports: notices.length, expectedForbiddenReports: expectedForbiddenReports.length, browserProfileReads, expectedTransportReports,
    checks: ['student-profile-SSR-no-browser-waterfall', 'profile-outage-hides-content', 'profile-outage-retry-recovers', 'student-onboarding-redirect', 'admin-preview-persists-across-links', 'admin-without-preview-redirect', 'login-network-failure-recovers', 'logout-relogin-clears-admin-state', 'mobile-long-reference-and-date-containment', 'delayed-receipt-72-hour-guidance', 'student-chronology-human-arabic-reason', 'student-own-transfer-and-upload-dates', 'student-history-no-bank-anchor-details', 'admin-chronology-human-arabic-reason', 'admin-exact-nearest-reference-strings', 'admin-chronology-upload-window-guidance', 'chronology-review-responsive-320-1280', 'billing-enabled', 'billing-disabled', 'receipt-consent-required', 'receipt-upload-and-activation', 'admin-reason-required', 'admin-reviewed-fields', 'orders-server-pagination-search-filter', 'statement-server-pagination-filter', 'transactions-server-pagination-search-filter', 'audit-server-pagination', 'unknown-statement-blocked', 'row-edit-resets-confirmation', 'statement-confirmation', 'responsive-320-1280', 'standalone-admin-without-student-navigation', 'admin-plans-deep-link-reload-and-back', 'admin-banks-navigation', 'mobile-menu-initial-focus', 'mobile-menu-tab-and-shift-tab-wrap', 'mobile-menu-background-inert', 'mobile-menu-escape-focus-restoration', 'mobile-menu-close-button', 'mobile-menu-backdrop-close', 'mobile-menu-navigation-closes', 'mobile-menu-resize-cleans-up', 'fresh-admin-access-without-student-profile', 'admin-student-preview-without-onboarding', 'restricted-role-hides-owner-links', 'nonadmin-server-redirect-hides-settings', 'admin-local-logout-returns-shared-login', 'admin-server-render-uses-local-fixtures', 'no-external-or-unmocked-service-calls'] }, null, 2));
  console.log('Payment UI smoke passed: 49 checkout/admin/navigation/keyboard/chronology/bootstrap checks with synthetic SSR and browser data; no unexpected console errors or external requests.');
} catch (error) {
  await writeFile(new URL('report.json', artifactDir), JSON.stringify({ passed: false, error: error.message, currentUrl: page?.url(), profileReads, errors, unexpectedRequests, serverReads, navigationEvents, logoutScopes }, null, 2));
  if (page && !page.isClosed()) {
    await screenshot(page, 'failure.png');
    await writeFile(new URL('failure.html', artifactDir), await page.content());
  }
  throw error;
} finally {
  await writeFile(new URL('next.log', artifactDir), nextOutput);
  await browser?.close();
  if (nextProcess && nextProcess.exitCode === null) {
    // Only this spawned local test server process tree is terminated.
    if (process.platform === 'win32') await new Promise(resolve => { const stop = spawn('taskkill', ['/PID', String(nextProcess.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); stop.on('exit', resolve); });
    else nextProcess.kill('SIGTERM');
  }
  await new Promise(resolve => stub.close(resolve));
}
