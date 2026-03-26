import type { AIProvider } from "./types";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "GeminiProvider: GEMINI_API_KEY is not set. " +
        "Get one from https://aistudio.google.com/apikey"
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
      10
    );
  }

  async generateText(
    prompt: string,
    systemPrompt?: string
  ): Promise<string> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await this.geminiRequest(
      `models/${this.model}:generateContent`,
      body
    );
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }

  async generateTextStream(
    prompt: string,
    systemPrompt?: string
  ): Promise<AsyncIterable<{ text: () => string }>> {
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await this.geminiRequest(
      `models/${this.model}:streamGenerateContent?alt=sse`,
      body
    );

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    const adaptedStream = (async function* () {
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;
          try {
            const json = JSON.parse(jsonStr);
            const content =
              json.candidates?.[0]?.content?.parts?.[0]?.text || "";
            if (content) yield { text: () => content };
          } catch {
            // Skip malformed SSE lines
          }
        }
      }
    })();

    return adaptedStream;
  }

  async generateJSON<T>(
    prompt: string,
    schema: Record<string, unknown>,
    systemPrompt?: string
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
          "The model returned text that does not contain a valid JSON structure."
      );
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `GeminiProvider: Malformed JSON in model response — ${message}`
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
      body
    );
    const data = await res.json();
    const values = data.embedding?.values;
    if (!values || !Array.isArray(values)) {
      throw new Error(
        "GeminiProvider: Embedding response missing 'embedding.values'. " +
          "Check that the model supports embeddings."
      );
    }
    return values;
  }

  private async geminiRequest(
    path: string,
    body: Record<string, unknown>
  ): Promise<Response> {
    const apiKey = getApiKey();
    const url = `${GEMINI_BASE}/${path}${path.includes("?") ? "&" : "?"}key=${apiKey}`;

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `GeminiProvider: Network error calling ${path} — ${message}`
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
          (errorBody ? ` — ${errorBody}` : "")
      );
    }

    return res;
  }
}
