/** Safe provider diagnostics: never include prompts, answers, keys, or response bodies. */
export class GeminiRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable = false,
    readonly status?: number,
    readonly retryAfterMs = 0,
  ) {
    super(`GeminiProvider: ${message}`);
    this.name = "GeminiRequestError";
  }
}

export const retryableStatus = (status: number) =>
  [408, 429, 500, 502, 503, 504].includes(status);

export function retryAfterMs(value: string | null): number {
  if (!value) return 0;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}

export function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
