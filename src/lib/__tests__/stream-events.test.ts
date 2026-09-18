import { describe, expect, it } from "vitest";
import { readStreamEvents } from "../stream-events";

function stream(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size)
        controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
}

describe("chat event transport", () => {
  it.each(["\n", "\r\n", "\r"])("joins SSE data lines within an event with newline %j", async (newline) => {
    const source = [": keepalive", "event: message", 'data: {"type": "text",', 'data: "text": "Hello"}', "", 'data: {"type":"done"}', "", ""].join(newline);
    const result = [];
    for await (const event of readStreamEvents(stream(source, 1))) result.push(event);
    expect(result).toEqual([{ type: "text", text: "Hello" }, { type: "done" }]);
  });
  it("preserves split NDJSON from the local AI provider", async () => {
    const events = [{ message: { content: "مرحبا" } }, { done: true }];
    const result = [];
    for await (const event of readStreamEvents(
      stream(events.map((e) => JSON.stringify(e)).join("\n"), 1),
      "ndjson",
    ))
      result.push(event);
    expect(result).toEqual(events);
  });
  it.each([1, 2, 7, 1000])(
    "preserves Arabic and JSON across %i-byte packets",
    async (size) => {
      const events = [
        { type: "text", text: "مرحباً بك في دفعة 🌟" },
        { type: "done" },
      ];
      const result = [];
      for await (const event of readStreamEvents(
        stream(
          events.map((e) => `data: ${JSON.stringify(e)}`).join("\r\n\r\n"),
          size,
        ),
      ))
        result.push(event);
      expect(result).toEqual(events);
    },
  );
  it("surfaces corrupted replies instead of silently dropping text", async () => {
    const collect = async () => {
      for await (const event of readStreamEvents(stream("data: {broken}", 1)))
        void event;
    };
    await expect(collect()).rejects.toThrow();
  });
  it("cancels the reader when a consumer stops early", async () => {
    let cancelled = false;
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode('data: {"type":"text"}\n\n'),
        );
      },
      cancel() {
        cancelled = true;
      },
    });
    for await (const event of readStreamEvents(source)) {
      void event;
      break;
    }
    expect(cancelled).toBe(true);
    expect(source.locked).toBe(false);
  });
});
