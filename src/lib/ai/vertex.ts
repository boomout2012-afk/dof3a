import { GeminiProvider } from "./gemini";
import { GeminiRequestError, retryAfterMs, retryableStatus } from "./gemini-errors";
import { createVertexAuth, readVertexAuthConfig, type VertexAuthConfig } from "./vertex-auth";

type GoogleAuth = InstanceType<typeof import("googleapis").google.auth.GoogleAuth>;
const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIMENSIONS = 768;

class VertexRequestError extends GeminiRequestError {
  constructor(message: string, code: string, retryable = false, status?: number, retryDelay = 0) {
    super(message, code, retryable, status, retryDelay);
    this.name = "VertexRequestError";
    this.message = `VertexProvider: ${message}`;
  }
}

function config(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value))
    throw new VertexRequestError(`Set a valid ${name}.`, "invalid_config");
  return value;
}

function untilAborted<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new VertexRequestError("Request timed out or cancelled.", "request_cancelled"));
    if (signal.aborted) { operation.catch(() => {}); aborted(); return; }
    signal.addEventListener("abort", aborted, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener("abort", aborted));
  });
}

/** Google Cloud Agent Platform transport; text parsing/recovery stays shared with Gemini. */
export class VertexProvider extends GeminiProvider {
  private readonly project: string;
  private readonly location: string;
  private readonly embeddingLocation: string;
  private readonly authConfig: VertexAuthConfig;
  private auth?: Promise<GoogleAuth>;

  constructor() {
    const model = config("VERTEX_MODEL", "gemini-4-argon");
    super({ model, ...(model.startsWith("gemini-4-argon")
      ? { generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } } } : {}) });
    this.project = config("GOOGLE_CLOUD_PROJECT");
    this.location = config("GOOGLE_CLOUD_LOCATION", "global");
    this.embeddingLocation = config("VERTEX_EMBED_LOCATION", "us-central1");
    for (const location of [this.location, this.embeddingLocation]) {
      if (!/^[a-z][a-z0-9-]*$/.test(location))
        throw new VertexRequestError("Cloud locations must be region names or global.", "invalid_config");
    }
    this.authConfig = readVertexAuthConfig();
  }

  private async authHeaders(url: string, signal: AbortSignal): Promise<Headers> {
    try {
      this.auth ??= createVertexAuth(this.project, this.authConfig);
      const authHeaders = await untilAborted(this.auth.then(auth => auth.getRequestHeaders(url)), signal);
      const headers = new Headers();
      authHeaders.forEach((value, key) => headers.set(key, value));
      if (!headers.get("authorization")) throw new Error();
      return headers;
    } catch {
      if (signal.aborted) throw new VertexRequestError("Request timed out or cancelled.", "request_cancelled");
      throw new VertexRequestError(
        "OAuth authentication unavailable. Configure ADC, Vercel workload identity federation, or VERTEX_SERVICE_ACCOUNT_JSON with access to the Cloud project.",
        "auth_unavailable",
      );
    }
  }

  protected async request(path: string, body: Record<string, unknown>, callerSignal?: AbortSignal): Promise<Response> {
    const match = /^models\/([a-zA-Z0-9._-]+):(generateContent|streamGenerateContent)(\?alt=sse)?$/.exec(path);
    if (!match) throw new VertexRequestError("Unsupported generation operation.", "invalid_operation");
    return this.cloudRequest(match[1], match[2], body, this.location, 45_000, callerSignal, Boolean(match[3]));
  }

  private async cloudRequest(model: string, operation: string, body: Record<string, unknown>, location: string,
    timeout: number, callerSignal?: AbortSignal, streaming = false): Promise<Response> {
    const signal = AbortSignal.any([AbortSignal.timeout(timeout), ...(callerSignal ? [callerSignal] : [])]);
    const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
    const url = `https://${host}/v1/projects/${encodeURIComponent(this.project)}/locations/${encodeURIComponent(location)}` +
      `/publishers/google/models/${encodeURIComponent(model)}:${operation}${streaming ? "?alt=sse" : ""}`;
    const headers = await this.authHeaders(url, signal);
    signal.throwIfAborted();
    headers.set("Content-Type", "application/json");
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST", signal,
        headers,
        body: JSON.stringify(body),
      });
    } catch {
      throw new VertexRequestError("Network request failed or timed out.", "network_error", true);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const hint = response.status === 403 ? " Check the Agent Platform API, IAM permissions and project billing." : "";
      throw new VertexRequestError(`Request failed with HTTP ${response.status}.${hint}`, "http_error",
        retryableStatus(response.status), response.status, retryAfterMs(response.headers.get("Retry-After")));
    }
    return response;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const response = await this.cloudRequest(EMBEDDING_MODEL, "predict", {
      instances: [{ content: text }],
      parameters: { outputDimensionality: EMBEDDING_DIMENSIONS, autoTruncate: false },
    }, this.embeddingLocation, 10_000);
    let data;
    try { data = await response.json(); }
    catch { throw new VertexRequestError("Invalid embedding response.", "invalid_embedding"); }
    const values = data?.predictions?.[0]?.embeddings?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS ||
      !values.every(value => typeof value === "number" && Number.isFinite(value)))
      throw new VertexRequestError("Embedding response must contain 768 finite values from gemini-embedding-001.", "invalid_embedding");
    return values;
  }
}
