import { afterEach, describe, expect, it, vi } from "vitest";
import { OllamaProvider } from "../ollama";

afterEach(() => vi.unstubAllGlobals());

async function generate(events: Record<string, unknown>[]) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(events.map(event => JSON.stringify(event)).join("\n"))));
  const stream = await new OllamaProvider().generateTextStream("Hello");
  let text = "";
  for await (const chunk of stream) text += chunk.text();
  return text;
}

describe("Ollama stream completion", () => {
  it("keeps the final chunk without a trailing newline", async () => {
    await expect(generate([{ message: { content: "Hello " }, done: false }, { message: { content: "world" }, done: true }])).resolves.toBe("Hello world");
  });
  it("does not treat a prematurely closed stream as completed", async () => {
    await expect(generate([{ message: { content: "Partial answer" }, done: false }])).rejects.toThrow("incomplete");
  });
  it("reports provider failure after partial text", async () => {
    await expect(generate([{ message: { content: "Partial answer" }, done: false }, { error: "generation failed" }])).rejects.toThrow("Generation failed");
  });
});
