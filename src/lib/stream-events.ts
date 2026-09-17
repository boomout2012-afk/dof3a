/** Decode SSE JSON across arbitrary network/UTF-8 boundaries. */
export async function* readStreamEvents<T>(
  body: ReadableStream<Uint8Array>,
  format: "sse" | "ndjson" = "sse",
): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  function parse(line: string): T | undefined {
    if (format === "sse" && !line.startsWith("data:")) return;
    const value = (format === "sse" ? line.slice(5) : line).trim();
    if (!value || value === "[DONE]") return;
    return JSON.parse(value) as T;
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const event = parse(line);
        if (event !== undefined) yield event;
      }
      if (done) {
        finished = true;
        const event = parse(buffer);
        if (event !== undefined) yield event;
        break;
      }
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
