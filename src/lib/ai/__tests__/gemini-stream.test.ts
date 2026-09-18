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
      vi.fn().mockImplementation(async () => Response.json({ candidates: [] })),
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
            'data: {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"Complete"},{"text":" answer"}]}}]}',
          ),
        ),
    );
    const stream = await new GeminiProvider().generateTextStream("Hello");
    let output = "";
    for await (const chunk of stream) output += chunk.text();
    expect(output).toBe("Complete answer");
  });
  it.each([
    { error: { code: 503, message: "Provider internal detail" } },
    { candidates: [{ finishReason: "SAFETY" }] },
    { candidates: [{ finishReason: "MAX_TOKENS" }] },
    { promptFeedback: { blockReason: "SAFETY" } },
  ])("rejects unsuccessful terminal events after partial text: %j", async (terminal) => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    const first = { candidates: [{ content: { parts: [{ text: "Partial" }] } }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`data: ${JSON.stringify(first)}\n\ndata: ${JSON.stringify(terminal)}\n\n`)));
    const stream = await new GeminiProvider().generateTextStream("Hello");
    const consume = async () => { for await (const chunk of stream) void chunk; };
    await expect(consume()).rejects.toThrow(/Generation failed|blocked|incomplete/);
  });
  it("rejects a stream ending without the model's completion marker", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('data: {"candidates":[{"content":{"parts":[{"text":"Partial"}]}}]}\n\n')));
    const stream = await new GeminiProvider().generateTextStream("Hello");
    const consume = async () => { for await (const chunk of stream) void chunk; };
    await expect(consume()).rejects.toThrow("incomplete");
  });
  it("rejects a truncated non-streaming response before grading can use its partial text", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"score":1}' }] } }] })));
    await expect(new GeminiProvider().generateText("Grade this answer")).rejects.toThrow("incomplete");
  });
  it("allows an unspecified intermediate finish reason followed by STOP", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    const events = [
      { candidates: [{ finishReason: "FINISH_REASON_UNSPECIFIED", content: { parts: [{ text: "Complete answer" }] } }] },
      { candidates: [{ finishReason: "STOP" }] },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""))));
    const stream = await new GeminiProvider().generateTextStream("Hello");
    let output = "";
    for await (const chunk of stream) output += chunk.text();
    expect(output).toBe("Complete answer");
  });
});
