import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "../gemini";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Gemini response resilience", () => {
  it("uses bounded requests and preserves multiple text parts", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                { text: "internal", thought: true },
                { text: "مرحبا " },
                { text: "دفعة" },
              ],
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await new GeminiProvider().generateText("Hello")).toBe("مرحبا دفعة");
    expect(fetch.mock.calls[0][0]).not.toContain("synthetic-key");
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(fetch.mock.calls[0][1].headers["x-goog-api-key"]).toBe(
      "synthetic-key",
    );
  });
  it("reports blocked/empty answers as errors", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ candidates: [] })),
    );
    await expect(new GeminiProvider().generateText("Hello")).rejects.toThrow(
      "No text",
    );
  });
  it("retains the final streaming event without a newline", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            'data: {"candidates":[{"content":{"parts":[{"text":"Complete"},{"text":" answer"}]}}]}',
          ),
        ),
    );
    const stream = await new GeminiProvider().generateTextStream("Hello");
    let output = "";
    for await (const chunk of stream) output += chunk.text();
    expect(output).toBe("Complete answer");
  });
});
