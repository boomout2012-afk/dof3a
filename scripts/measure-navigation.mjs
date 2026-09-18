/** Read-only browser timings. Login, session refresh, and local logout are allowed.
 * NAVIGATION_URL, NAVIGATION_EMAIL, NAVIGATION_PASSWORD are required.
 * NAVIGATION_COOKIE_JAR optionally supplies Vercel preview bypass cookies.
 * Reports contain timings and URL paths, never credentials or session state.
 */
import assert from "node:assert/strict";
import { chromium, expect as playwrightExpect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const { NAVIGATION_URL, NAVIGATION_EMAIL: email, NAVIGATION_PASSWORD: password } = process.env;
if (!NAVIGATION_URL || !email || !password) throw new Error("Set NAVIGATION_URL, NAVIGATION_EMAIL, and NAVIGATION_PASSWORD.");
const base = new URL(NAVIGATION_URL).origin;
assert.equal(new URL(base).protocol, "https:");
const output = process.env.NAVIGATION_REPORT || ".artifacts/navigation.json";
const expect = playwrightExpect.configure({ timeout: 45000 });
const report = { base, startedAt: new Date().toISOString(), steps: [], responses: [], errors: [], failedRequests: [], blockedWrites: [] };
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 960 }, locale: "ar-SD" });
let phase = "boot";
const phases = new WeakMap();
let documents = 0;
const redact = value => String(value).replaceAll(password, "[redacted]").replaceAll(email, "[account]");

try {
  if (process.env.NAVIGATION_COOKIE_JAR) {
    const jar = await readFile(process.env.NAVIGATION_COOKIE_JAR, "utf8");
    await context.addCookies(jar.split(/\r?\n/)
      .filter(line => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")))
      .flatMap(line => {
        const fields = line.replace(/^#HttpOnly_/, "").split("\t");
        return fields.length === 7 && !fields[5].startsWith("sb-") ? [{
          domain: fields[0], path: fields[2], secure: fields[3] === "TRUE",
          expires: Number(fields[4]) || -1, name: fields[5], value: fields[6],
          httpOnly: line.startsWith("#HttpOnly_"),
        }] : [];
      }));
  }
  // Routing disables HTTP cache, so use this identical harness for both samples.
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    const authWrite = request.method() === "POST" && (
      (url.origin === base && url.pathname === "/api/auth/login") ||
      (url.hostname.endsWith(".supabase.co") && (
        (url.pathname === "/auth/v1/token" && ["password", "refresh_token"].includes(url.searchParams.get("grant_type"))) ||
        (url.pathname === "/auth/v1/logout" && url.searchParams.get("scope") === "local")
      ))
    );
    if (["GET", "HEAD", "OPTIONS"].includes(request.method()) || authWrite) return route.continue();
    report.blockedWrites.push({ method: request.method(), path: url.pathname });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(60000);
  page.setDefaultTimeout(45000);
  page.on("request", request => {
    phases.set(request, phase);
    if (request.resourceType() === "document") documents++;
  });
  page.on("response", response => {
    const request = response.request(), url = new URL(response.url());
    if (!["document", "fetch", "xhr"].includes(request.resourceType())) return;
    const timing = request.timing();
    report.responses.push({
      phase: phases.get(request), host: url.hostname, path: url.pathname,
      rsc: url.searchParams.has("_rsc"), type: request.resourceType(), status: response.status(),
      ttfb: timing.responseStart >= 0 && timing.requestStart >= 0 ? Math.round(timing.responseStart - timing.requestStart) : null,
    });
  });
  page.on("pageerror", error => report.errors.push({ phase, path: new URL(page.url()).pathname, message: redact(error.message), stack: redact(error.stack || "") }));
  page.on("requestfailed", request => {
    const reason = request.failure()?.errorText || "unknown";
    // Next cancels obsolete prefetch/flight requests during navigation.
    if (reason === "net::ERR_ABORTED") return;
    report.failedRequests.push({ phase: phases.get(request), path: new URL(request.url()).pathname, reason });
  });
  const mounted = () => expect(page.getByRole("button", { name: "تبديل المظهر", exact: true })).toBeVisible();
  async function step(name, action, ready) {
    phase = name;
    const start = performance.now(), documentsBefore = documents;
    await action();
    await ready();
    const milliseconds = Math.round(performance.now() - start);
    await page.waitForLoadState("networkidle");
    const result = { name, milliseconds, documents: documents - documentsBefore };
    report.steps.push(result);
    console.log(JSON.stringify(result));
    if (name.startsWith("admin-") || name.startsWith("student:")) {
      assert.equal(result.documents, 0, "Sidebar navigation must stay client-side");
    }
  }
  async function login(name) {
    await page.locator("input[type=email]").fill(email);
    await page.locator("input[type=password]").fill(password);
    await step(name, () => page.locator("button[type=submit]").click(), async () => {
      await expect(page).toHaveURL(url => url.pathname === "/admin");
      await mounted();
      await expect(page.locator("main h1")).toContainText("كل ما يحتاج");
    });
  }
  await page.goto(base + "/auth/login", { waitUntil: "networkidle" });
  await login("login");
  const pages = [
    ["/admin/students", "الطلاب والاشتراكات"],
    ["/admin/payments?section=orders", "طلبات الدفع"],
    ["/admin/banks", "الحسابات البنكية"],
    ["/admin/plans", "خطة دفعة مميز"],
    ["/admin/account", "حساب الإدارة"],
  ];
  for (let round = 1; round <= 2; round++) for (const [href, heading] of pages) {
    await step(`admin-${round}:${href}`, () => page.locator(`aside a[href="${href}"]`).click(), async () => {
      await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
      await mounted();
    });
  }
  await step("student-preview", () => page.getByRole("link", { name: "معاينة الطالب", exact: true }).click(), async () => {
    await expect(page).toHaveURL(url => url.pathname === "/dashboard");
    await expect(page.locator("main h1")).toBeVisible();
  });
  if (process.env.NAVIGATION_STUDENT_TABS === "1") {
    for (const path of ["/chat", "/quiz", "/guides", "/exams", "/billing", "/progress", "/settings", "/dashboard"]) {
      await step(`student:${path}`, () => page.locator(`aside a[href="${path}"]`).first().click(), async () => {
        await expect(page).toHaveURL(url => url.pathname === path);
        await expect(page.locator("main h1").first()).toBeVisible();
        await mounted();
      });
    }
  }
  // Verify session persistence across student/admin layouts, logout, and a second login.
  phase = "return-to-admin-for-logout";
  await page.goto(base + "/admin/account", { waitUntil: "networkidle" });
  await mounted();
  phase = "logout-first";
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === "/auth/login");
  await page.waitForLoadState("networkidle");
  await mounted();
  if (process.env.NAVIGATION_CHECK_LOGOUT_BACK === "1") {
    phase = "back-after-logout";
    await page.goBack({ waitUntil: "networkidle" });
    await expect(page).toHaveURL(url => url.pathname === "/auth/login");
    await expect(page.locator("#admin-content")).toHaveCount(0);
  }
  await login("login-after-logout");
  if (process.env.NAVIGATION_CHECK_REFRESH === "1") {
    phase = "refresh-session";
    // Make only the cached expiry stale. Keep real signed tokens unchanged,
    // then require the server's refresh path to persist replacement cookies.
    const cookies = (await context.cookies()).filter(cookie => /^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name))
      .sort((a, b) => Number(a.name.split(".").at(-1)) - Number(b.name.split(".").at(-1)));
    assert(cookies.length, "Authenticated session cookie missing");
    const original = cookies.map(cookie => cookie.value).join("");
    assert(original.startsWith("base64-"), "Unexpected session storage format");
    const session = JSON.parse(Buffer.from(original.slice(7), "base64url").toString("utf8"));
    session.expires_at = Math.floor(Date.now() / 1000) - 60;
    const stale = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
    let offset = 0;
    await context.addCookies(cookies.map((cookie, index) => {
      const end = index === cookies.length - 1 ? stale.length : offset + cookie.value.length;
      const value = stale.slice(offset, end);
      offset = end;
      return { ...cookie, value };
    }));
    // The API request does not run browser SDK code. Its Set-Cookie proves
    // that server-side refresh persists the replacement session to the client.
    const refreshResponse = await context.request.get(base + "/api/admin/session");
    assert.equal(refreshResponse.status(), 200, "Server session recovery failed");
    assert(refreshResponse.headersArray().some(header => header.name.toLowerCase() === "set-cookie" && /^sb-.+-auth-token/.test(header.value)), "Server did not persist refreshed cookies");
    const refreshed = (await context.cookies()).filter(cookie => /^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name))
      .sort((a, b) => Number(a.name.split(".").at(-1)) - Number(b.name.split(".").at(-1))).map(cookie => cookie.value).join("");
    const refreshedSession = JSON.parse(Buffer.from(refreshed.slice(7), "base64url").toString("utf8"));
    assert(refreshedSession.expires_at > Date.now() / 1000, "Refreshed session cookies were not persisted");
    assert.notEqual(refreshedSession.refresh_token, session.refresh_token, "Server did not rotate the refresh token");
    await page.goto(base + "/admin/account", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "حساب الإدارة", exact: true })).toBeVisible();
    report.sessionRefreshVerified = true;
  }
  phase = "logout-final";
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === "/auth/login");
  await page.waitForLoadState("networkidle");
  await mounted();
  phase = "anonymous-session-check";
  const denied = await context.request.get(base + "/api/admin/payments");
  assert.equal(denied.status(), 401, "Logout must remove admin access");
  assert.equal(report.errors.length, 0, "Browser errors found");
  assert.equal(report.failedRequests.length, 0, "Transport failures found");
  assert.equal(report.blockedWrites.length, 0, "Unexpected write attempted");
  assert(!report.responses.some(response => response.status >= 400), "HTTP errors found");
  report.passed = true;
} catch (error) {
  report.failure = { phase, message: redact(error.message) };
  console.error(JSON.stringify(report.failure));
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2));
  await browser.close();
}
