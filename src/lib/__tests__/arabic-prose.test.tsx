import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MathMarkdown from "@/components/MathMarkdown";
import { arabicProseFromMath } from "@/lib/remark-arabic-prose";

const verse = "إِنَّمَا الصَّدَقَاتُ لِلْفُقَرَاءِ وَالْمَسَاكِينِ وَالْعَامِلِينَ عَلَيْهَا وَالْمُؤَلَّفَةِ قُلُوبُهُمْ وَفِي الرِّقَابِ وَالْغَارِمِينَ وَفِي سَبِيلِ اللَّهِ وَابْنِ السَّبِيلِ فَرِيضَةً مِنَ اللَّهِ وَاللَّهُ عَلِيمٌ حَكِيمٌ";

describe("Arabic prose incorrectly enclosed in math", () => {
  it.each([
    `$$\n\\text{${verse}}\n$$`,
    `$\\text{${verse}}$`,
    `\\[\\text{${verse}}\\]`,
    `\\text{${verse}}`,
    `$$${verse}$$`,
    `﴿${verse}﴾`,
  ])("preserves every letter and diacritic without KaTeX: %s", (content) => {
    const html = renderToStaticMarkup(<MathMarkdown content={content} />);
    expect(html).toContain(verse);
    expect(html).not.toContain("katex");
    expect(html).not.toContain("\\text");
  });

  it("handles nested text formatting and verse markers", () => {
    expect(arabicProseFromMath(`\\text{﴿\\textbf{${verse}}﴾ (٦٠)}`)).toBe(`﴿${verse}﴾ (٦٠)`);
  });

  it.each(["text", "textrm", "textnormal", "textbf", "textit"])("recovers an explicitly textual short %s wrapper", command => {
    expect(arabicProseFromMath(`\\${command}{س}`)).toBe("س");
  });

  it.each([
    "س", "٢س", "(س،ص)", "س:ص", "س ص", "سَ صَ",
    "\\text{س}:ص", "(\\text{س}،\\text{ص})",
    "(أب،جد،هـو)", "(أب، جد، هـو)", "أب جد هـو", "جا س جتا ص ظا ع",
  ])("preserves ambiguous Arabic math and its MathML: %s", value => {
    expect(arabicProseFromMath(value)).toBeNull();
    const html = renderToStaticMarkup(<MathMarkdown content={`$${value}$`} />);
    expect(html).toContain('class="katex"');
    expect(html).toContain("<math");
  });

  it.each([
    "\\text{القوة} = m a",
    "\\frac{\\text{المسافة}}{\\text{الزمن}}",
    "س + ص = ٢",
    "\\text{القوة} \\times ٢",
    "\\text{نص غير مكتمل",
    "x^2 + y^2",
  ])("leaves actual formulas and unsupported syntax intact: %s", (value) => {
    expect(arabicProseFromMath(value)).toBeNull();
  });

  it("keeps real math alongside recovered quotations", () => {
    const html = renderToStaticMarkup(<MathMarkdown content={`$\\text{${verse}}$\n\n$\\frac{1}{2}$`} />);
    expect(html).toContain(verse);
    expect(html).toContain('class="katex"');
  });
});
