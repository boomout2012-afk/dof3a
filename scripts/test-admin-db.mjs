import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function runAdminTests(db) {
  // Hosted Supabase commonly grants service_role full access to new tables.
  // A migration must remove those inherited ACLs before granting read access.
  await db.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;`);
  await db.query(`ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN created_at timestamptz DEFAULT now();
 CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text);
`);
  await db.query(
    await readFile(
      new URL(
        "../supabase/migrations/20260917150815_admin_workspace.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const hardening = await readFile(new URL(
    "../supabase/migrations/20260918100448_harden_admin_authority.sql", import.meta.url,
  ), "utf8");
  await db.query(hardening);
  const owner = "80000000-0000-4000-8000-000000000001",
    pay = "80000000-0000-4000-8000-000000000002",
    student = "80000000-0000-4000-8000-000000000004";
  for (const [id, email] of [
    [owner, "owner@fixture.test"],
    [pay, "pay@fixture.test"],
    [student, "student@fixture.test"],
  ])
    await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
      id,
      email,
    ]);
  await db.query(
    "INSERT INTO admin_memberships(user_id,role) VALUES($1,'owner'),($2,'payments')",
    [owner, pay],
  );
  await db.query("INSERT INTO payment_admins(user_id) VALUES($1),($2)", [
    owner,
    pay,
  ]);
  // Existing legacy rows must be irrelevant once admin membership is installed.
  await db.query("DELETE FROM payment_admins WHERE user_id=$1", [owner]);
  await db.query(`INSERT INTO admin_audit_events(actor_id,action,target_id,reason)
    VALUES($1,'fixture_created',$1,'Synthetic audit integrity regression')`, [owner]);
  // Re-running setup must preserve populated membership and immutable audit data.
  await db.query(hardening);
  await assert.rejects(
    db.query(
      "INSERT INTO admin_memberships(user_id,role) VALUES($1,'content')",
      [student],
    ),
    /check constraint/,
  );
  assert.equal(
    (
      await db.query(
        "SELECT to_regprocedure('public.admin_set_member(uuid,text,text,text)') AS fn",
      )
    ).rows[0].fn,
    null,
  );
  await db.query("SET ROLE service_role");
  for (const table of ["admin_memberships", "admin_audit_events"]) {
    for (const privilege of ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) {
      assert.equal((await db.query("SELECT has_table_privilege(current_user,$1,$2) AS allowed", [table, privilege])).rows[0].allowed,
        false, `service_role must not retain ${privilege} on ${table}`);
    }
  }
  await assert.rejects(db.query("SELECT payment_assert_admin($1)", [owner]), /permission denied/);
  // An active owner without a legacy row reaches the ordinary payment validation.
  await assert.rejects(db.query("SELECT payment_review($1,NULL,'revoke','fixture reason',NULL)", [owner]), /not_found/);
  await assert.rejects(
    db.query("SELECT admin_students($1)", [student]),
    /admin_forbidden/,
  );
  const overview = (
    await db.query("SELECT admin_overview($1) AS result", [pay])
  ).rows[0].result;
  assert.ok("students" in overview);
  assert.ok(!("subjects" in overview));
  const students = (
    await db.query("SELECT admin_students($1,$2,1) AS result", [
      pay,
      "student@fixture.test",
    ])
  ).rows[0].result;
  assert.equal(students.rows[0].id, student);
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM admin_audit_events"))
      .rows[0].n,
    1,
  );
  await assert.rejects(
    db.query("UPDATE admin_audit_events SET reason='tampered'"),
    /permission denied|immutable_audit/,
  );
  await assert.rejects(
    db.query("UPDATE admin_memberships SET role='owner' WHERE user_id=$1", [
      pay,
    ]),
    /permission denied/,
  );
  await assert.rejects(db.query("TRUNCATE admin_audit_events"), /permission denied/);
  await assert.rejects(db.query("INSERT INTO admin_memberships(user_id,role) VALUES($1,'owner')", [student]), /permission denied/);
  await db.query("RESET ROLE");
  await assert.rejects(db.query("UPDATE admin_audit_events SET reason='tampered'"), /immutable_audit/);
  await assert.rejects(db.query("DELETE FROM admin_audit_events"), /immutable_audit/);
  await db.query("DELETE FROM admin_memberships WHERE user_id=$1", [pay]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM payment_admins WHERE user_id=$1", [pay])).rows[0].n, 1);
  await db.query("SET ROLE service_role");
  await assert.rejects(
    db.query("SELECT admin_overview($1)", [pay]),
    /admin_forbidden/,
  );
  await assert.rejects(db.query("SELECT admin_students($1)", [pay]), /admin_forbidden/);
  await assert.rejects(db.query("SELECT payment_review($1,NULL,'revoke','fixture reason',NULL)", [pay]), /forbidden/);
  await assert.rejects(db.query("SELECT payment_configure($1,'plan','{}'::jsonb)", [pay]), /forbidden/);
  await db.query("RESET ROLE");
  for (const role of ["authenticated", "anon"]) {
    await db.query(`SET ROLE ${role}`);
    await assert.rejects(db.query("SELECT * FROM admin_memberships"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM admin_audit_events"), /permission denied/);
    await assert.rejects(db.query("SELECT admin_overview($1)", [owner]), /permission denied/);
    await assert.rejects(db.query("SELECT admin_students($1)", [owner]), /permission denied/);
    await assert.rejects(db.query("SELECT payment_review($1,NULL,'revoke','fixture reason',NULL)", [owner]), /permission denied/);
    await db.query("RESET ROLE");
  }
  console.log(
    "Admin permissions passed with hosted default ACLs, authoritative membership revocation, RPC isolation and immutable audit rows.",
  );
}
