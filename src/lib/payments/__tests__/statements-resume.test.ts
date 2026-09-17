import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
vi.mock("server-only", () => ({}));
import { startStatement } from "@/lib/payments/statements";

function storedImport(status: string, hasFile: boolean) {
  const statement = { id: "existing", status, storage_path: "admin/existing.csv" };
  const download = vi.fn().mockResolvedValue({ data: hasFile ? new Blob(["csv"]) : null, error: hasFile ? null : { statusCode: "404" } });
  const createSignedUploadUrl = vi.fn().mockResolvedValue({ data: { token: "private-upload-token" }, error: null });
  const db = { rpc: vi.fn().mockResolvedValue({ data: statement, error: null }), storage: { from: vi.fn(() => ({ download, createSignedUploadUrl })) } };
  return { db: db as unknown as SupabaseClient, download, createSignedUploadUrl };
}

describe("interrupted statement uploads", () => {
  it("resumes extraction from an existing immutable file", async () => {
    const fixture = storedImport("uploaded", true);
    const ticket = await startStatement(fixture.db, "admin", "account", "statement.csv", "hash");
    expect(ticket).toMatchObject({ existing: true, statementId: "existing" });
    expect(fixture.createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it("issues another non-overwriting token when the initial upload never finished", async () => {
    const fixture = storedImport("uploaded", false);
    expect(await startStatement(fixture.db, "admin", "account", "statement.csv", "hash")).toMatchObject({ statementId: "existing", token: "private-upload-token" });
    expect(fixture.createSignedUploadUrl).toHaveBeenCalledWith("admin/existing.csv", { upsert: false });
  });
  it("returns an existing preview without reading or overwriting evidence", async () => {
    const fixture = storedImport("preview", true);
    expect(await startStatement(fixture.db, "admin", "account", "statement.csv", "hash")).toMatchObject({ existing: true });
    expect(fixture.download).not.toHaveBeenCalled();
    expect(fixture.createSignedUploadUrl).not.toHaveBeenCalled();
  });
});
