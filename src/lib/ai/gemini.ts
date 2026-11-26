import type { AIProvider, AIRequestOptions } from "./types";
import { readStreamEvents } from "../stream-events";
import { GeminiRequestError, retryableStatus, retryAfterMs, waitForRetry } from "./gemini-errors";
import { parseModelJSON } from "../math-json";

type GeminiContent = {
  error?: { code?: number };
  promptFeedback?: { blockReason?: string };
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
};
function responseText(data: GeminiContent): string {
  if (!data || typeof data !== "object" || (data.candidates !== undefined && !Array.isArray(data.candidates)))
    throw new GeminiRequestError("Invalid response body.", "invalid_response", true);
  if (data.error) throw new GeminiRequestError("Generation failed.", "provider_error", retryableStatus(data.error.code || 0), data.error.code);
  if (data.promptFeedback?.blockReason) throw new GeminiRequestError("Response blocked.", "prompt_blocked");
  const finishReason = data.candidates?.[0]?.finishReason;
  if (finishReason && finishReason !== "STOP" && finishReason !== "FINISH_REASON_UNSPECIFIED")
    throw new GeminiRequestError("Response incomplete or blocked.",
      finishReason === "MAX_TOKENS" ? "output_limit" : "unsuccessful_finish",
      finishReason === "OTHER" || finishReason === "MALFORMED_RESPONSE");
  const parts = data.candidates?.[0]?.content?.parts;
  if (parts !== undefined && (!Array.isArray(parts) || parts.some(part =>
    !part || typeof part !== "object" || (part.text !== undefined && typeof part.text !== "string"))))
    throw new GeminiRequestError("Invalid response body.", "invalid_response", true);
  return parts?.filter(part => !part.thought).map(part => part.text || "").join("") || "";
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "GeminiProvider: GEMINI_API_KEY is not set. " +
        "Get one from https://aistudio.google.com/apikey",
    );
  }
  return key;
}

/**
 * GeminiProvider — AIProvider implementation backed by Google's Gemini API.
 *
 * Uses the REST API directly (no SDK dependency).
 *
 * Reads config from environment variables:
 *   GEMINI_API_KEY           (required)
 *   GEMINI_MODEL             (default: gemini-2.5-flash)
 *   GEMINI_EMBED_MODEL       (default: gemini-embedding-001)
 *   GEMINI_EMBED_DIMENSIONS  (default: 768 — matches existing pgvector column)
 */
export class GeminiProvider implements AIProvider {
  private readonly model: string;
  private readonly embedModel: string;
  private readonly embedDimensions: number;
  private readonly generationConfig?: Record<string, unknown>;

  constructor(options?: { model?: string; generationConfig?: Record<string, unknown> }) {
    this.model = options?.model ?? (process.env.GEMINI_MODEL || "gemini-2.5-flash");
    this.generationConfig = options?.generationConfig;
    this.embedModel = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
    this.embedDimensions = parseInt(
      process.env.GEMINI_EMBED_DIMENSIONS || "768",
      10,
    );
  }

  async generateText(prompt: string, systemPrompt?: string, options?: AIRequestOptions): Promise<string> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(this.generationConfig ? { generationConfig: this.generationConfig } : {}),
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    return this.generateContent(body, (text) => text, options);
  }

  async generateTextStream(
    prompt: string,
    systemPrompt?: string,
  ): Promise<AsyncIterable<{ text: () => string }>> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(this.generationConfig ? { generationConfig: this.generationConfig } : {}),
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await this.request(
      `models/${this.model}:streamGenerateContent?alt=sse`,
      body,
    );

    if (!res.body) throw new Error("GeminiProvider: Missing response stream.");
    const responseBody = res.body;
    const adaptedStream = (async function* () {
      let receivedText = false;
      let completed = false;
      for await (const event of readStreamEvents<GeminiContent>(responseBody)) {
        const content = responseText(event);
        if (event.candidates?.[0]?.finishReason === "STOP") completed = true;
        if (content) {
          receivedText = true;
          yield { text: () => content };
        }
      }
      if (!receivedText)
        throw new Error("GeminiProvider: No text returned by the model.");
      if (!completed) throw new Error("GeminiProvider: Response stream incomplete.");
    })();

    return adaptedStream;
  }

  async generateJSON<T>(
    prompt: string,
    schema: Record<string, unknown>,
    systemPrompt?: string,
    options?: AIRequestOptions,
  ): Promise<T> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { ...this.generationConfig, responseMimeType: "application/json", responseJsonSchema: schema },
    };
    if (systemPrompt) body.systemInstruction = { parts: [{ text: systemPrompt }] };
    return this.generateContent(body, (text) => {
      try {
        return parseModelJSON<T>(text);
      } catch {
        throw new GeminiRequestError("Malformed JSON in model response.", "invalid_json", true);
      }
    }, options);
  }

  /** Retry only generation itself: allowance and persistence stay outside this loop. */
  private async generateContent<T>(
    body: Record<string, unknown>,
    parse: (text: string) => T,
    options?: AIRequestOptions,
  ): Promise<T> {
    const deadline = Date.now() + 90_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    const signal = options?.signal
      ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          signal.throwIfAborted();
          const res = await this.request(`models/${this.model}:generateContent`, body, signal);
          let data: GeminiContent;
          try {
            data = await res.json();
          } catch {
            throw new GeminiRequestError("Invalid or interrupted response body.", "invalid_response", true);
          }
          if (!data || typeof data !== "object")
            throw new GeminiRequestError("Invalid response body.", "invalid_response", true);
          const text = responseText(data);
          if (!text.trim()) throw new GeminiRequestError("No text returned by the model.", "empty_response", true);
          const result = parse(text);
          if (attempt > 1) console.info("[ai/gemini] recovered", { attempts: attempt });
          return result;
        } catch (error) {
          if (signal.aborted) throw new GeminiRequestError("Request timed out or cancelled.", "request_cancelled");
          if (!(error instanceof GeminiRequestError) || !error.retryable || attempt >= 3) throw error;
          const delay = Math.max(500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250), error.retryAfterMs);
          if (Date.now() + delay >= deadline) throw error;
          console.warn("[ai/gemini] retry", { attempt, code: error.code, status: error.status, delayMs: delay });
          await waitForRetry(delay, signal);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const body = {
      model: `models/${this.embedModel}`,
      content: { parts: [{ text }] },
      outputDimensionality: this.embedDimensions,
    };

    const res = await this.request(
      `models/${this.embedModel}:embedContent`,
      body,
    );
    const data = await res.json();
    const values = data.embedding?.values;
    if (!values || !Array.isArray(values)) {
      throw new Error(
        "GeminiProvider: Embedding response missing 'embedding.values'. " +
          "Check that the model supports embeddings.",
      );
    }
    return values;
  }

  protected async request(
    path: string,
    body: Record<string, unknown>,
    callerSignal?: AbortSignal,
  ): Promise<Response> {
    const apiKey = getApiKey();
    const url = `${GEMINI_BASE}/${path}`;

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.any([
          AbortSignal.timeout(path.includes(":embedContent") ? 10_000 : 45_000),
          ...(callerSignal ? [callerSignal] : []),
        ]),
      });
    } catch {
      throw new GeminiRequestError("Network request failed or timed out.", "network_error", true);
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new GeminiRequestError(`Request failed with HTTP ${res.status}.`, "http_error",
        retryableStatus(res.status), res.status, retryAfterMs(res.headers.get("Retry-After")));
    }

    return res;
  }
}
