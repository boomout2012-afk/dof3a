import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitQuizUntilComplete } from "../quiz-submission";

const fetchMock = vi.fn();
const submission = { quizId: "quiz", answers: [{ questionId: "question", answer: "الإجابة" }] };
const result = { score: 100, questions: [{ score: 2, max_score: 2 }] };
const json = (body: unknown, status = 200, headers?: Record<string, string>) => new Response(JSON.stringify(body), { status, headers });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-18T12:00:00Z"));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("quiz submission continuation", () => {
  it("keeps one sequential request active and honors Retry-After for partial grading", async () => {
    fetchMock.mockResolvedValueOnce(json({ retryable: true }, 202, { "Retry-After": "15" }))
      .mockResolvedValueOnce(json(result));
    const progress = vi.fn();
    const pending = submitQuizUntilComplete(submission, new AbortController().signal, progress);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(progress).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("honors an HTTP-date Retry-After on a transient 503", async () => {
    fetchMock.mockResolvedValueOnce(json({ retryable: true }, 503, { "Retry-After": "Fri, 18 Sep 2026 12:00:20 GMT" }))
      .mockResolvedValueOnce(json(result));
    const pending = submitQuizUntilComplete(submission, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(result);
  });

  it("retries a lost response with the original immutable answers", async () => {
    const input = structuredClone(submission);
    fetchMock.mockRejectedValueOnce(new TypeError("Network disconnected")).mockResolvedValueOnce(json(result));
    const pending = submitQuizUntilComplete(input, new AbortController().signal);
    input.answers[0].answer = "changed";
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toEqual(result);
    for (const call of fetchMock.mock.calls) expect(JSON.parse(call[1].body)).toEqual(submission);
  });

  it.each([400, 401, 403, 404, 409, 429])("stops terminal HTTP %s immediately", async (status) => {
    fetchMock.mockResolvedValue(json({ message: "تواصل مع الدعم", retryable: false }, status));
    await expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("تواصل مع الدعم");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not retry an explicitly terminal 503", async () => {
    fetchMock.mockResolvedValue(json({ retryable: false, message: "تواصل مع الدعم" }, 503));
    await expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("تواصل مع الدعم");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("stops after the bounded request count rather than looping forever", async () => {
    fetchMock.mockImplementation(async () => json({ retryable: true }, 202, { "Retry-After": "1" }));
    const pending = expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("إجاباتك محفوظة");
    await vi.advanceTimersByTimeAsync(11_000);
    await pending;
    expect(fetchMock).toHaveBeenCalledTimes(12);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start a retry earlier than a Retry-After beyond its total deadline", async () => {
    fetchMock.mockResolvedValue(json({ retryable: true }, 503, { "Retry-After": "600" }));
    await expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("إجاباتك محفوظة");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("aborts a pending wait on page unmount without another request", async () => {
    fetchMock.mockResolvedValue(json({ retryable: true }, 202));
    const controller = new AbortController();
    const pending = expect(submitQuizUntilComplete(submission, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await pending;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts the active request on page unmount", async () => {
    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
      requestSignal = options.signal as AbortSignal;
      requestSignal.addEventListener("abort", () => reject(requestSignal!.reason), { once: true });
    }));
    const controller = new AbortController();
    const pending = expect(submitQuizUntilComplete(submission, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await pending;
    expect(requestSignal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("recovers from a stalled HTTP request by aborting it before retrying", async () => {
    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
      requestSignal = options.signal as AbortSignal;
      requestSignal.addEventListener("abort", () => reject(requestSignal!.reason), { once: true });
    })).mockResolvedValueOnce(json(result));
    const pending = submitQuizUntilComplete(submission, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(64_999);
    expect(requestSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(requestSignal?.aborted).toBe(true);
    expect(await pending).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never renders a malformed success as a zero score", async () => {
    fetchMock.mockResolvedValue(json({ score: null, questions: [] }));
    await expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("إجاباتك محفوظة");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("retrieves the saved result after a truncated HTTP200 response body", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers(), json: async () => { throw new TypeError("Connection lost reading response"); } })
      .mockResolvedValueOnce(json(result));
    const pending = submitQuizUntilComplete(submission, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
  });

  it("preserves a terminal401 status even when its response body is unreadable", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, headers: new Headers(), json: async () => { throw new SyntaxError("HTML response"); } });
    await expect(submitQuizUntilComplete(submission, new AbortController().signal)).rejects.toThrow("إجاباتك محفوظة");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("preserves Retry-After when a transient response body is unreadable", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, headers: new Headers({ "Retry-After": "15" }), json: async () => { throw new SyntaxError("HTML response"); } })
      .mockResolvedValueOnce(json(result));
    const pending = submitQuizUntilComplete(submission, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fetchMock).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(result);
  });
});
