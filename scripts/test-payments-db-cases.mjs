import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { Client } from 'pg';

export async function runPaymentDatabaseTests(connectionString) {
  const postgres = new Client({ connectionString });
  const service = new Client({ connectionString });
  const second = new Client({ connectionString });
  const student = new Client({ connectionString });
  await Promise.all([postgres.connect(), service.connect(), second.connect(), student.connect()]);
  await Promise.all([service.query('SET ROLE service_role'), second.query('SET ROLE service_role'), student.query('SET ROLE authenticated')]);
  let assertions = 0;
  const equal = (actual, expected, message) => { assert.deepEqual(actual, expected, message); assertions++; };
  const reject = async (action, expected) => { await assert.rejects(action, expected); assertions++; };
  const rpc = async (name, args, client = service) => (await client.query(`SELECT public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) AS result`, args)).rows[0].result;
  const newUser = async () => { const id = randomUUID(); await postgres.query('INSERT INTO auth.users(id) VALUES($1)', [id]); return id; };
  const hash = value => createHash('sha256').update(value).digest('hex');
  const actor = await newUser();
  await postgres.query('INSERT INTO public.payment_admins(user_id) VALUES($1)', [actor]);
  const user = await newUser();
  const stranger = await newUser();
  const account = (await postgres.query("SELECT * FROM public.payment_bank_accounts WHERE bank='bok'")).rows[0];
  const config = { ...account, account_number: '00123456', enabled: true, auto_accept_enabled: true,
    adapter_config: { validated: true, validationEvidence: 'Synthetic receipt/statement fixture', version: 'bankak-ar-v1', sharedReferenceValidated: true } };
  const plan = { price_minor: 100000, currency: 'SDG', duration_days: 30, limits: { chat: 100, quiz: 20, guide: 20 }, enabled: true };
  const makeOrder = who => rpc('payment_create_order', [who, account.id]);
  const fields = (reference, order, overrides = {}) => ({ transaction_reference: reference, amount_minor: 100000, currency: 'SDG', paid_at: order.created_at,
    destination_account: '٠٠١٢٣٤٥٦', status: 'success', bank: 'bok', ...overrides });
  const prepare = async (who, order) => {
    const id = randomUUID();
    const receipt = await rpc('payment_start_receipt', [who, order.id, id, `${who}/${order.id}/${id}.jpg`]);
    const claim = await rpc('payment_claim_receipt', [who, id]);
    equal(claim.claimed, true, 'new receipt lease acquired');
    return { ...receipt, lease_token: claim.lease_token };
  };
  const finish = (receipt, data, accept = true, client = service, imageHash = hash(receipt.id)) => rpc('payment_finish_receipt',
    [receipt.id, receipt.lease_token, JSON.stringify(data), [], imageHash, accept], client);
  const statement = async (rows, { complete = true, start = new Date(Date.now() - 86400000).toISOString(), end = new Date(Date.now() + 60000).toISOString() } = {}) => {
    const id = randomUUID();
    const s = await rpc('payment_start_statement', [actor, account.id, id, `${actor}/${id}.csv`, hash(id)]);
    const result = await rpc('statement_confirm', [actor, id, JSON.stringify(rows), start, end, complete]);
    return { ...result, original: s };
  };
  try {
    await reject(() => makeOrder(user), /checkout_unavailable/);
    await reject(() => rpc('payment_configure', [stranger, 'plan', plan]), /forbidden/);
    await rpc('payment_configure', [actor, 'plan', plan]);
    await reject(() => rpc('payment_configure', [actor, 'account', { ...config, adapter_config: {} }]), /check constraint/);
    await rpc('payment_configure', [actor, 'account', config]);
    await reject(() => rpc('payment_create_order', [user, account.id], student), /permission denied/);
    await reject(() => student.query('INSERT INTO payment_admins(user_id) VALUES($1)', [stranger]), /permission denied/);
    await reject(() => service.query("UPDATE payment_plans SET price_minor=1"), /permission denied/);
    await reject(() => student.query("INSERT INTO storage.objects(bucket_id,name) VALUES('payment-receipts','forged.jpg')"), /row-level security/);
    await postgres.query("INSERT INTO storage.objects(bucket_id,name) VALUES('payment-statements','private.csv')");
    equal((await student.query('SELECT * FROM storage.objects')).rows.length, 0, 'restrictive guard defeats preexisting broad storage policies');
    const order = await makeOrder(user);
    equal(order.snapshot.price_minor, 100000, 'order snapshots immutable commercial terms');
    await reject(() => rpc('payment_start_receipt', [stranger, order.id, randomUUID(), 'wrong.jpg']), /not_found/);
    await reject(() => rpc('payment_configure', [actor, 'account', { ...config, account_number: '99999999' }]), /account_identity_in_use/);
    const receipt = await prepare(user, order);
    equal((await rpc('payment_claim_receipt', [user, receipt.id])).claimed, false, 'unexpired lease cannot be reclaimed');
    await reject(() => rpc('payment_finish_receipt', [receipt.id, randomUUID(), fields('00001', order), [], hash(receipt.id), true]), /lease_expired/);
    const accepted = await finish(receipt, fields('٠٠٠٠١', order));
    equal(accepted.status, 'accepted');
    equal(accepted.transaction_reference, '00001', 'Arabic digits normalize without removing leading zeros');
    equal((await finish(receipt, fields('different', order))).transaction_reference, '00001', 'repeat completion cannot rewrite reference');
    equal((await postgres.query('SELECT count(*)::int AS n FROM subscription_grants WHERE order_id=$1', [order.id])).rows[0].n, 1);
    await student.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [stranger]);
    equal((await student.query('SELECT * FROM payment_orders')).rows.length, 0, 'owner RLS hides other payments');
    await student.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user]);
    equal((await student.query('SELECT id FROM payment_orders')).rows.length, 1);
    await reject(() => student.query('SELECT lease_token FROM payment_receipts'), /permission denied/);
    await reject(() => postgres.query("UPDATE payment_audit_events SET reason='tampered'"), /immutable_audit/);
    const duplicate = await makeOrder(stranger);
    const duplicateReceipt = await prepare(stranger, duplicate);
    equal((await finish(duplicateReceipt, fields('00001', duplicate))).status, 'needs_review', 'reference reuse does not grant');
    equal((await rpc('payment_review', [actor, duplicate.id, 'approve', 'Reviewed duplicate', null])).status, 'needs_review', 'manual approval cannot override duplicate');
    const hashOrder = await makeOrder(stranger);
    const hashReceipt = await prepare(stranger, hashOrder);
    equal((await finish(hashReceipt, fields('00002', hashOrder), true, service, hash(receipt.id))).status, 'needs_review', 'identical accepted evidence cannot fund another order');

    // Two different users race for the same reference. Unique DB constraint wins.
    const users = await Promise.all([newUser(), newUser()]);
    const orders = await Promise.all(users.map(makeOrder));
    const receipts = await Promise.all(users.map((who, i) => prepare(who, orders[i])));
    const outcomes = await Promise.all(receipts.map((r, i) => finish(r, fields('CONCURRENT', orders[i]), true, i ? second : service)));
    equal(outcomes.filter(o => o.status === 'accepted').length, 1, 'concurrent reference reservation grants once');
    equal(outcomes.filter(o => o.status === 'needs_review').length, 1);

    const hashUsers = await Promise.all([newUser(), newUser()]);
    const hashOrders = await Promise.all(hashUsers.map(makeOrder));
    const hashReceipts = await Promise.all(hashUsers.map((who, i) => prepare(who, hashOrders[i])));
    const hashOutcomes = await Promise.all(hashReceipts.map((r, i) => finish(r, fields(`HASH-RACE-${i}`, hashOrders[i]), true, i ? second : service, hash('shared-image'))));
    equal(hashOutcomes.filter(o => o.status === 'accepted').length, 1, 'concurrent hash reservation grants once');
    equal(hashOutcomes.filter(o => o.status === 'needs_review').length, 1);

    const leaseUser = await newUser();
    const leaseOrder = await makeOrder(leaseUser);
    const staleReceipt = await prepare(leaseUser, leaseOrder);
    await postgres.query("UPDATE payment_receipts SET lease_until=now()-interval '1 second' WHERE id=$1", [staleReceipt.id]);
    const replacementLease = await rpc('payment_claim_receipt', [leaseUser, staleReceipt.id]);
    equal(replacementLease.claimed, true, 'expired lease is recoverable');
    await reject(() => finish(staleReceipt, fields('STALE-LEASE', leaseOrder)), /lease_expired/);
    const invalidReceipt = { ...staleReceipt, lease_token: replacementLease.lease_token };
    equal((await finish(invalidReceipt, fields('INVALID-ACCOUNT', leaseOrder, { destination_account: '9999999' }))).status, 'needs_review');
    equal((await postgres.query('SELECT count(*)::int AS n FROM subscription_grants WHERE order_id=$1', [leaseOrder.id])).rows[0].n, 0, 'account mismatch cannot grant');

    const stackUser = await newUser();
    const stackOrders = await Promise.all([makeOrder(stackUser), makeOrder(stackUser)]);
    const stackReceipts = await Promise.all(stackOrders.map(o => prepare(stackUser, o)));
    await Promise.all(stackReceipts.map((r, i) => finish(r, fields(`STACK-${i}`, stackOrders[i]), true, i ? second : service)));
    const stacked = (await postgres.query('SELECT * FROM subscription_grants WHERE user_id=$1 ORDER BY starts_at', [stackUser])).rows;
    equal(stacked.length, 2);
    equal(stacked[1].starts_at.toISOString(), stacked[0].expires_at.toISOString(), 'same-user concurrent renewals serialize without overlap');

    const renewal = await makeOrder(user);
    const renewalReceipt = await prepare(user, renewal);
    await finish(renewalReceipt, fields('RENEWAL', renewal));
    const grants = (await postgres.query('SELECT * FROM subscription_grants WHERE user_id=$1 ORDER BY accepted_at,id', [user])).rows;
    equal(grants.length, 2);
    equal(grants[1].starts_at.toISOString(), grants[0].expires_at.toISOString(), 'renewal stacks after active grant');
    await rpc('payment_review', [actor, order.id, 'revoke', 'Test revocation', null]);
    const compressed = (await postgres.query('SELECT * FROM subscription_grants WHERE order_id=$1', [renewal.id])).rows[0];
    equal(compressed.starts_at.toISOString(), compressed.accepted_at.toISOString(), 'revocation removes unpaid future time');
    await rpc('payment_review', [actor, order.id, 'restore', 'Test restoration', null]);
    const restored = (await postgres.query('SELECT * FROM subscription_grants WHERE order_id=$1', [renewal.id])).rows[0];
    equal(restored.expires_at.toISOString(), grants[1].expires_at.toISOString(), 'restore does not extend from restore date');

    const retryUser = await newUser();
    const retryOrder = await makeOrder(retryUser);
    const retryReceipt = await prepare(retryUser, retryOrder);
    await rpc('payment_receipt_error', [retryReceipt.id, retryReceipt.lease_token, 'extractor_unavailable']);
    const retryClaim = await rpc('payment_claim_receipt', [retryUser, retryReceipt.id]);
    equal(retryClaim.claimed, true, 'transient extraction error can retry');
    await rpc('payment_receipt_error', [retryReceipt.id, retryClaim.lease_token, 'extractor_unavailable']);
    const lastClaim = await rpc('payment_claim_receipt', [retryUser, retryReceipt.id]);
    await rpc('payment_receipt_error', [retryReceipt.id, lastClaim.lease_token, 'extractor_unavailable']);
    equal((await rpc('payment_claim_receipt', [retryUser, retryReceipt.id])).claimed, false, 'bounded paid extraction attempts');

    const confirmed = await statement([fields('00001', order), fields('RENEWAL', renewal)]);
    equal(confirmed.imported, 2);
    const again = await rpc('statement_confirm', [actor, confirmed.original.id, '[]', confirmed.statement.coverage_start, confirmed.statement.coverage_end, true]);
    equal(again.imported, 0, 'confirmation is idempotent');
    const duplicateStatementId = randomUUID();
    const sameHash = await rpc('payment_start_statement', [actor, account.id, duplicateStatementId, `${actor}/${duplicateStatementId}.csv`, confirmed.original.sha256]);
    equal(sameHash.id, confirmed.original.id);
    const overlapping = await statement([fields('00001', order), fields('RENEWAL', renewal)]);
    equal(overlapping.imported, 0, 'overlapping statements deduplicate stable references');

    // Matching never guesses from equal amounts or dates when the mapping is unverified.
    await rpc('payment_configure', [actor, 'account', { ...config, adapter_config: { ...config.adapter_config, sharedReferenceValidated: false } }]);
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT count(*)::int AS n FROM payment_matches')).rows[0].n, 0);
    await rpc('payment_configure', [actor, 'account', config]);
    const beforeGrantCount = (await postgres.query('SELECT count(*)::int AS n FROM subscription_grants')).rows[0].n;
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [order.id])).rows[0].reconciliation_status, 'matched');
    equal((await postgres.query('SELECT count(*)::int AS n FROM subscription_grants')).rows[0].n, beforeGrantCount, 'matching never creates grants');
    const transaction = (await postgres.query('SELECT * FROM payment_bank_transactions WHERE transaction_reference=$1', ['00001'])).rows[0];
    await reject(() => rpc('payment_match', [actor, renewal.id, transaction.id, 'Try double matching']), /already_matched/);
    await statement([fields('00001', order, { status: 'reversal' })]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [order.id])).rows[0].reconciliation_status, 'flagged');
    equal((await postgres.query('SELECT revoked_at FROM subscription_grants WHERE order_id=$1', [order.id])).rows[0].revoked_at, null, 'reversal does not revoke access');
    await rpc('payment_unmatch', [actor, renewal.id, 'Correct mistaken evidence']);
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [renewal.id])).rows[0].reconciliation_status, 'flagged', 'automatic reconcile respects deliberate unmatch');

    const oldUser = await newUser();
    const oldOrder = await makeOrder(oldUser);
    const oldReceipt = await prepare(oldUser, oldOrder);
    const oldDate = new Date(Date.now() - 4 * 86400000).toISOString();
    await finish(oldReceipt, fields('MISSING', oldOrder, { paid_at: oldDate }), false);
    await rpc('payment_review', [actor, oldOrder.id, 'approve', 'Manually verified old transfer', null]);
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [oldOrder.id])).rows[0].reconciliation_status, 'awaiting_statement', 'no evidence does not flag missing credit');
    const coverage = { start: new Date(Date.now() - 5 * 86400000).toISOString(), end: new Date(Date.now() - 3 * 86400000).toISOString() };
    await statement([], { ...coverage, complete: false });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [oldOrder.id])).rows[0].reconciliation_status, 'awaiting_statement', 'partial coverage stays awaiting');
    await statement([], { ...coverage, complete: true });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [oldOrder.id])).rows[0].reconciliation_status, 'awaiting_statement', 'coverage must include the posting allowance, not just transfer date');
    await statement([], { ...coverage, end: new Date(Date.now() - 86400000).toISOString(), complete: true });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT flags FROM payment_orders WHERE id=$1', [oldOrder.id])).rows[0].flags.includes('missing_bank_credit'), true);

    const outageOrder = await makeOrder(await newUser());
    const outageReceipt = await prepare(outageOrder.user_id, outageOrder);
    await rpc('payment_record_receipt_hash', [outageReceipt.id, outageReceipt.lease_token, hash(outageReceipt.id)]);
    await reject(() => rpc('payment_record_receipt_hash', [outageReceipt.id, outageReceipt.lease_token, hash('changed-evidence')]), /invalid_input/);
    await reject(() => finish(outageReceipt, fields('CHANGED-HASH', outageOrder), true, service, hash('changed-evidence')), /invalid_input/);
    await rpc('payment_receipt_error', [outageReceipt.id, outageReceipt.lease_token, 'extraction_failed']);
    const manuallyAccepted = await rpc('payment_review', [actor, outageOrder.id, 'approve', 'Reviewed the original image after OCR outage', JSON.stringify(fields('OUTAGE', outageOrder))]);
    equal(manuallyAccepted.status, 'accepted', 'manual fallback works when extraction failed after upload');

    const datedOrder = await makeOrder(await newUser());
    const datedReceipt = await prepare(datedOrder.user_id, datedOrder);
    await finish(datedReceipt, fields('OLD_REFERENCE', datedOrder));
    await statement([fields('OLD_REFERENCE', datedOrder, { paid_at: oldDate })], { start: coverage.start, end: new Date(Date.now() + 60000).toISOString() });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT flags FROM payment_orders WHERE id=$1', [datedOrder.id])).rows[0].flags.includes('statement_date_mismatch'), true, 'an old bank reference cannot confirm a fresh claimed transfer');

    // A replacement upload reopens evidence collection, not the original transfer window.
    const replacementUser = await newUser();
    let replacementOrder = await makeOrder(replacementUser);
    const originalReceipt = await prepare(replacementUser, replacementOrder);
    await finish(originalReceipt, fields('ORIGINAL-UNCLEAR', replacementOrder), false);
    replacementOrder = (await postgres.query("UPDATE payment_orders SET created_at=now()-interval '4 days',expires_at=now()-interval '3 days' WHERE id=$1 RETURNING *", [replacementOrder.id])).rows[0];
    const originalExpiry = replacementOrder.expires_at.toISOString();
    const blockedId = randomUUID();
    await reject(() => rpc('payment_start_receipt', [replacementUser, replacementOrder.id, blockedId, `${replacementUser}/${replacementOrder.id}/${blockedId}.jpg`]), /order_expired/);
    const reopened = await rpc('payment_review', [actor, replacementOrder.id, 'request_evidence', 'Please replace the unclear original receipt', null]);
    equal(new Date(reopened.expires_at).toISOString(), originalExpiry, 'replacement request preserves original transaction deadline');
    equal(Date.parse(reopened.replacement_expires_at) > Date.now() + 23 * 3600000, true, 'admin grants a fresh24-hour evidence upload window');
    equal((await rpc('payment_claim_receipt', [replacementUser, originalReceipt.id])).claimed, false, 'superseded receipt cannot restart extraction');
    const clearerReceipt = await prepare(replacementUser, reopened);
    const originalTransfer = new Date(replacementOrder.created_at.getTime() + 3600000).toISOString();
    const replaced = await finish(clearerReceipt, fields('ORIGINAL-PAID', reopened, { paid_at: originalTransfer }));
    equal(replaced.status, 'accepted', 'replacement image proves an eligible original transfer after checkout expired');
    equal(new Date(replaced.paid_at).toISOString(), originalTransfer);
    equal((await postgres.query('SELECT count(*)::int AS n FROM subscription_grants WHERE order_id=$1', [reopened.id])).rows[0].n, 1);

    const lateUser = await newUser();
    const lateOrder = await makeOrder(lateUser);
    await postgres.query("UPDATE payment_orders SET created_at=now()-interval '4 days',expires_at=now()-interval '3 days' WHERE id=$1", [lateOrder.id]);
    const lateReopened = await rpc('payment_review', [actor, lateOrder.id, 'request_evidence', 'A replacement image is required', null]);
    const lateReceipt = await prepare(lateUser, lateReopened);
    const lateResult = await finish(lateReceipt, fields('LATE-NEW-TRANSFER', lateReopened, { paid_at: new Date().toISOString() }));
    equal(lateResult.status, 'needs_review', 'replacement deadline does not admit a new transfer outside checkout window');
    equal(lateResult.flags.includes('outside_order_window'), true);
    await postgres.query("UPDATE payment_orders SET replacement_expires_at=now()-interval '1 second' WHERE id=$1", [lateOrder.id]);
    const expiredReplacementId = randomUUID();
    await reject(() => rpc('payment_start_receipt', [lateUser, lateOrder.id, expiredReplacementId, `${lateUser}/${lateOrder.id}/${expiredReplacementId}.jpg`]), /order_expired/);

    const previewId = randomUUID();
    await rpc('payment_start_statement', [actor, account.id, previewId, `${actor}/${previewId}.csv`, hash(previewId)]);
    await reject(() => rpc('payment_preview_statement', [actor, previewId, '[]', [], hash('other-file')]), /statement_hash_mismatch/);
    const preview = await rpc('payment_preview_statement', [actor, previewId, '[]', ['review_coverage'], hash(previewId)]);
    equal(preview.status, 'preview', 'verified extraction transitions import to preview');
    equal(preview.issues, ['review_coverage']);

    // Genuine outgoing transfers may name another destination, but are not incoming credits.
    const mixedOrder = await makeOrder(await newUser());
    const mixedReceipt = await prepare(mixedOrder.user_id, mixedOrder);
    const mixedDate = new Date(Date.now() - 10 * 86400000).toISOString();
    await finish(mixedReceipt, fields('MIXED-CREDIT', mixedOrder, { paid_at: mixedDate }), false);
    await rpc('payment_review', [actor, mixedOrder.id, 'approve', 'Verified older incoming transfer', null]);
    const mixedRows = [fields('MIXED-CREDIT', mixedOrder, { paid_at: mixedDate }),
      fields('OUTGOING-DEBIT', mixedOrder, { paid_at: mixedDate, status: 'debit', destination_account: '00999999' })];
    const mixedImport = await statement(mixedRows, { start: new Date(Date.parse(mixedDate) - 3600000).toISOString(), end: new Date(Date.parse(mixedDate) + 49 * 3600000).toISOString() });
    equal(mixedImport.statement.complete, true, 'genuine debit does not invalidate complete incoming coverage');
    equal(mixedImport.imported, 1, 'outgoing debit never becomes an incoming bank transaction');
    equal(mixedImport.statement.rows.length, 2, 'original outgoing row remains in reviewed statement evidence');
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status,flags FROM payment_orders WHERE id=$1', [mixedOrder.id])).rows[0], { reconciliation_status: 'matched', flags: [] }, 'mixed statement confirms genuine credit without false missing flag');

    // Consecutive daily imports can jointly cover posting time; an actual gap cannot.
    const dailyOrder = await makeOrder(await newUser());
    const dailyReceipt = await prepare(dailyOrder.user_id, dailyOrder);
    const dailyBase = Date.now() - 20 * 86400000;
    const dailyTime = hours => new Date(dailyBase + hours * 3600000).toISOString();
    await finish(dailyReceipt, fields('DAILY-MISSING', dailyOrder, { paid_at: dailyTime(0) }), false);
    await rpc('payment_review', [actor, dailyOrder.id, 'approve', 'Verified receipt pending full statement coverage', null]);
    await statement([], { start: dailyTime(0), end: dailyTime(24) });
    await statement([], { start: dailyTime(25), end: dailyTime(48) });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT reconciliation_status FROM payment_orders WHERE id=$1', [dailyOrder.id])).rows[0].reconciliation_status, 'awaiting_statement', 'gap between otherwise complete daily statements stays awaiting');
    await statement([], { start: dailyTime(24), end: dailyTime(25) });
    await rpc('payment_reconcile', [actor, account.id]);
    equal((await postgres.query('SELECT flags FROM payment_orders WHERE id=$1', [dailyOrder.id])).rows[0].flags.includes('missing_bank_credit'), true, 'union of adjacent confirmed statements covers the full48-hour allowance');

    const quotaUser = await newUser();
    for (let i = 0; i < 10; i++) await makeOrder(quotaUser);
    await reject(() => makeOrder(quotaUser), /rate_limited/);
    console.log(`${assertions} payment database assertions passed (including concurrent reservation and authorization).`);
  } finally {
    await Promise.all([postgres.end(), service.end(), second.end(), student.end()]);
  }
}
