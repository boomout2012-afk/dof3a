interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
}

/** Recover Arabic quotations that the model incorrectly enclosed in math. */
export function arabicProseFromMath(value: string): string | null {
  let text = value.trim();
  // Unwrap only text formatting, from the innermost group outwards. Unknown
  // commands, unmatched braces and mathematical operators remain untouched.
  let previous: string;
  do {
    previous = text;
    text = text.replace(/\\(?:text|textrm|textnormal|textbf|textit)\s*\{([^{}]*)\}/g, "$1");
  } while (previous !== text);

  if (!/\p{Script=Arabic}/u.test(text)) return null;
  if (/\p{Sm}/u.test(text)) return null;
  if (!/^[\p{Script_Extensions=Arabic}\p{M}\p{N}\s.,:;!?،؛؟«»“”"'()\[\]…۔]+$/u.test(text)) return null;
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
