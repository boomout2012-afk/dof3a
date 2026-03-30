import { describe, it, expect, beforeEach, vi } from "vitest";
import type { AIProvider } from "@/lib/ai/types";
import { OllamaProvider } from "@/lib/ai/ollama";
import { GeminiProvider } from "@/lib/ai/gemini";
import { getProvider, _resetProvider } from "@/lib/ai/index";

describe("AIProvider interface", () => {
  it("OllamaProvider structurally implements AIProvider", () => {
    const provider: AIProvider = new OllamaProvider();

    // All four methods exist and are functions
    expect(typeof provider.generateText).toBe("function");
    expect(typeof provider.generateTextStream).toBe("function");
    expect(typeof provider.generateJSON).toBe("function");
    expect(typeof provider.generateEmbedding).toBe("function");
  });
});

describe("getProvider() factory", () => {
  beforeEach(() => {
    _resetProvider();
    // Clean the env var before each test
    delete process.env.AI_PROVIDER;
  });

  it("returns a provider instance with default config", () => {
    const provider = getProvider();
    expect(provider).toBeDefined();
    expect(provider).toBeInstanceOf(GeminiProvider);
  });

  it("returns the same singleton instance on repeated calls", () => {
    const first = getProvider();
    const second = getProvider();
    expect(first).toBe(second);
  });

  it("returns OllamaProvider when AI_PROVIDER is explicitly 'ollama'", () => {
    process.env.AI_PROVIDER = "ollama";
    const provider = getProvider();
    expect(provider).toBeInstanceOf(OllamaProvider);
  });

  it("throws on unknown AI_PROVIDER value", () => {
    process.env.AI_PROVIDER = "nonexistent-provider";
    expect(() => getProvider()).toThrowError(/Unknown AI_PROVIDER/);
  });
});

describe("OllamaProvider.generateEmbedding — no Math.sin fallback", () => {
  it("throws on fetch failure instead of returning fake embeddings", async () => {
    // Mock fetch to simulate a network error
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Connection refused"));

    const provider = new OllamaProvider();

    await expect(provider.generateEmbedding("test text")).rejects.toThrow(
      "Connection refused"
    );

    globalThis.fetch = originalFetch;
  });

  it("throws when Ollama returns non-ok status", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    });

    const provider = new OllamaProvider();

    await expect(provider.generateEmbedding("test text")).rejects.toThrow(
      /OllamaProvider request failed: 500/
    );

    globalThis.fetch = originalFetch;
  });

  it("throws when response is missing embedding field", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ someOtherField: "not an embedding" }),
    });

    const provider = new OllamaProvider();

    await expect(provider.generateEmbedding("test text")).rejects.toThrow(
      /response missing 'embedding' field/
    );

    globalThis.fetch = originalFetch;
  });

  it("does NOT produce a 768-length array on failure (Math.sin removed)", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Connection refused"));

    const provider = new OllamaProvider();

    // The old code would catch the error and return a fake 768-length array.
    // The new code must throw instead.
    let result: number[] | undefined;
    try {
      result = await provider.generateEmbedding("test");
    } catch {
      // Expected — this is correct behavior
    }

    expect(result).toBeUndefined();

    globalThis.fetch = originalFetch;
  });
});

describe("OllamaProvider.generateText", () => {
  it("throws on non-ok HTTP response", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
    });

    const provider = new OllamaProvider();

    await expect(provider.generateText("hello")).rejects.toThrow(
      /OllamaProvider request failed: 503/
    );

    globalThis.fetch = originalFetch;
  });
});

describe("OllamaProvider.generateJSON", () => {
  it("extracts JSON from model text response", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        message: {
          content: 'Here is the result: {"name": "test", "score": 42} done.',
        },
      }),
    });

    const provider = new OllamaProvider();
    const result = await provider.generateJSON<{ name: string; score: number }>(
      "give me json",
      { type: "object" }
    );

    expect(result).toEqual({ name: "test", score: 42 });

    globalThis.fetch = originalFetch;
  });

  it("throws when no JSON found in response", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        message: { content: "No JSON here, just plain text." },
      }),
    });

    const provider = new OllamaProvider();

    await expect(
      provider.generateJSON("give me json", { type: "object" })
    ).rejects.toThrow(/Failed to extract JSON/);

    globalThis.fetch = originalFetch;
  });
});
