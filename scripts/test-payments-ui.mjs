/** Real local UI with synthetic auth/storage/payment data only.
 * Requires installed Chrome and @playwright/test. Do not run beside `next build`:
 * both use the repository's .next directory. Screenshots/logs stay in .artifacts.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const origin = 'http://127.0.0.1:55442';
const supabaseOrigin = 'http://127.0.0.1:55441';
const artifactDir = new URL('../.artifacts/payments-ui/', import.meta.url);
await mkdir(artifactDir, { recursive: true });
const ids = { user: '10000000-0000-4000-8000-000000000001', account: '10000000-0000-4000-8000-000000000002',
  order: '10000000-0000-4000-8000-000000000003', receipt: '10000000-0000-4000-8000-000000000004', statement: '10000000-0000-4000-8000-000000000005' };
const now = new Date().toISOString();
const future = new Date(Date.now() + 30 * 86400000).toISOString();
const expiration = Math.floor(Date.now() / 1000) + 86400;
const jwt = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: ids.user, role: 'authenticated', aud: 'authenticated', exp: expiration })).toString('base64url')}.local-synthetic-signature`;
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
let adminSummary = { plan, accounts: [account], orders: adminOrders, receipts: [receipt], statements: adminStatements, transactions: adminTransactions, matches: [], audit: adminAudit, grants: [], metrics: { review: 2, awaiting: 0, flagged: 0, matched: 0 } };
const recorded = [];
const queries = [];
const errors = [];
const notices = [];
let storageUploads = 0;
let selectedSubjects = ['math'];
let profileAvailable = true;
let profileReads = 0;
let adminForbidden = false;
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
  if (url.pathname === '/auth/v1/user') { response.end(JSON.stringify(user)); return; }
  if (url.pathname === '/auth/v1/token') { response.end(JSON.stringify(session)); return; }
  if (url.pathname === '/auth/v1/logout') { logoutScopes.push(url.searchParams.get('scope')); response.end('{}'); return; }
  if (url.pathname === '/rest/v1/profiles') {
    profileReads++;
    if (!profileAvailable) { response.writeHead(404); response.end(JSON.stringify({ message: 'No synthetic student profile exists' })); return; }
    response.end(JSON.stringify({ id: ids.user, full_name: 'طالب تجريبي', academic_path: 'scientific_biology', selected_subjects: selectedSubjects, language_preference: 'ar' })); return;
  }
  if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
    for await (const chunk of request) { void chunk; }
    storageUploads++;
    response.end(JSON.stringify({ Key: receipt.storage_path })); return;
  }
  response.writeHead(404); response.end(JSON.stringify({ error: 'Unknown local fixture endpoint', path: url.pathname }));
});

const respond = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const adminPage = url => {
  const query = new URL(url).searchParams;
  queries.push(Object.fromEntries(query));
  const pageSize = Number(query.get('pageSize') || 25);
  const paginate = (rows, key) => {
    const page = Number(query.get(`${key}Page`) || 1);
    return { rows: rows.slice((page - 1) * pageSize, page * pageSize), metadata: { page, pageSize, total: rows.length, hasNext: page * pageSize < rows.length } };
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
const screenshot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name, artifactDir)), fullPage: false, animations: 'disabled' });
const checkWidth = async (page, label) => {
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, body: document.body.scrollWidth,
    main: [...document.querySelectorAll('main')].map(el => ({ width: el.clientWidth, scroll: el.scrollWidth })) }));
  assert(dimensions.body <= dimensions.viewport + 1, `${label}: document overflow ${JSON.stringify(dimensions)}`);
  for (const main of dimensions.main) assert(main.scroll <= main.width + 1, `${label}: main overflow ${JSON.stringify(dimensions)}`);
};
try {
  await new Promise((resolve, reject) => { stub.once('error', reject); stub.listen(55441, '127.0.0.1', resolve); });
  nextProcess = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '55442', '-H', '127.0.0.1'], {
    cwd: new URL('../', import.meta.url), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabaseOrigin, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt, SUPABASE_SERVICE_ROLE_KEY: jwt,
      GEMINI_API_KEY: 'local-ui-never-called', PAYMENTS_GEMINI_API_KEY: 'local-ui-never-called', NEXT_TELEMETRY_DISABLED: '1' },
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
    if (/\/(?:dashboard|onboarding|auth\/login)(?:\?|$)/.test(request.url())) navigationEvents.push({ kind: 'request', url: request.url(), method: request.method() });
  });
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigationEvents.push({ kind: 'navigation', url: frame.url() }); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const value = message.text();
    // This origin deliberately differs from the production-only report-only CSP.
    if (adminForbidden && /Failed to load resource.*403/.test(value)) expectedForbiddenReports.push(value);
    else if (/Content Security Policy|report-only|violates.*directive/i.test(value)) notices.push(value);
    else errors.push(value);
  });
  await page.goto(`${origin}/billing`);
  await expect(page.getByRole('heading', { name: 'الاشتراك والمدفوعات', exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('button', { name: 'بدء الاشتراك', exact: true })).toBeEnabled();
  await checkWidth(page, 'billing desktop');
  await screenshot(page, 'billing-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  await checkWidth(page, 'billing mobile');
  await screenshot(page, 'billing-mobile.png');
  await page.getByRole('button', { name: 'بدء الاشتراك', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'حوّل المبلغ وارفع الإيصال' })).toBeVisible();
  const uploadButton = page.getByRole('button', { name: 'رفع الإيصال وتفعيل الاشتراك', exact: true });
  await expect(uploadButton).toBeDisabled();
  await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-receipt.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMZkAAAAASUVORK5CYII=', 'base64') });
  await expect(uploadButton).toBeDisabled();
  await page.getByRole('checkbox').check();
  await uploadButton.click();
  await expect(page.getByText('اشتراكك المميز مفعّل', { exact: true })).toBeVisible({ timeout: 15000 });
  assert.equal(storageUploads, 1, 'one evidence upload');
  assert.equal(recorded.filter(item => item.action === 'process_receipt').length, 1);
  billing = { ...billing, plan: { ...plan, enabled: false }, accounts: [], orders: [], receipts: [], subscription: { tier: 'free', expires_at: null, provisional: false, grants: [] } };
  await page.reload();
  await expect(page.getByText('الاشتراكات المدفوعة غير متاحة حالياً.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'بدء الاشتراك', exact: true })).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 1000 });
  const studentProfileReads = profileReads;
  await page.goto(`${origin}/admin/payments`);
  await expect(page.getByRole('heading', { name: 'إدارة المدفوعات', exact: true })).toBeVisible({ timeout: 60000 });
  assert.equal(profileReads, studentProfileReads, 'admin shell never requests a student profile');
  await expect(page.getByText('إدارة دفعة', { exact: true })).toBeVisible();
  await expect(page.locator('a[href="/chat"],a[href="/quiz"],a[href="/guides"],a[href="/exams"],a[href="/progress"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'العودة إلى الموقع', exact: true })).toHaveAttribute('href', '/dashboard');
  const adminSections = page.getByRole('navigation', { name: 'أقسام إدارة المدفوعات', exact: true });
  await adminSections.getByRole('link', { name: 'الخطة والحسابات', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/payments\?section=settings$/);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await expect(adminSections.getByRole('link', { name: 'الخطة والحسابات', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/payments\?section=settings$/);
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/admin/payments' && (!url.searchParams.has('section') || url.searchParams.get('section') === 'orders'));
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true })).toBeVisible();
  await page.goto(`${origin}/admin/payments?section=settings`);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await checkWidth(page, 'admin settings desktop');
  await screenshot(page, 'admin-settings-desktop.png');
  await page.setViewportSize({ width: 320, height: 900 });
  await checkWidth(page, 'admin settings mobile');
  await screenshot(page, 'admin-settings-mobile.png');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await adminSections.getByRole('link', { name: 'طلبات الدفع', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'طلبات الدفع', exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: 'قبول الإيصال وتفعيل الاشتراك', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'تأكيد القرار', exact: true })).toBeDisabled();
  await dialog.getByLabel('سبب القرار', { exact: false }).fill('راجعت الإيصال التجريبي والتحويل الصحيح');
  await dialog.getByRole('button', { name: 'تأكيد القرار', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  assert.equal(recorded.filter(item => item.action === 'review').length, 1);
  assert.equal(recorded.find(item => item.action === 'review').fields.amount_minor, 100000);
  await adminSections.getByRole('link', { name: 'سجل التدقيق', exact: true }).click();
  await page.getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByText('fixture_audit_26', { exact: true })).toBeVisible();
  await expect(page.getByText('26–26 من 26 · صفحة 2', { exact: true })).toBeVisible();
  await adminSections.getByRole('link', { name: 'كشوف الحساب', exact: true }).click();
  await page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(0).getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'صفحات السجلات', exact: true }).nth(0)).toContainText('26–26 من 26 · صفحة 2');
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
  await expect(page.getByRole('heading', { name: 'إدارة المدفوعات', exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page).toHaveURL(`${origin}/admin/payments`);
  assert.equal(profileReads, beforeFreshAdmin, 'fresh administrator needs no student profile or subject selection');
  await expect(page.locator('a[href="/chat"],a[href="/quiz"],a[href="/guides"],a[href="/exams"],a[href="/progress"]')).toHaveCount(0);
  await screenshot(page, 'admin-without-student-onboarding.png');
  profileAvailable = true;
  await page.getByRole('link', { name: 'العودة إلى الموقع', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/onboarding`, { timeout: 60000 });
  await screenshot(page, 'fresh-admin-student-onboarding.png');
  adminForbidden = true;
  const beforeForbiddenAdmin = profileReads;
  await page.goto(`${origin}/admin/payments?section=settings`);
  await expect(page.getByText(forbiddenMessage, { exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('button', { name: 'إعادة المحاولة', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'حفظ الخطة', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('السعر بالجنيه السوداني', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toHaveCount(0);
  assert.equal(profileReads, beforeForbiddenAdmin, 'authorization failure does not enter student onboarding');
  await screenshot(page, 'admin-forbidden.png');
  adminForbidden = false;
  await page.goto(`${origin}/admin/payments?section=settings`);
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/auth/login' && url.searchParams.get('next') === '/admin/payments', { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'خطة دفعة مميز', exact: true })).toHaveCount(0);
  assert.deepEqual(logoutScopes, ['local'], 'admin signs out only the current session');
  await screenshot(page, 'admin-signed-out.png');
  assert.deepEqual(errors, [], `Application/browser console errors: ${errors.join('\n')}`);
  assert(queries.some(query => query.orderPage === '2'), 'order pagination issues a server query');
  assert(queries.some(query => query.statementPage === '2'), 'statement pagination issues a server query');
  assert(queries.some(query => query.transactionPage === '2'), 'transaction pagination issues a server query');
  assert(queries.some(query => query.auditPage === '2'), 'audit pagination issues a server query');
  await writeFile(new URL('report.json', artifactDir), JSON.stringify({ passed: true, recordedActions: recorded.map(item => item.action), adminQueries: queries, storageUploads, errors, navigationEvents, logoutScopes, expectedLocalCspReports: notices.length, expectedForbiddenReports: expectedForbiddenReports.length,
    checks: ['billing-enabled', 'billing-disabled', 'receipt-consent-required', 'receipt-upload-and-activation', 'admin-reason-required', 'admin-reviewed-fields', 'orders-server-pagination-search-filter', 'statement-server-pagination-filter', 'transactions-server-pagination-search-filter', 'audit-server-pagination', 'unknown-statement-blocked', 'row-edit-resets-confirmation', 'statement-confirmation', 'responsive-320-1280', 'standalone-admin-without-student-navigation', 'admin-settings-deep-link-reload-and-back', 'fresh-admin-access-without-student-profile', 'fresh-admin-student-navigation-requires-onboarding', 'forbidden-admin-hides-payment-settings', 'admin-local-logout-returns-shared-login'] }, null, 2));
  console.log('Payment UI smoke passed: checkout, payment admin flows, pagination, standalone shell, settings URL/reload/back, fresh-admin onboarding, forbidden access and local logout; no unexpected console errors.');
} catch (error) {
  await writeFile(new URL('report.json', artifactDir), JSON.stringify({ passed: false, error: error.message, currentUrl: page?.url(), profileReads, errors, navigationEvents, logoutScopes }, null, 2));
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
