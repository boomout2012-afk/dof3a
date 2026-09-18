import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "../gemini";
import { OllamaProvider } from "../ollama";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const schema = { type: "array", items: { type: "object", properties: { question: { type: "string" } }, required: ["question"] } };
const result = [{ question: String.raw`Evaluate \(\frac{1}{2}\).` }];

describe("provider-constrained JSON generation", () => {
  it("asks Gemini for schema-constrained JSON and preserves escaped math", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    const fetch = vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(result) }] } }] }));
    vi.stubGlobal("fetch", fetch);
    expect(await new GeminiProvider().generateJSON("Create a quiz", schema, "System instruction")).toEqual(result);
    const request = JSON.parse(fetch.mock.calls[0][1].body);
    expect(request.generationConfig).toEqual({ responseMimeType: "application/json", responseJsonSchema: schema });
    expect(request.systemInstruction).toEqual({ parts: [{ text: "System instruction" }] });
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("asks Ollama for the same JSON schema without a second request", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ message: { content: JSON.stringify(result) }, done: true }));
    vi.stubGlobal("fetch", fetch);
    expect(await new OllamaProvider().generateJSON("Create a quiz", schema, "System instruction")).toEqual(result);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ format: schema, stream: false, messages: [{ role: "system", content: "System instruction" }, { role: "user", content: "Create a quiz" }] });
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("does not repair malformed model math into silently changed quiz content", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: String.raw`[{"question":"\dfrac{1}{2}"}]` }] } }] })));
    await expect(new GeminiProvider().generateJSON("Create a quiz", schema)).rejects.toThrow("Malformed JSON");
  });
  it("rejects truncated Gemini JSON even if its partial value can be parsed", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "[]" }] } }] })));
    await expect(new GeminiProvider().generateJSON("Create a quiz", schema)).rejects.toThrow("incomplete");
  });
  it("rejects truncated Ollama JSON even if its partial value can be parsed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: { content: "[]" }, done: true, done_reason: "length" })));
    await expect(new OllamaProvider().generateJSON("Create a quiz", schema)).rejects.toThrow("incomplete");
  });
});
