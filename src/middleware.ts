import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getAdminPaymentSection } from "@/lib/payments/admin-navigation";

export async function middleware(request: NextRequest) {
  // --- IP Rate Limiting (API-04) ---
  const rateLimitedPrefixes = [
    "/api/chat",
    "/api/quiz",
    "/api/guide",
    "/api/usage",
    "/api/payments",
    "/api/admin/",
    "/api/auth/login",
    "/auth/login",
    "/auth/signup",
    "/auth/callback",
  ];
  const passwordLogin = request.nextUrl.pathname === "/api/auth/login";
  const authPageRead = ["GET", "HEAD"].includes(request.method) && ["/auth/login", "/auth/signup"].includes(request.nextUrl.pathname);
  const isRateLimited = !authPageRead && (!passwordLogin || request.method === "POST") && rateLimitedPrefixes.some((prefix) =>
    request.nextUrl.pathname.startsWith(prefix),
  );

  if (isRateLimited) {
    // Vercel supplies the client address at its ingress. Self-hosted proxies
    // must overwrite forwarding headers before passing requests to Next.
    const forwarded = (process.env.VERCEL === "1" && request.headers.get("x-vercel-forwarded-for"))
      || request.headers.get("x-forwarded-for");
    const ip =
      forwarded?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    // Different limits for auth vs AI routes
    const isAuthRoute = request.nextUrl.pathname.startsWith("/auth/") || request.nextUrl.pathname === "/api/auth/login";
    const isAdminRoute = request.nextUrl.pathname.startsWith("/api/admin/");
    // Progress polling must not exhaust the budget for new AI generations.
    // Review POSTs still require ownership, a lease and bounded grading attempts.
    const isStudyRead = request.method === "GET" && (request.nextUrl.pathname.startsWith("/api/quiz/") || request.nextUrl.pathname === "/api/usage");
    const isQuizReview = request.nextUrl.pathname === "/api/quiz/submit";
    const config = isAuthRoute
      ? { windowMs: 15 * 60 * 1000, maxRequests: 10 } // Auth: 10 requests per 15 min
      : { windowMs: 60 * 1000, maxRequests: isAdminRoute || isStudyRead || isQuizReview ? 120 : 20 };

    let result;
    try {
      result = await rateLimit(
        `${ip}:${passwordLogin ? "password-login" : isAuthRoute ? "auth" : isAdminRoute ? "admin" : isStudyRead ? "study-read" : isQuizReview ? "quiz-review" : "study"}`,
        config,
      );
    } catch {
      return NextResponse.json(
        { error: "rate_limit_unavailable", message: "الخدمة غير متاحة مؤقتاً. حاول بعد قليل." },
        { status: 503, headers: { "Retry-After": "5", "Cache-Control": "private, no-store" } },
      );
    }
    if (result.limited) {
      return NextResponse.json(
        {
          error: "Too many requests",
          message: "طلبات كثيرة جداً، حاول بعد شوية",
        },
        {
          status: 429,
          headers: { "Retry-After": String(result.retryAfter), "Cache-Control": "private, no-store" },
        },
      );
    }
  }

  // API handlers validate the user and permissions themselves and can
  // refresh cookies. Avoid a second network auth lookup before every API call.
  if (request.nextUrl.pathname.startsWith("/api/") || request.nextUrl.pathname === "/auth/resolve") {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: {
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }[],
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Login/signup need one live verification, including revoked sessions. Avoid
  // running getClaims first (which can itself perform a remote getUser call).
  const isAuthPage = ["/auth/login", "/auth/signup"].includes(request.nextUrl.pathname);
  if (isAuthPage) {
    try {
      const { data: verified, error } = await supabase.auth.getUser();
      if (!error && verified.user) {
        const destination = "/auth/resolve?" + new URLSearchParams({
          next: request.nextUrl.searchParams.get("next") || "",
          section: request.nextUrl.searchParams.get("section") || "",
        });
        const response = NextResponse.redirect(new URL(destination, request.url));
        for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
        response.headers.set("Cache-Control", "private, no-store");
        return response;
      }
    } catch {
      // A network error must leave login accessible for another attempt.
    }
    supabaseResponse.headers.set("Cache-Control", "private, no-store");
    return supabaseResponse;
  }

  // Verify the signature using cached public signing keys where supported.
  // Supabase falls back to server verification for legacy symmetric tokens.
  // API handlers still use getUser and recheck current database permissions.
  const { data, error: claimsError } = await supabase.auth.getClaims();
  const user = !claimsError && data?.claims?.sub;

  // Protected routes
  const protectedPaths = [
    "/dashboard",
    "/chat",
    "/quiz",
    "/guides",
    "/exams",
    "/progress",
    "/billing",
    "/settings",
    "/onboarding",
    "/admin",
  ];
  const isProtected = protectedPaths.some((path) =>
    request.nextUrl.pathname.startsWith(path),
  );

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    url.searchParams.delete("next");
    url.searchParams.delete("section");
    if (request.nextUrl.pathname === "/billing") url.searchParams.set("next", "/billing");
    if (request.nextUrl.pathname.startsWith("/admin")) {
      url.searchParams.set("next", request.nextUrl.pathname);
      url.searchParams.set(
        "section",
        getAdminPaymentSection(request.nextUrl.searchParams.get("section")),
      );
    }
    const response = NextResponse.redirect(url);
    for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
