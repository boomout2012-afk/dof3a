import { describe, expect, it } from "vitest";
import { parseModelJSON, restoreMathControlEscapes } from "../math-json";

describe("JSON math control escape recovery", () => {
  it.each([
    ["$", "$"], ["$$", "$$"], [String.raw`\(`, String.raw`\)`], [String.raw`\[`, String.raw`\]`],
  ])("restores only known commands inside %s math", (open, close) => {
    const damaged = `${open}ق = \frac{ك \times ع^2}{\text{نق}}${close}`;
    const expected = open + String.raw`ق = \frac{ك \times ع^2}{\text{نق}}` + close;
    expect(restoreMathControlEscapes(`قبل ${damaged} بعد`)).toBe(`قبل ${expected} بعد`);
  });

  it("preserves correctly escaped formulas", () => {
    const text = String.raw`$F = \frac{m \times v^2}{\text{r}}$`;
    expect(restoreMathControlEscapes(text)).toBe(text);
  });

  it.each([
    "Prose\ttext and \times and \frac{a}{b} outside math\nNext line",
    "$a\tb + c\td + x\n y$",
    "$x\textbook + y\timeseries + z\fraction$",
    "$x\bmod + y\right + \nabla z$",
    "Unclosed $\frac{a}{b}",
    "`$\frac{a}{b}$`",
    "```json\n$\frac{a}{b}$\n```",
  ])("leaves unrelated whitespace, control characters and code unchanged (%#)", text => {
    expect(restoreMathControlEscapes(text)).toBe(text);
  });

  it.each([
    ["``", "``"],
    ["``literal `\n", "\n``"],
    ["~~~latex\n", "\n~~~"],
    ["~~~latex\n", "\n~~~~"],
    ["```latex\n", "\n````"],
    ["````\n```\n", "\n```\n````"],
    ["   ```latex\n", "\n   ```"],
    ["```latex\r\n", "\r\n```"],
  ])("preserves code with matching marker runs and repairs following math (%#)", (open, close) => {
    const damaged = "$\\frac{1}{2} \\times \\text{m}$".replaceAll("\\f", "\f").replaceAll("\\t", "\t");
    const code = `${open}${damaged}${close}`;
    expect(restoreMathControlEscapes(`${code}\n${damaged}`)).toBe(`${code}\n${String.raw`$\frac{1}{2} \times \text{m}$`}`);
  });

  it.each(["```latex", "~~~latex", "````\n```"])("preserves an unclosed %s fence through the end", open => {
    const text = `${open}\n$\frac{1}{2}$`;
    expect(restoreMathControlEscapes(text)).toBe(text);
  });

  it("preserves ordinary JSON strings and value types while visiting nested math values", () => {
    const parsed = parseModelJSON(String.raw`{"notes":"First\nSecond\titem","count":2,"flag":true,"empty":null,"steps":["$\frac{1}{2}$"]}`);
    expect(parsed).toEqual({ notes: "First\nSecond\titem", count: 2, flag: true, empty: null, steps: [String.raw`$\frac{1}{2}$`] });
  });

  it("still rejects malformed JSON instead of inventing escape repairs", () => {
    expect(() => parseModelJSON(String.raw`{"math":"$\dfrac{1}{2}$"}`)).toThrow(SyntaxError);
  });
});
