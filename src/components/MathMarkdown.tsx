"use client";

import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import katex from "katex";
import { normalizeMath } from "@/lib/math-normalizer";

interface Props {
  content: string;
  className?: string;
}

/**
 * Safety net: after markdown renders, scan DOM text nodes for unrendered LaTeX
 * and render them with KaTeX directly.
 */
function renderRemainingMath(element: HTMLElement) {
  const LATEX_RE = /\\(?:frac|sqrt|boxed|text|quad|pm|times|cdot|sum|int|left|right|Delta|alpha|beta|gamma|theta|pi|infty|leq|geq|neq|approx|Rightarrow|rightarrow|overline)/;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodesToReplace: { node: Text; html: string }[] = [];

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const text = node.textContent || "";

    // Skip if inside a KaTeX element already
    if (node.parentElement?.closest(".katex")) continue;

    // Check if text contains unrendered LaTeX
    if (LATEX_RE.test(text)) {
      try {
        // Try to render the whole text as math
        const html = katex.renderToString(text.trim(), {
          throwOnError: false,
          displayMode: true,
          errorColor: "transparent",
        });
        // Only replace if KaTeX actually produced meaningful output
        if (html && !html.includes("katex-error")) {
          nodesToReplace.push({ node, html });
        }
      } catch {
        // Not valid LaTeX as a whole - try to find and replace segments
        const segmentHtml = text.replace(
          /((?:[a-zA-Z0-9_{}^()\[\]=+\-*/.,\s]*\\[a-zA-Z]+(?:\{[^}]*\})*[a-zA-Z0-9_{}^()\[\]=+\-*/.,\s]*)+)/g,
          (match) => {
            try {
              return katex.renderToString(match.trim(), {
                throwOnError: false,
                displayMode: false,
                errorColor: "transparent",
              });
            } catch {
              return match;
            }
          }
        );
        if (segmentHtml !== text) {
          nodesToReplace.push({ node, html: segmentHtml });
        }
      }
    }
  }

  // Apply replacements
  for (const { node, html } of nodesToReplace) {
    const span = document.createElement("span");
    span.innerHTML = html;
    node.parentNode?.replaceChild(span, node);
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
    <div ref={ref} className={className || "prose prose-sm max-w-none"}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
