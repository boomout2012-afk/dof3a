/**
 * In-memory sliding window rate limiter for Next.js middleware.
 * Uses a Map of IP -> timestamp arrays. Suitable for single-instance
 * deployments (Vercel serverless functions share memory within a single
 * instance's lifetime). For multi-instance, requests are distributed
 * across instances which provides natural load-spreading.
 *
 * NOT a replacement for Vercel WAF or Cloudflare -- this is defense-in-depth.
 */

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Max requests per window per IP
}

interface WindowEntry {
  timestamps: number[];
  windowMs: number;
}

const store = new Map<string, WindowEntry>();

// Periodic cleanup to prevent memory growth (every 60 seconds)
const CLEANUP_INTERVAL = 60_000;
let lastCleanup = Date.now();

function cleanup(): void {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL) return;
  lastCleanup = now;
  store.forEach((entry, key) => {
    const cutoff = now - entry.windowMs;
    entry.timestamps = entry.timestamps.filter((t: number) => t > cutoff);
    if (entry.timestamps.length === 0) store.delete(key);
  });
}

/**
 * Check if a request from the given IP should be rate-limited.
 * Returns { limited: false } if allowed, or { limited: true, retryAfter }
 * with retryAfter in seconds if the IP has exceeded the limit.
 */
export function rateLimit(
  ip: string,
  config: RateLimitConfig
): { limited: false } | { limited: true; retryAfter: number } {
  const now = Date.now();
  cleanup();

  const cutoff = now - config.windowMs;
  let entry = store.get(ip);

  if (!entry) {
    entry = { timestamps: [], windowMs: config.windowMs };
    store.set(ip, entry);
  }

  // Remove timestamps outside the window
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= config.maxRequests) {
    // Calculate when the earliest request in the window expires
    const oldestInWindow = entry.timestamps[0];
    const retryAfter = Math.ceil(
      (oldestInWindow + config.windowMs - now) / 1000
    );
    return { limited: true, retryAfter: Math.max(1, retryAfter) };
  }

  entry.timestamps.push(now);
  return { limited: false };
}
