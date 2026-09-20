interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
}

/** Recover Arabic quotations that the model incorrectly enclosed in math. */
export function arabicProseFromMath(value: string): string | null {
  let text = value.trim();
  let explicitlyText = false;
  // Unwrap only text formatting, from the innermost group outwards. Unknown
  // commands, unmatched braces and mathematical operators remain untouched.
  let previous: string;
  do {
    previous = text;
    explicitlyText ||= /^\\(?:text|textrm|textnormal|textbf|textit)\s*\{[^{}]*\}$/.test(text);
    text = text.replace(/\\(?:text|textrm|textnormal|textbf|textit)\s*\{([^{}]*)\}/g, "$1");
  } while (previous !== text);

  if (!/\p{Script=Arabic}/u.test(text)) return null;
  if (/\p{Sm}/u.test(text)) return null;
  if (!/^[\p{Script_Extensions=Arabic}\p{M}\p{N}\s.,:;!?،؛؟«»“”"'()\[\]…۔]+$/u.test(text)) return null;
  // Arabic letters are also variables: س, ٢س and (س،ص) must retain math
  // semantics. Recover bare quotations only with clear multiword prose;
  // a complete text wrapper already states the author's textual intent.
  if (!explicitlyText) {
    const words = text.replace(/\p{M}/gu, "").split(/\s+/)
      .map(word => word.replace(/^\p{P}+|\p{P}+$/gu, ""))
      .filter(word => word && !/^\p{N}+$/u.test(word));
    if (words.length < 3 || !words.every(word => /^\p{L}{2,}$/u.test(word))
      || !words.some(word => word.length >= 4)) return null;
  }
  return text;
}

export default function remarkArabicProse() {
  return (tree: MarkdownNode) => {
    function visit(parent: MarkdownNode) {
      parent.children?.forEach((node, index) => {
        if (node.type === "math" || node.type === "inlineMath") {
          const text = arabicProseFromMath(node.value || "");
          if (text !== null) {
            const plain = { type: "text", value: text };
            // Replace the node entirely: remark-math's KaTeX data must not survive.
            parent.children![index] = node.type === "math"
              ? { type: "paragraph", children: [plain] }
              : plain;
          }
        } else {
          visit(node);
        }
      });
    }
    visit(tree);
  };
}
