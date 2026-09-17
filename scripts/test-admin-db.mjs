import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function runAdminTests(db) {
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
    0,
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
  await db.query("RESET ROLE");
  await db.query("DELETE FROM admin_memberships WHERE user_id=$1", [pay]);
  await db.query("DELETE FROM payment_admins WHERE user_id=$1", [pay]);
  await db.query("SET ROLE service_role");
  await assert.rejects(
    db.query("SELECT admin_overview($1)", [pay]),
    /admin_forbidden/,
  );
  await db.query("RESET ROLE");
  await db.query("SET ROLE authenticated");
  await assert.rejects(
    db.query("SELECT * FROM admin_memberships"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("SELECT admin_overview($1)", [owner]),
    /permission denied/,
  );
  await db.query("RESET ROLE");
  console.log(
    "Two-role admin permissions, privacy, revocation and audit database checks passed.",
  );
}
