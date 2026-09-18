/** Read-only access checks against a running local app. No credentials or live writes. */
import assert from "node:assert/strict";
const origin = process.env.SMOKE_ORIGIN || "http://localhost:3107";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)) {
  throw new Error("Smoke checks must target a local app.");
}
const id = "00000000-0000-4000-8000-000000000001";
const routes = [
  ["GET", "/api/profile"],
  ["PATCH", "/api/profile/study"],
  ["GET", "/api/subscription"],
  ["GET", "/api/usage"],
  ["GET", "/api/progress"],
  ["POST", "/api/progress"],
  ["GET", "/api/exams"],
  ["GET", "/api/guides"],
  ["GET", `/api/guides/${id}`],
  ["POST", "/api/guide/generate"],
  ["POST", "/api/chat"],
  ["GET", "/api/chat/sessions"],
  ["POST", "/api/chat/sessions"],
  ["GET", `/api/chat/sessions/${id}`],
  ["DELETE", `/api/chat/sessions/${id}`],
  ["GET", "/api/quiz/history"],
  ["GET", `/api/quiz/${id}`],
  ["POST", "/api/quiz/generate"],
  ["POST", "/api/quiz/submit"],
  ["GET", "/api/payments"],
  ["POST", "/api/payments"],
  ["GET", "/api/admin/session"],
  ["GET", "/api/admin/payments"],
  ["POST", "/api/admin/payments"],
  ["GET", "/api/admin/workspace/overview"],
];
for (const [method, path] of routes) {
  const response = await fetch(origin + path, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
    headers: { Origin: origin, "Content-Type": "application/json" },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  assert.equal(
    response.status,
    401,
    `${method} ${path} must reject anonymous access`,
  );
  await response.text();
}
for (const path of ["/", "/auth/login", "/auth/signup", "/privacy"]) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, 200, `${path} must render`);
  await response.text();
}
console.log(
  `${routes.length} API authentication checks and 4 public-page checks passed.`,
);
