import type { AIProvider } from "./types";
import { readStreamEvents } from "../stream-events";

type GeminiContent = {
  error?: unknown;
  promptFeedback?: { blockReason?: string };
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
};
function responseText(data: GeminiContent): string {
  if (data.error) throw new Error("GeminiProvider: Generation failed.");
  if (data.promptFeedback?.blockReason) throw new Error("GeminiProvider: Response blocked.");
  const finishReason = data.candidates?.[0]?.finishReason;
  if (finishReason && finishReason !== "STOP" && finishReason !== "FINISH_REASON_UNSPECIFIED")
    throw new Error("GeminiProvider: Response incomplete or blocked.");
  return (
    data.candidates?.[0]?.content?.parts
      ?.filter((part) => !part.thought)
      .map((part) => part.text || "")
      .join("") || ""
  );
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

  constructor() {
    this.model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    this.embedModel = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
    this.embedDimensions = parseInt(
      process.env.GEMINI_EMBED_DIMENSIONS || "768",
      10,
    );
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<string> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await this.geminiRequest(
      `models/${this.model}:generateContent`,
      body,
    );
    const data = await res.json();
    const text = responseText(data);
    if (!text.trim())
      throw new Error("GeminiProvider: No text returned by the model.");
    return text;
  }

  async generateTextStream(
    prompt: string,
    systemPrompt?: string,
  ): Promise<AsyncIterable<{ text: () => string }>> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await this.geminiRequest(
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
  ): Promise<T> {
    void schema;

    let text = await this.generateText(prompt, systemPrompt);
    // Strip markdown code fences if present
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) text = fenceMatch[1];

    const jsonMatch = text.match(/[\[{][\s\S]*[\]}]/);
    if (!jsonMatch) {
      throw new Error(
        "GeminiProvider: Failed to extract JSON from model response. " +
          "The model returned text that does not contain a valid JSON structure.",
      );
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `GeminiProvider: Malformed JSON in model response — ${message}`,
      );
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const body = {
      model: `models/${this.embedModel}`,
      content: { parts: [{ text }] },
      outputDimensionality: this.embedDimensions,
    };

    const res = await this.geminiRequest(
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

  private async geminiRequest(
    path: string,
    body: Record<string, unknown>,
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
        signal: AbortSignal.timeout(
          path.includes(":embedContent") ? 10_000 : 45_000,
        ),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `GeminiProvider: Network error calling ${path} — ${message}`,
      );
    }

    if (!res.ok) {
      let errorBody = "";
      try {
        errorBody = await res.text();
      } catch {
        // ignore
      }
      throw new Error(
        `GeminiProvider request failed: ${res.status} ${res.statusText}` +
          (errorBody ? ` — ${errorBody}` : ""),
      );
    }

    return res;
  }
}
