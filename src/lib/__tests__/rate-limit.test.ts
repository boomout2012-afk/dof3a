import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { rateLimit } from "@/lib/rate-limit";

const fetchStore = vi.fn<typeof fetch>();
const config = { windowMs: 900000, maxRequests: 10 };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.example");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service-key");
  vi.stubGlobal("fetch", fetchStore);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchStore.mockReset();
});

describe("shared rate limit RPC", () => {
  it("sends a stable opaque bucket and follows the store's retry decision", async () => {
    fetchStore.mockResolvedValueOnce(Response.json(0)).mockResolvedValueOnce(Response.json(19));
    const bucket = "192.0.2.11:password-login";
    await expect(rateLimit(bucket, config)).resolves.toEqual({ limited: false });
    await expect(rateLimit(bucket, config)).resolves.toEqual({ limited: true, retryAfter: 19 });
    const [target, request] = fetchStore.mock.calls[0];
    expect(String(target)).toBe("https://fixture.example/rest/v1/rpc/consume_request_rate_limit");
    const payload = JSON.parse(String(request?.body));
    expect(payload).toEqual({ p_bucket: expect.stringMatching(/^[a-f0-9]{64}$/), p_window_ms: 900000, p_max_requests: 10 });
    expect(fetchStore.mock.calls[1][1]?.body).toBe(request?.body);
    expect(request?.headers).toMatchObject({ apikey: "fixture-service-key" });
    expect(request?.cache).toBe("no-store");
  });

  it.each([null, -1, 901, "0", false])("rejects an invalid shared decision %j", async answer => {
    fetchStore.mockResolvedValueOnce(Response.json(answer));
    await expect(rateLimit("test:study", config)).rejects.toThrow("Invalid rate limit decision");
  });
});
