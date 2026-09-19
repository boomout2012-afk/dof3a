"use client";

import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import katex from "katex";
import { normalizeMath } from "@/lib/math-normalizer";
import remarkArabicProse from "@/lib/remark-arabic-prose";

interface Props {
  content: string;
  className?: string;
}

/**
 * Safety net: after markdown renders, scan DOM text nodes for unrendered LaTeX
 * and render them with KaTeX directly using the katex.render() DOM API.
 */
function renderRemainingMath(element: HTMLElement) {
  const LATEX_RE = /\\(?:frac|sqrt|boxed|text|quad|pm|times|cdot|sum|int|left|right|Delta|alpha|beta|gamma|theta|pi|infty|leq|geq|neq|approx|Rightarrow|rightarrow|overline)/;
  const SEGMENT_RE = /((?:[a-zA-Z0-9_{}^()\[\]=+\-*/.,\s]*\\[a-zA-Z]+(?:\{[^}]*\})*[a-zA-Z0-9_{}^()\[\]=+\-*/.,\s]*)+)/g;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodesToReplace: { node: Text; replacement: HTMLElement | DocumentFragment }[] = [];

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const text = node.textContent || "";

    // Skip if inside a KaTeX element already
    if (node.parentElement?.closest(".katex")) continue;

    // Check if text contains unrendered LaTeX
    if (LATEX_RE.test(text)) {
      try {
        // Try to render the whole text as math using katex.render DOM API
        const span = document.createElement("span");
        katex.render(text.trim(), span, {
          throwOnError: false,
          displayMode: true,
          errorColor: "transparent",
        });
        // Only replace if KaTeX actually produced meaningful output
        if (span.childNodes.length > 0 && !span.querySelector(".katex-error")) {
          nodesToReplace.push({ node, replacement: span });
        }
      } catch {
        // Not valid LaTeX as a whole - try to find and replace segments
        const fragment = document.createDocumentFragment();
        let lastIndex = 0;
        let hasSegments = false;

        let match: RegExpExecArray | null;
        SEGMENT_RE.lastIndex = 0;
        while ((match = SEGMENT_RE.exec(text)) !== null) {
          // Add any plain text before this match
          if (match.index > lastIndex) {
            fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
          }

          // Render the LaTeX segment into a span via katex.render DOM API
          try {
            const segSpan = document.createElement("span");
            katex.render(match[0].trim(), segSpan, {
              throwOnError: false,
              displayMode: false,
              errorColor: "transparent",
            });
            fragment.appendChild(segSpan);
            hasSegments = true;
          } catch {
            // If render fails, keep as plain text
            fragment.appendChild(document.createTextNode(match[0]));
          }

          lastIndex = match.index + match[0].length;
        }

        // Add any remaining text after the last match
        if (lastIndex < text.length) {
          fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
        }

        if (hasSegments) {
          nodesToReplace.push({ node, replacement: fragment });
        }
      }
    }
  }

  // Apply replacements using katex.render() DOM API only
  for (const { node, replacement } of nodesToReplace) {
    node.parentNode?.replaceChild(replacement, node);
  }
}

export default function MathMarkdown({ content, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    // Give React a tick to finish rendering, then scan for unrendered LaTeX
    const timer = setTimeout(() => {
      try {
        renderRemainingMath(ref.current!);
      } catch {
        // Silent fail
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [content]);

  const normalized = normalizeMath(content);

  return (
    <div ref={ref} className={`math-markdown ${className || "prose prose-sm max-w-none"}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkArabicProse]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
