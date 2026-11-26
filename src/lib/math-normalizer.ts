import { restoreMathControlEscapes } from "./math-json";

/**
 * Root solution for normalizing LaTeX from inconsistent LLM output.
 *
 * Strategy:
 * 1. Preserve existing proper $...$ and $$...$$ delimiters
 * 2. Handle \[...\] and \(...\) delimiters
 * 3. Join $\n...\n$ blocks (model puts $ on own lines)
 * 4. Detect bare LaTeX lines and wrap them
 * 5. Handle inline LaTeX mixed with Arabic text
 * 6. Handle blockquote (>) prefixed math lines
 */

// Matches LaTeX commands
const LATEX_CMD = /\\(?:frac|sqrt|boxed|text|quad|pm|times|cdot|sum|prod|int|left|right|Delta|delta|alpha|beta|gamma|theta|pi|sigma|omega|infty|leq|geq|neq|approx|rightarrow|Rightarrow|xrightarrow|overline|underline|hat|vec|bar|dot|ddot|begin|end|limits|displaystyle|operatorname)/;

// Arabic character detection
const HAS_ARABIC = /[\u0600-\u06FF]/;

// Check if a line already has properly balanced $...$ or $$...$$ wrapping
function hasProperDelimiters(line: string): boolean {
  // Count $ signs not escaped
  const matches = line.match(/(?<![\\])\$/g);
  if (!matches) return false;
  // If we have an even number of $ signs >= 2, delimiters are likely proper
  return matches.length >= 2 && matches.length % 2 === 0;
}

export function normalizeMath(text: string): string {
  // Phase 1: Handle \[...\] and \(...\) - unambiguous delimiters
  let result = restoreMathControlEscapes(text);
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => `\n$$${math.trim()}$$\n`);
  result = result.replace(/\\\(([\s\S]*?)\\\)/g, (_, math) => `$${math}$`);

  // Phase 2: Join "$\n...\n$" blocks into "$$...$$"
  // The model often puts $ on its own line with math content on the next line(s)
  const lines = result.split('\n');
  const joined: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // Lone $ or $$ → collect math block
    if (trimmed === '$' || trimmed === '$$') {
      const mathLines: string[] = [];
      i++;
      while (i < lines.length) {
        const next = lines[i].trim();
        if (next === '$' || next === '$$') {
          i++;
          break;
        }
        mathLines.push(lines[i].trim());
        i++;
      }
      if (mathLines.length > 0) {
        joined.push(`$$${mathLines.join(' ')}$$`);
      }
      continue;
    }

    joined.push(lines[i]);
    i++;
  }

  // Phase 3: Process each line for bare LaTeX
  const processed = joined.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Already properly delimited - leave alone
    if (/^\$\$.+\$\$$/.test(trimmed)) return line;
    if (hasProperDelimiters(trimmed)) return line;

    // Strip blockquote prefix for analysis, add back later
    const blockquoteMatch = trimmed.match(/^(>+\s*)(.*)/);
    const prefix = blockquoteMatch ? blockquoteMatch[1] : '';
    const content = blockquoteMatch ? blockquoteMatch[2] : trimmed;

    // Skip markdown headings and list items without LaTeX
    if (/^#{1,6}\s/.test(content) && !LATEX_CMD.test(content)) return line;
    if (/^[-*]\s/.test(content) && !LATEX_CMD.test(content)) return line;

    // Line contains LaTeX commands
    if (LATEX_CMD.test(content)) {
      if (HAS_ARABIC.test(content)) {
        // Mixed Arabic + LaTeX: wrap LaTeX segments inline
        return prefix + wrapInlineLatex(content);
      } else {
        // Pure math line
        const clean = content.replace(/^\$+|\$+$/g, '').trim();
        return `${prefix}$$${clean}$$`;
      }
    }

    // Pure math-looking line (no Arabic, has operators)
    if (!HAS_ARABIC.test(content) && /[=<>]/.test(content) && /[a-zA-Z0-9_{}^]/.test(content) && content.length > 3) {
      const clean = content.replace(/^\$+|\$+$/g, '').trim();
      // Only if it really looks like math
      if (/[a-z]_|[a-z]\^|\d+[a-z]|[a-z]\d|[=<>]/.test(clean) && !/^[A-Z][a-z]+ /.test(clean)) {
        return `${prefix}$$${clean}$$`;
      }
    }

    return line;
  });

  return processed.join('\n');
}

/**
 * For lines that mix Arabic text with LaTeX commands,
 * find the LaTeX segments and wrap them in $...$.
 */
function wrapInlineLatex(line: string): string {
  // If line already has $...$ pairs, leave them and only wrap bare LaTeX
  if (hasProperDelimiters(line)) {
    // Check for any bare LaTeX outside of existing $...$
    // Split by existing $ delimiters and process undelimited parts
    const parts = line.split(/(\$[^$]+\$)/);
    return parts.map((part) => {
      if (part.startsWith('$') && part.endsWith('$')) return part; // Already wrapped
      if (LATEX_CMD.test(part)) {
        return part.replace(
          /((?:[a-zA-Z0-9_{}^()\[\]=+\-*/.,:\s]*\\[a-zA-Z]+(?:\{[^}]*\})*[a-zA-Z0-9_{}^()\[\]=+\-*/.,:\s]*)+)/g,
          (match) => {
            const cleaned = match.trim();
            if (!cleaned) return match;
            return ` $${cleaned}$ `;
          }
        );
      }
      return part;
    }).join('');
  }

  // No existing delimiters - wrap all LaTeX segments
  return line.replace(
    /((?:[a-zA-Z0-9_{}^()\[\]=+\-*/.,:\s]*\\[a-zA-Z]+(?:\{[^}]*\})*[a-zA-Z0-9_{}^()\[\]=+\-*/.,:\s]*)+)/g,
    (match) => {
      const cleaned = match.trim();
      if (!cleaned) return match;
      return ` $${cleaned}$ `;
    }
  );
}
