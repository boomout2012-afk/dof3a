import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { extractReceipt } from "@/lib/payments/extractor";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("receipt extractor boundary", () => {
  it("requires explicit paid-project configuration before sending an image", async () => {
    vi.stubEnv("PAYMENT_GEMINI_BILLING_ENABLED", "false");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(extractReceipt(Buffer.from([255,216,255,0]), "image/jpeg")).rejects.toThrow("paid_extraction_not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("fails closed on malformed structured output", async () => {
    vi.stubEnv("PAYMENT_GEMINI_BILLING_ENABLED", "true"); vi.stubEnv("PAYMENT_GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{text: '{"approved":true}'}] } }] }))));
    await expect(extractReceipt(Buffer.from([255,216,255,0]), "image/jpeg")).rejects.toThrow();
  });
  it("never accepts truncated model output", async () => {
    vi.stubEnv("PAYMENT_GEMINI_BILLING_ENABLED", "true"); vi.stubEnv("PAYMENT_GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{text: '{}'}] } }] }))));
    await expect(extractReceipt(Buffer.from([255,216,255,0]), "image/jpeg")).rejects.toThrow("extraction_incomplete");
  });
});
