// Applies only the additive administration migrations to the configured project.
// Requires `npx supabase login`. Never applies the separate quiz migration 003.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
const email = process.argv[2];
if (!email || !/^[-a-zA-Z0-9._+]+@[-a-zA-Z0-9.]+$/.test(email))
  throw new Error(
    "Usage: node scripts/setup-admin-workspace.mjs confirmed-owner@example.com",
  );
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error(
    "Configure the project URL and server-only service role first.",
  );
const ref = new URL(url).hostname.split(".")[0];
if (!/^[a-z0-9]+$/.test(ref)) throw new Error("Invalid project reference");
const db = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const readiness = await db.from("admin_memberships").select("user_id").limit(0);
if (readiness.error && !["PGRST205", "42P01"].includes(readiness.error.code))
  throw new Error(
    "Could not check the existing admin schema. No changes made.",
  );
const migration = readiness.error
  ? await readFile(
      new URL(
        "../supabase/migrations/20260917150815_admin_workspace.sql",
        import.meta.url,
      ),
      "utf8",
    )
  : "";
// This correction is idempotent and is required for existing workspaces too.
const hardening = await readFile(new URL(
  "../supabase/migrations/20260918093816_harden_admin_authority.sql",
  import.meta.url,
), "utf8");
const ownerSQL = `
BEGIN;
DO $$ DECLARE target uuid; prior text; BEGIN
  SELECT id INTO target FROM auth.users WHERE lower(email)=lower('${email}');
  IF target IS NULL THEN RAISE EXCEPTION 'Confirmed owner account not found'; END IF;
  SELECT role INTO prior FROM public.admin_memberships WHERE user_id=target;
  INSERT INTO public.admin_memberships(user_id,role) VALUES(target,'owner') ON CONFLICT(user_id) DO UPDATE SET role='owner';
  INSERT INTO public.payment_admins(user_id) VALUES(target) ON CONFLICT DO NOTHING;
  IF prior IS DISTINCT FROM 'owner' THEN
    INSERT INTO public.admin_audit_events(actor_id,action,target_id,reason,before_state,after_state)
    VALUES(target,'owner_bootstrapped',target,'Explicitly designated site owner during setup',jsonb_build_object('role',prior),jsonb_build_object('role','owner'));
  END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;`;
await mkdir(".bg-shell", { recursive: true });
await writeFile(".bg-shell/admin-activation.sql", migration + hardening + ownerSQL);
const result = spawnSync(
  "npx",
  [
    "--yes",
    "supabase",
    "db",
    "query",
    "--linked",
    "--project-ref",
    ref,
    "--file",
    ".bg-shell/admin-activation.sql",
  ],
  { stdio: "inherit", shell: process.platform === "win32", windowsHide: true },
);
if (result.status !== 0)
  throw new Error(
    "Database activation did not complete. Check the CLI error above before retrying.",
  );
const verification = await db
  .from("admin_memberships")
  .select("user_id,role")
  .eq("role", "owner");
if (verification.error)
  throw new Error(
    "Schema applied; API schema refresh is still pending. Retry the read check.",
  );
let found = false;
for (const m of verification.data) {
  const u = await db.auth.admin.getUserById(m.user_id);
  if (u.data.user?.email?.toLowerCase() === email.toLowerCase()) found = true;
}
if (!found) throw new Error("Owner read-back failed.");
console.log(
  "Admin schema activated and designated owner verified. No quiz migration, plan prices or bank settings changed.",
);
