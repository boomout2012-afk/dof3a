const MAX_REQUESTS = 96;
const MAX_WAIT_MS = 8 * 60_000;
const REQUEST_TIMEOUT_MS = 65_000;
const FALLBACK_MESSAGE = "لم يكتمل التصحيح بعد. إجاباتك محفوظة؛ يمكنك متابعة التصحيح دون خصم رصيد جديد.";

export interface QuizSubmission {
  quizId: string;
  answers: { questionId: string | undefined; answer: string }[];
}

interface SubmissionResult<Question> {
  score: number;
  questions: Question[];
}

function retryDelay(value: string | null): number {
  const seconds = value === null ? NaN : Number(value);
  const delay = Number.isFinite(seconds) && seconds >= 0
    ? seconds * 1000
    : Date.parse(value ?? "") - Date.now();
  return Number.isFinite(delay) ? Math.max(1000, delay) : 5000;
}

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal.addEventListener("abort", abort, { once: true });
  });
}

/** Resume server-owned checkpoints using the exact same answers on every request. */
export async function submitQuizUntilComplete<Question>(
  submission: QuizSubmission,
  signal: AbortSignal,
  onProgress?: () => void,
): Promise<SubmissionResult<Question>> {
  const body = JSON.stringify(submission);
  const deadline = Date.now() + MAX_WAIT_MS;
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(() => controller.abort(new Error(FALLBACK_MESSAGE)), MAX_WAIT_MS);

  try {
    for (let attempt = 0; attempt < MAX_REQUESTS; attempt++) {
      controller.signal.throwIfAborted();
      const requestController = new AbortController();
      const abortRequest = () => requestController.abort(controller.signal.reason);
      controller.signal.addEventListener("abort", abortRequest, { once: true });
      const requestTimeout = setTimeout(() => requestController.abort(new Error("Submission request timed out")), REQUEST_TIMEOUT_MS);
      let response: Response | undefined;
      let bodyUnavailable = false;
      let data: { retryable?: boolean; message?: string; score?: number; questions?: Question[] } | null = null;
      try {
        response = await fetch("/api/quiz/submit", {
          method: "POST", headers: { "Content-Type": "application/json", Prefer: "respond-async" },
          body, signal: requestController.signal,
        });
        try {
          data = await response.json();
        } catch {
          // A truncated response may already have a saved result. Retrieve it using
          // the same submission; only a parsed but invalid result is terminal.
          bodyUnavailable = true;
        }
      } catch {
        // A lost response is safe to retry: the server owns both the lease and results.
        controller.signal.throwIfAborted();
      } finally {
        clearTimeout(requestTimeout);
        controller.signal.removeEventListener("abort", abortRequest);
      }
      controller.signal.throwIfAborted();
      if (response?.ok && response.status !== 202 && !bodyUnavailable) {
        if (typeof data?.score !== "number" || !Number.isFinite(data.score) || !Array.isArray(data.questions)) {
          throw new Error(FALLBACK_MESSAGE);
        }
        return { score: data.score, questions: data.questions };
      }
      const retryable = !response || (response.ok && bodyUnavailable) || (data?.retryable !== false && (
        response.status === 202 || [502, 503, 504].includes(response.status)
      ));
      if (!retryable) throw new Error(typeof data?.message === "string" ? data.message : FALLBACK_MESSAGE);
      const delay = retryDelay(response?.headers.get("Retry-After") ?? null);
      if (attempt === MAX_REQUESTS - 1 || Date.now() + delay >= deadline) throw new Error(FALLBACK_MESSAGE);
      // Only an accepted response confirms that the answers are durably saved.
      if (response?.status === 202) onProgress?.();
      await waitForRetry(delay, controller.signal);
    }
    throw new Error(FALLBACK_MESSAGE);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
