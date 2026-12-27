/**
 * Short preview of a textbook excerpt for the sources card.
 *
 * Never cuts inside a $…$ or $$…$$ formula: a half formula shows up as raw
 * LaTeX. Also repairs older stored previews that were cut mid-formula.
 */
const MATH_SPAN = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g;

function dropUnclosedMath(text: string): string {
  let lastEnd = 0;
  for (const match of text.matchAll(MATH_SPAN)) lastEnd = (match.index ?? 0) + match[0].length;
  const stray = text.indexOf("$", lastEnd);
  return stray === -1 ? text : text.slice(0, stray).trimEnd();
}

export function sourceExcerpt(content: string, max = 220): string {
  const collapsed = content.replace(/\s+/g, " ").trim();
  const wasCut = /(\.\.\.|…)$/.test(collapsed);
  const text = collapsed.replace(/(\.\.\.|…)$/, "").trimEnd();

  if (text.length <= max) {
    const repaired = dropUnclosedMath(text);
    return repaired.length < text.length || wasCut ? `${repaired}…` : repaired;
  }

  let cut = max;
  for (const match of text.matchAll(MATH_SPAN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (start >= cut) break;
    if (cut < end) {
      cut = start;
      break;
    }
  }
  const space = text.lastIndexOf(" ", cut);
  if (space > max * 0.6) cut = space;
  return `${dropUnclosedMath(text.slice(0, cut).trimEnd())}…`;
}
