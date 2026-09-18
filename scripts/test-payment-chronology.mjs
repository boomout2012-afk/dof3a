/** Actual PostgreSQL tests in an isolated local database; no production configuration. */
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const url = new URL(process.env.PAYMENT_TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:55439/postgres');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Use disposable local PostgreSQL');
const admin = new Client({ connectionString: url.href });
await admin.connect();
const database = `chronology_test_${Date.now()}`;
let db, service, other;
let assertions = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); assertions++; };
const hash = value => createHash('sha256').update(value).digest('hex');
const migration = name => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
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
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  `);
  await db.query(await migration('20260917130248_receipt_payments'));
  const actor = randomUUID();
  await db.query('INSERT INTO auth.users VALUES($1);', [actor]);
  await db.query('INSERT INTO payment_admins(user_id) VALUES($1)', [actor]);
  await db.query(`
    CREATE TABLE admin_memberships(user_id uuid PRIMARY KEY,role text);
    CREATE TABLE admin_audit_events(id uuid PRIMARY KEY);
  `);
  await db.query("INSERT INTO admin_memberships VALUES($1,'owner')", [actor]);
  await db.query(await migration('20260918100448_harden_admin_authority'));
  const sql = await migration('20260918103021_enforce_receipt_reference_chronology');
  await db.query(sql);
  await db.query(sql);
  const fieldPrivacySql = await migration('20260918105050_restrict_receipt_chronology_fields');
  await db.query(fieldPrivacySql);
  await db.query(fieldPrivacySql);
  service = new Client({ connectionString: url.href });
  other = new Client({ connectionString: url.href });
  await Promise.all([service.connect(), other.connect()]);
  await Promise.all([service.query('SET ROLE service_role'), other.query('SET ROLE service_role')]);
  const rpc = async (name, args, client = service) => (await client.query(`SELECT public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) AS result`, args)).rows[0].result;
  await rpc('payment_configure', [actor,'plan',{ price_minor:100000,currency:'SDG',duration_days:30,limits:{chat:100,quiz:20,guide:20},enabled:true }]);
  let accountNumber = 123456;
  const makeAccount = async (bank = 'bok') => {
    const id = randomUUID(), destination = String(accountNumber++).padStart(8,'0');
    await db.query(`INSERT INTO payment_bank_accounts(id,bank,display_name,account_number,enabled,auto_accept_enabled,adapter_config)
      VALUES($1,$2,'Synthetic bank account',$4,true,true,$3)`, [id,bank,{
      validated:true,validationEvidence:'Synthetic tests only',sharedReferenceValidated:true,
      version: bank === 'bok' ? 'bankak-ar-v1' : bank === 'ocash' ? 'ocash-en-v1' : 'fawri-ar-v1',
    },destination]);
    return { id, bank, destination };
  };
  const prepare = async account => {
    const user = randomUUID(), id = randomUUID();
    await db.query('INSERT INTO auth.users VALUES($1)', [user]);
    const order = await rpc('payment_create_order', [user,account.id]);
    const receipt = await rpc('payment_start_receipt',[user,order.id,id,`${user}/${order.id}/${id}.jpg`]);
    const claim = await rpc('payment_claim_receipt',[user,id]);
    return { user,order,receipt,claim,account };
  };
  const ref = (n, bank = 'bok') => (BigInt(bank === 'ocash' ? '9007199254740991000' : bank === 'fawri' ? '12345678000' : '10000000000') + BigInt(n)).toString().padStart(bank === 'fawri' ? 12 : 1,'0');
  const ago = hours => new Date(Date.now() - hours*3600000).toISOString();
  const fields = (reference, paidAt, extra = {}) => ({ transaction_reference:reference,amount_minor:100000,currency:'SDG',paid_at:paidAt,destination_account:'00123456',status:'success',...extra });
  const statement = async (account, rows, confirmed = true) => {
    const id = randomUUID();
    await rpc('payment_start_statement',[actor,account.id,id,`${actor}/${id}.csv`,hash(id)]);
    const accountRows = rows.map(row => ({...row,destination_account:account.destination}));
    if (confirmed) await rpc('statement_confirm',[actor,id,JSON.stringify(accountRows),ago(100),new Date(Date.now()+300000).toISOString(),false]);
    else await rpc('payment_preview_statement',[actor,id,JSON.stringify(accountRows),[],hash(id)]);
    return id;
  };
  const finish = (p, data, accept = true, client = service, digest = hash(p.receipt.id)) => rpc('payment_finish_receipt',[
    p.receipt.id,p.claim.lease_token,{...data,destination_account:p.account.destination},[],digest,accept,
  ],client);
  const metadata = async p => (await db.query('SELECT fields,reasons FROM payment_receipts WHERE id=$1',[p.receipt.id])).rows[0];
  const verifyReview = async (p, data, reason) => {
    const result = await finish(p,data);
    check(result.status,'needs_review',reason);
    check(result.flags.includes(reason),true,`flag ${reason}`);
    check((await db.query('SELECT count(*)::int n FROM subscription_grants WHERE order_id=$1',[p.order.id])).rows[0].n,0,'no grant');
    return result;
  };
  const account = await makeAccount();
  const beforeOrder = ago(24);
  await statement(account,[fields(ref(100),ago(48)),fields(ref(300),ago(1))]);
  const good = await prepare(account);
  check((await finish(good,fields(ref(200),beforeOrder))).status,'accepted','late payment predating checkout accepted');
  const goodData = await metadata(good);
  check(goodData.fields.reference_chronology.status,'consistent');
  check(goodData.fields.reference_chronology.lower.reference,ref(100));
  check(goodData.fields.reference_chronology.higher.reference,ref(300));
  check(goodData.fields.reference_chronology.submitted_at,good.receipt.created_at);
  check((await finish(good,fields(ref(201),ago(1)))).transaction_reference,ref(200),'repeat finish cannot overwrite accepted ID');
  const duplicate = await prepare(account);
  await verifyReview(duplicate,fields(ref(200),beforeOrder),'duplicate_transaction');
  const duplicateImage = await prepare(account);
  check((await finish(duplicateImage,fields(ref(201),beforeOrder),true,service,hash(good.receipt.id))).flags.includes('duplicate_receipt'),true);

  const lowerConflict = await prepare(account);
  await verifyReview(lowerConflict,fields(ref(220),ago(60),{reference_chronology:{status:'consistent',reason:null}}),'reference_chronology_conflict');
  check((await metadata(lowerConflict)).fields.reference_chronology.status,'needs_review','submitted metadata overwritten');
  const higherConflict = await prepare(account);
  await verifyReview(higherConflict,fields(ref(221),ago(0.5)),'reference_chronology_conflict');
  const tooOld = await prepare(account);
  await verifyReview(tooOld,fields(ref(222),ago(73)),'transaction_date_outside_window');
  await assert.rejects(rpc('payment_review',[actor,tooOld.order.id,'approve','',null]),/invalid_input/);
  check((await rpc('payment_review',[actor,tooOld.order.id,'approve','Verified older transfer manually',null])).status,'accepted','audited old receipt manual override');
  check((await db.query("SELECT count(*)::int n FROM payment_audit_events WHERE order_id=$1 AND event='approve' AND reason='Verified older transfer manually'",[tooOld.order.id])).rows[0].n,1);

  const noAnchors = await makeAccount();
  const missing = await prepare(noAnchors);
  await verifyReview(missing,fields(ref(400),ago(1)),'reference_chronology_unavailable');
  const previewAccount = await makeAccount();
  await statement(previewAccount,[fields(ref(100),ago(2))],false);
  await verifyReview(await prepare(previewAccount),fields(ref(200),ago(1)),'reference_chronology_unavailable');
  // A manually accepted receipt is still not a trusted bank-statement anchor.
  await rpc('payment_review',[actor,missing.order.id,'approve','Manually reviewed supporting evidence',null]);
  await verifyReview(await prepare(noAnchors),fields(ref(401),ago(0.5)),'reference_chronology_unavailable');
  // Other account's confirmed rows never satisfy the receiving account's check.
  await verifyReview(await prepare(await makeAccount()),fields(ref(200),ago(24)),'reference_chronology_unavailable');
  const unvalidated = await makeAccount();
  await statement(unvalidated,[fields(ref(100),ago(2))]);
  await db.query("UPDATE payment_bank_accounts SET adapter_config=jsonb_set(adapter_config,'{sharedReferenceValidated}','false') WHERE id=$1",[unvalidated.id]);
  await verifyReview(await prepare(unvalidated),fields(ref(200),ago(1)),'reference_chronology_unavailable');
  await verifyReview(await prepare(account),fields('ALPHA100',ago(24)),'reference_chronology_unsupported');
  await verifyReview(await prepare(account),fields('1234567890',ago(24)),'reference_chronology_unsupported');

  const exactAccount = await makeAccount();
  const exactTime = ago(12);
  await statement(exactAccount,[fields(ref(500),exactTime)]);
  const exact = await prepare(exactAccount);
  check((await finish(exact,fields(ref(500),exactTime))).status,'accepted','unclaimed exact statement row is eligible');
  await verifyReview(await prepare(exactAccount),fields(ref(500),ago(13)),'reference_chronology_conflict');
  const amountAccount = await makeAccount();
  await statement(amountAccount,[fields(ref(500),exactTime,{amount_minor:99999})]);
  await verifyReview(await prepare(amountAccount),fields(ref(500),exactTime),'reference_statement_mismatch');
  const ambiguousAccount = await makeAccount();
  await statement(ambiguousAccount,[fields(`0${ref(500)}`,exactTime)]);
  await verifyReview(await prepare(ambiguousAccount),fields(ref(500),exactTime),'reference_chronology_ambiguous');

  const reversedAccount = await makeAccount();
  await statement(reversedAccount,[fields(ref(100),ago(2))]);
  await statement(reversedAccount,[fields(ref(100),ago(2),{status:'reversal'})]);
  await verifyReview(await prepare(reversedAccount),fields(ref(200),ago(1)),'reference_chronology_unavailable');
  await verifyReview(await prepare(reversedAccount),fields(ref(100),ago(2)),'reference_statement_mismatch');
  const flaggedAccount = await makeAccount();
  await statement(flaggedAccount,[fields(ref(100),ago(2))]);
  await statement(flaggedAccount,[fields(ref(100),ago(2),{amount_minor:90000})]);
  await verifyReview(await prepare(flaggedAccount),fields(ref(200),ago(1)),'reference_chronology_unavailable');
  const oldAnchorAccount = await makeAccount();
  await statement(oldAnchorAccount,[fields(ref(100),ago(80))]);
  await verifyReview(await prepare(oldAnchorAccount),fields(ref(200),ago(1)),'reference_chronology_unavailable');
  await statement(oldAnchorAccount,[fields(ref(300),ago(1))]);
  const falseRecentDate = await prepare(oldAnchorAccount);
  await verifyReview(falseRecentDate,fields(ref(100),ago(2)),'reference_chronology_conflict');
  check((await metadata(falseRecentDate)).fields.reference_chronology.equal.reference,ref(100),'old exact identity remains visible to review');

  const matchedAccount = await makeAccount();
  await statement(matchedAccount,[fields(ref(100),ago(2))]);
  const differentReference = await prepare(matchedAccount);
  check((await finish(differentReference,fields(ref(200),ago(1)))).status,'accepted');
  const matchedTransaction = (await db.query('SELECT id FROM payment_bank_transactions WHERE account_id=$1',[matchedAccount.id])).rows[0].id;
  await rpc('payment_match',[actor,differentReference.order.id,matchedTransaction,'Verified alternative receipt reference manually']);
  await verifyReview(await prepare(matchedAccount),fields(ref(100),ago(2)),'duplicate_transaction');
  check((await finish(await prepare(matchedAccount),fields(ref(300),ago(1)))).status,'accepted','already matched lower anchor still establishes chronology');

  const boundaryAccount = await makeAccount();
  const boundary = await prepare(boundaryAccount);
  const boundaryTime = (await db.query("SELECT to_jsonb(created_at-interval '72 hours') AS at FROM payment_receipts WHERE id=$1",[boundary.receipt.id])).rows[0].at;
  await statement(boundaryAccount,[fields(ref(600),boundaryTime)]);
  check((await finish(boundary,fields(ref(600),boundaryTime))).status,'accepted','exact72hour lower boundary inclusive');
  const justOld = await prepare(boundaryAccount);
  const justOldTime = (await db.query("SELECT to_jsonb(created_at-interval '72 hours 1 microsecond') AS at FROM payment_receipts WHERE id=$1",[justOld.receipt.id])).rows[0].at;
  await verifyReview(justOld,fields(ref(601),justOldTime),'transaction_date_outside_window');
  const future = await prepare(boundaryAccount);
  const futureTime = (await db.query("SELECT to_jsonb(created_at+interval '5 minutes 1 microsecond') AS at FROM payment_receipts WHERE id=$1",[future.receipt.id])).rows[0].at;
  await verifyReview(future,fields(ref(602),futureTime),'transaction_date_outside_window');

  const minuteAccount = await makeAccount();
  const minute = Math.floor((Date.now()-3600000)/60000)*60000;
  await statement(minuteAccount,[fields(ref(100),new Date(minute+59000).toISOString()),fields(ref(300),new Date(minute+1000).toISOString())]);
  check((await finish(await prepare(minuteAccount),fields(ref(200),new Date(minute+30000).toISOString()))).status,'accepted','same receipt minute is not contradiction');
  const large = await makeAccount('ocash');
  await statement(large,[fields(ref(100,'ocash'),ago(2)),fields(ref(102,'ocash'),ago(1))]);
  const largeReceipt = await prepare(large);
  check((await finish(largeReceipt,fields(ref(101,'ocash'),ago(1.5)))).status,'accepted','adjacent19digit IDs remain ordered exactly');
  check((await metadata(largeReceipt)).fields.reference_chronology.lower.reference,ref(100,'ocash'));
  const fawri = await makeAccount('fawri');
  await statement(fawri,[fields(ref(100,'fawri'),ago(2))]);
  check((await finish(await prepare(fawri),fields(ref(200,'fawri'),ago(1)))).status,'accepted','Fawri leadingzero retained');
  await verifyReview(await prepare(fawri),fields('123456789012',ago(1)),'reference_chronology_unsupported');

  const expired = await prepare(account);
  await db.query("UPDATE payment_orders SET expires_at=now()-interval '1 day' WHERE id=$1",[expired.order.id]);
  await verifyReview(expired,fields(ref(230),ago(24)),'checkout_expired');
  await rpc('payment_review',[actor,expired.order.id,'request_evidence','Please replace unreadable evidence',null]);
  const replacementId = randomUUID();
  const replacement = await rpc('payment_start_receipt',[expired.user,expired.order.id,replacementId,`${expired.user}/${expired.order.id}/${replacementId}.jpg`]);
  const replacementClaim = await rpc('payment_claim_receipt',[expired.user,replacementId]);
  check((await finish({...expired,receipt:replacement,claim:replacementClaim},fields(ref(230),ago(24)))).status,'accepted','replacement checkout retains current72hour eligibility');

  // Statement confirmation holds the account lock. Receipt completion waits and
  // then sees the committed reversal, never activating from a stale credit.
  const raceAccount = await makeAccount();
  await statement(raceAccount,[fields(ref(100),ago(2))]);
  const race = await prepare(raceAccount), statementId = randomUUID();
  await rpc('payment_start_statement',[actor,raceAccount.id,statementId,`${actor}/${statementId}.csv`,hash(statementId)]);
  await other.query('BEGIN');
  await rpc('statement_confirm',[actor,statementId,JSON.stringify([fields(ref(100),ago(2),{status:'reversal',destination_account:raceAccount.destination})]),ago(100),new Date(Date.now()+300000).toISOString(),false],other);
  let settled = false;
  const servicePid = (await service.query('SELECT pg_backend_pid() pid')).rows[0].pid;
  const pending = finish(race,fields(ref(200),ago(1))).then(value => {settled=true;return value;});
  await new Promise(resolve => setTimeout(resolve,100));
  check(settled,false,'receipt waits for concurrent statement confirmation');
  check((await db.query('SELECT wait_event FROM pg_stat_activity WHERE pid=$1',[servicePid])).rows[0].wait_event,'advisory','server confirms actual account-lock wait');
  await other.query('COMMIT');
  check((await pending).flags.includes('reference_chronology_unavailable'),true,'committed reversal blocks acceptance');

  for (const role of ['anon','authenticated','service_role']) {
    check((await db.query("SELECT has_function_privilege($1,'public.payment_receipt_chronology(uuid,uuid,jsonb)','EXECUTE') allowed",[role])).rows[0].allowed,false,`${role} cannot invoke internal chronology`);
    check((await db.query("SELECT has_function_privilege($1,'public.payment_accept_order(uuid,uuid,jsonb,text,boolean)','EXECUTE') allowed",[role])).rows[0].allowed,false,`${role} cannot bypass finish`);
    check((await db.query("SELECT has_function_privilege($1,'public.payment_finish_receipt(uuid,uuid,jsonb,text[],text,boolean)','EXECUTE') allowed",[role])).rows[0].allowed,role==='service_role');
    check((await db.query("SELECT has_column_privilege($1,'public.payment_receipts','fields','SELECT') allowed",[role])).rows[0].allowed,role==='service_role','only server can read internal anchors');
  }
  await db.query('SET ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[good.user]);
  await assert.rejects(db.query('SELECT fields FROM public.payment_receipts WHERE id=$1',[good.receipt.id]),/permission denied/);
  assertions++;
  check((await db.query('SELECT id FROM public.payment_receipts WHERE id=$1',[good.receipt.id])).rows[0].id,good.receipt.id,'owner can still read public receipt status columns');
  await db.query('RESET ROLE');
  console.log(`Payment chronology regression passed: ${assertions} assertions; trusted references,72hour window,precision,review/audit,permissions and concurrent reversal.`);
} finally {
  await Promise.all([service?.end(),other?.end(),db?.end()]);
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH(FORCE)`);
  await admin.end();
}
