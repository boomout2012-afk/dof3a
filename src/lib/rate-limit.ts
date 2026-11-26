import "server-only";

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

// The RPC sees a stable per-route bucket across workers without recording IPs.
async function bucketHash(bucket: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(`rate-limit:v1:${bucket}`));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function rateLimit(
  bucket: string,
  config: RateLimitConfig,
): Promise<{ limited: false } | { limited: true; retryAfter: number }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Rate limit store not configured");

  const response = await fetch(new URL("/rest/v1/rpc/consume_request_rate_limit", url), {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_bucket: await bucketHash(bucket, key),
      p_window_ms: config.windowMs,
      p_max_requests: config.maxRequests,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Rate limit store returned ${response.status}`);
  const retryAfter: unknown = await response.json();
  if (typeof retryAfter !== "number" || !Number.isInteger(retryAfter) ||
      retryAfter < 0 || retryAfter > Math.ceil(config.windowMs / 1000))
    throw new Error("Invalid rate limit decision");
  return retryAfter === 0 ? { limited: false } : { limited: true, retryAfter };
}
