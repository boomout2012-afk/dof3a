/** Decode SSE JSON across arbitrary network/UTF-8 boundaries. */
export async function* readStreamEvents<T>(
  body: ReadableStream<Uint8Array>,
  format: "sse" | "ndjson" = "sse",
): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  let dataLines: string[] = [];
  function parse(line: string): T | undefined {
    let value: string;
    if (format === "sse") {
      if (line !== "") {
        if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
        return;
      }
      value = dataLines.join("\n").trim();
      dataLines = [];
    } else value = line.trim();
    if (!value || value === "[DONE]") return;
    return JSON.parse(value) as T;
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      // Hold a trailing CR until the next packet so split CRLF is one newline.
      let newline: RegExpExecArray | null;
      while ((newline = /\r\n|\r|\n/.exec(buffer))) {
        if (!done && newline[0] === "\r" && newline.index === buffer.length - 1) break;
        const event = parse(buffer.slice(0, newline.index));
        buffer = buffer.slice(newline.index + newline[0].length);
        if (event !== undefined) yield event;
      }
      if (done) {
        finished = true;
        const event = parse(buffer);
        if (event !== undefined) yield event;
        // Preserve the existing tolerance for a final JSON event without a
        // trailing blank line; provider adapters still require completion.
        if (format === "sse") {
          const finalEvent = parse("");
          if (finalEvent !== undefined) yield finalEvent;
        }
        break;
      }
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
