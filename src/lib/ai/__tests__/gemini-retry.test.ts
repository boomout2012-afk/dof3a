import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "../gemini";

const complete = (text: string) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Gemini recovery inside one generation request", () => {
  it("recovers an empty Biology summary without asking the caller to retry", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ candidates: [] }))
      .mockResolvedValueOnce(complete("# البناء الضوئي\nتحول النباتات الطاقة الضوئية إلى طاقة كيميائية."));
    vi.stubGlobal("fetch", fetch);
    const result = new GeminiProvider().generateText("Biology summary");
    const assertion = expect(result).resolves.toContain("البناء الضوئي");
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("recovers malformed structured quiz JSON before returning it to the route", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(complete('{"questions":'))
      .mockResolvedValueOnce(complete('{"questions":[]}'));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateJSON("Quiz", { type: "object" }))
      .resolves.toEqual({ questions: [] });
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([429, 500, 502, 503, 504])("recovers transient HTTP %s", async (status) => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("upstream", { status }))
      .mockResolvedValueOnce(complete("Ready"));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).resolves.toBe("Ready");
    await vi.runAllTimersAsync();
    await assertion;
  });

  it("recovers a network interruption", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(complete("Ready"));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).resolves.toBe("Ready");
    await vi.runAllTimersAsync();
    await assertion;
  });

  it.each([{ parts: {} }, { parts: [null] }, { parts: [{ text: 123 }] }])("recovers an invalid response envelope: %j", async (content) => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ candidates: [{ content }] }))
      .mockResolvedValueOnce(complete("Ready"));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).resolves.toBe("Ready");
    await vi.runAllTimersAsync();
    await assertion;
  });

  it("honors Retry-After instead of immediately repeating a rate-limited call", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(complete("Ready"));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).resolves.toBe("Ready");
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
  });

  it("limits persistent empty answers to three attempts", async () => {
    const fetch = vi.fn().mockImplementation(async () => Response.json({ candidates: [] }));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).rejects.toThrow("No text");
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([400, 401, 403])("does not retry HTTP %s or expose upstream text", async (status) => {
    const fetch = vi.fn().mockResolvedValue(new Response("private provider detail", { status }));
    vi.stubGlobal("fetch", fetch);
    const result = new GeminiProvider().generateText("Private prompt");
    await expect(result).rejects.not.toThrow("private provider detail");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { promptFeedback: { blockReason: "SAFETY" } },
    { candidates: [{ finishReason: "SAFETY" }] },
    { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "Partial" }] } }] },
  ])("never retries or accepts blocked/truncated output: %j", async (body) => {
    const fetch = vi.fn().mockResolvedValue(Response.json(body));
    vi.stubGlobal("fetch", fetch);
    await expect(new GeminiProvider().generateText("Summary")).rejects.toThrow(/blocked|incomplete/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry past the operation deadline for a long Retry-After", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "120" } }));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).rejects.toThrow();
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("cancels backoff when the caller's grading deadline expires", async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Grade", undefined, { signal: controller.signal }))
      .rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("aborts an active provider fetch without starting another attempt", async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockImplementation((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Grade", undefined, { signal: controller.signal })).rejects.toThrow("cancelled");
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("bounds even a hung provider request by the overall 90-second deadline", async () => {
    const fetch = vi.fn().mockImplementation((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Summary")).rejects.toThrow("cancelled");
    await vi.advanceTimersByTimeAsync(90_000);
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("aborts a stalled response body before persistence can see output", async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockImplementation(async (_url, init: RequestInit) => new Response(new ReadableStream({
      start(body) {
        init.signal!.addEventListener("abort", () => body.error(new DOMException("Aborted", "AbortError")), { once: true });
      },
    })));
    vi.stubGlobal("fetch", fetch);
    const assertion = expect(new GeminiProvider().generateText("Grade", undefined, { signal: controller.signal })).rejects.toThrow("cancelled");
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    await assertion;
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
