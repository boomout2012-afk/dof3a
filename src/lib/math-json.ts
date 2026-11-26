// Single JSON escapes such as \frac and \text become form-feed/tab characters.
// Only restore the observed commands inside explicit math, never ordinary prose.
// Fence closers may be longer than their opener; unclosed fences extend to EOF.
// Inline code requires matching backtick runs, and may contain line breaks.
const MATH_OR_CODE = /^ {0,3}(`{3,})[^`\n]*(?:\n|$)[\s\S]*?(?:^ {0,3}\1`*[ \t]*(?=\r?$)|(?![\s\S]))|^ {0,3}(~{3,})[^\n]*(?:\n|$)[\s\S]*?(?:^ {0,3}\2~*[ \t]*(?=\r?$)|(?![\s\S]))|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\3(?!`)|(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$|(?<!\\)\$(?!\$)(?:\\[\s\S]|[^\\$])*?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/gm;

export function restoreMathControlEscapes(text: string): string {
  return text.replace(MATH_OR_CODE, (span, backtickFence, tildeFence, inlineCode) => {
    if (backtickFence || tildeFence || inlineCode) return span;
    return span
      .replaceAll("\f", (control, offset, value) =>
        /^rac\s*\{/.test(value.slice(offset + 1)) ? "\\f" : control)
      .replaceAll("\t", (control, offset, value) =>
        /^(?:ext\s*\{|imes(?![A-Za-z]))/.test(value.slice(offset + 1)) ? "\\t" : control);
  });
}

/** Keep JSON validation strict; repair recognized math escapes in string values only. */
export function parseModelJSON<T>(text: string): T {
  return JSON.parse(text, (_key, value) =>
    typeof value === "string" ? restoreMathControlEscapes(value) : value) as T;
}
