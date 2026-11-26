import type { AIProvider, AIRequestOptions } from "./types";
import { parseModelJSON } from "../math-json";
import { readStreamEvents } from "../stream-events";

const OLLAMA_BASE = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL = process.env.OLLAMA_MODEL || "gpt-oss:20b";
const EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

/**
 * Wrap a fetch call to Ollama with connection-error handling.
 * Converts opaque "fetch failed" / ECONNREFUSED errors into
 * actionable messages that tell the operator what to do.
 */
async function ollamaFetch(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: AbortSignal.any([
        AbortSignal.timeout(url.endsWith("/api/embeddings") ? 10_000 : 45_000),
        ...(init.signal ? [init.signal] : []),
      ]),
    });
  } catch (err: unknown) {
    // TypeError: fetch failed — connection refused, DNS failure, etc.
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `OllamaProvider: Cannot connect to Ollama at ${OLLAMA_BASE}. ` +
        `Ensure Ollama is running or configure a different AI_PROVIDER. ` +
        `(${message})`,
    );
  }

  if (!res.ok) {
    let body = "";
    try {
      body = await res.text();
    } catch {
      // ignore read errors
    }
    throw new Error(
      `OllamaProvider request failed: ${res.status} ${res.statusText}` +
        (body ? ` — ${body}` : ""),
    );
  }

  return res;
}

/**
 * OllamaProvider — AIProvider implementation backed by a local Ollama instance.
 *
 * Reads config from environment variables:
 *   OLLAMA_URL        (default: http://localhost:11434)
 *   OLLAMA_MODEL      (default: gpt-oss:20b)
 *   OLLAMA_EMBED_MODEL (default: nomic-embed-text)
 */
export class OllamaProvider implements AIProvider {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly embedModel: string;

  constructor() {
    this.baseUrl = OLLAMA_BASE;
    this.model = MODEL;
    this.embedModel = EMBED_MODEL;
  }

  async generateText(prompt: string, systemPrompt?: string, options?: AIRequestOptions): Promise<string> {
    const messages: { role: string; content: string }[] = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({ role: "user", content: prompt });

    const res = await ollamaFetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, messages, stream: false }),
      signal: options?.signal,
    });

    const data = await res.json();
    return data.message?.content || "";
  }

  async generateTextStream(
    prompt: string,
    systemPrompt?: string,
  ): Promise<AsyncIterable<{ text: () => string }>> {
    const messages: { role: string; content: string }[] = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({ role: "user", content: prompt });

    const res = await ollamaFetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, messages, stream: true }),
    });

    if (!res.body) throw new Error("OllamaProvider: Missing response stream.");
    const responseBody = res.body;
    const adaptedStream = (async function* () {
      let receivedText = false;
      let completed = false;
      for await (const event of readStreamEvents<{
        message?: { content?: string };
        error?: string;
        done?: boolean;
      }>(responseBody, "ndjson")) {
        if (event.error) throw new Error("OllamaProvider: Generation failed.");
        if (event.done === true) completed = true;
        const content = event.message?.content;
        if (content) {
          receivedText = true;
          yield { text: () => content };
        }
      }
      if (!receivedText)
        throw new Error("OllamaProvider: No text returned by the model.");
      if (!completed) throw new Error("OllamaProvider: Response stream incomplete.");
    })();

    return adaptedStream;
  }

  /** Generate schema-constrained JSON using Ollama's native format parameter. */
  async generateJSON<T>(
    prompt: string,
    schema: Record<string, unknown>,
    systemPrompt?: string,
    options?: AIRequestOptions,
  ): Promise<T> {
    const messages: { role: string; content: string }[] = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({ role: "user", content: prompt });
    const res = await ollamaFetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, messages, stream: false, format: schema }),
      signal: options?.signal,
    });
    const data = await res.json();
    if (data.error || data.done === false || (data.done_reason && data.done_reason !== "stop"))
      throw new Error("OllamaProvider: Response incomplete or failed.");
    try {
      return parseModelJSON<T>(data.message?.content);
    } catch {
      throw new Error("OllamaProvider: Malformed JSON in model response.");
    }
  }

  /**
   * Generate an embedding vector using the configured embedding model.
   *
   * Throws on failure — no fallback. Callers must handle errors.
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const res = await ollamaFetch(`${this.baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.embedModel, prompt: text }),
    });

    const data = await res.json();
    if (!data.embedding) {
      throw new Error(
        "OllamaProvider: Embedding response missing 'embedding' field. " +
          "The model may not support embeddings or returned an unexpected format.",
      );
    }

    return data.embedding;
  }
}
