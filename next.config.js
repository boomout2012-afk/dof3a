/** @type {import('next').NextConfig} */
const nextConfig = {
  // Separate build output lets the isolated UI fixture run beside the local app.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  async headers() {
    // Content-Security-Policy is in REPORT-ONLY mode because:
    // - KaTeX requires 'unsafe-inline' styles for math rendering
    // - Next.js App Router hydration needs 'unsafe-inline' and 'unsafe-eval' for scripts
    // Enforcement (switching to Content-Security-Policy) is deferred to v2
    // once nonce-based CSP support is implemented.
    const cspDirectives = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline' fonts.googleapis.com",
      "font-src 'self' fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' *.supabase.co *.supabase.in",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ];
    const cspValue = cspDirectives.join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          {
            key: "Content-Security-Policy-Report-Only",
            value: cspValue,
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
