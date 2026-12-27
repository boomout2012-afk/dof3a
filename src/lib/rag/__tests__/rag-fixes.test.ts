/**
 * Regression tests for the issues in the tester's RAG report (Nov 23, 2026):
 * wrong-subject sources, page numbers, follow-up retrieval, source previews,
 * and the chat prompt rules.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  documentsIn: vi.fn(),
  embedText: vi.fn(),
  resolveSubjectId: vi.fn(),
  generateJSON: vi.fn(),
  generateTextStream: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      expect(table).toBe("documents");
      return { select: () => ({ in: mocks.documentsIn }) };
    },
  }),
}));
vi.mock("../embeddings", () => ({ embedText: mocks.embedText }));
vi.mock("../../subjects", () => ({ resolveSubjectId: mocks.resolveSubjectId }));
vi.mock("@/lib/ai", () => ({
  getProvider: () => ({ generateJSON: mocks.generateJSON, generateTextStream: mocks.generateTextStream }),
}));

import {
  clearPageOffsetCache,
  keepDominantSubject,
  retrieveRelevantChunks,
  toPrintedPage,
} from "../retriever";
import { ragChatStream } from "../chain";
import { sourceExcerpt } from "../excerpt";
import { buildChatPrompt, CHAT_SYSTEM_PROMPT } from "../prompts";
import { CHAT_SYSTEM_PROMPT_EN } from "../prompts-i18n";

const MATH = "aaaaaaaa-0000-4000-8000-000000000001";
const BIO = "aaaaaaaa-0000-4000-8000-000000000002";
const FRENCH = "aaaaaaaa-0000-4000-8000-000000000003";

function row(id: string, subject: string, similarity: number, page: number | null = 10, doc = `doc-${subject}`) {
  return { id, document_id: doc, subject_id: subject, content: `excerpt ${id}`, chapter: null, page_number: page, similarity };
}

beforeEach(() => {
  clearPageOffsetCache();
  mocks.embedText.mockResolvedValue([0.1, 0.2]);
  mocks.resolveSubjectId.mockImplementation(async (s: string) => (s === "math" ? MATH : s === "biology" ? BIO : null));
  mocks.documentsIn.mockResolvedValue({ data: [], error: null });
  mocks.generateTextStream.mockResolvedValue((async function* () { yield { text: () => "ok" }; })());
});
afterEach(() => vi.clearAllMocks());

describe("page numbers (bug 2)", () => {
  it("converts PDF positions to printed pages with the book's offset", () => {
    expect(toPrintedPage(160, -8)).toBe(152);
    expect(toPrintedPage(3, 149)).toBe(152);
  });
  it("hides the page when the offset is unknown or the result is impossible", () => {
    expect(toPrintedPage(73, null)).toBeNull();
    expect(toPrintedPage(null, 4)).toBeNull();
    expect(toPrintedPage(2, -8)).toBeNull();
  });
  it("applies each document's offset and hides pages for unchecked books", async () => {
    mocks.rpc.mockResolvedValue({
      data: [row("c1", MATH, 0.9, 160, "book-checked"), row("c2", MATH, 0.8, 73, "book-unchecked")],
      error: null,
    });
    mocks.documentsIn.mockResolvedValue({
      data: [{ id: "book-checked", page_offset: -8 }, { id: "book-unchecked", page_offset: null }],
      error: null,
    });
    const chunks = await retrieveRelevantChunks("الدائرة", "math");
    expect(chunks.map((c) => c.pageNumber)).toEqual([152, null]);
    expect(mocks.rpc.mock.calls[0][1].filter_subject_id).toBe(MATH);
  });
  it("hides all pages if offsets cannot be loaded", async () => {
    mocks.rpc.mockResolvedValue({ data: [row("c1", MATH, 0.9, 160)], error: null });
    mocks.documentsIn.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await retrieveRelevantChunks("q", "math"))[0].pageNumber).toBeNull();
  });
});

describe("single-subject context (bug 1)", () => {
  it("keeps the subject with the strongest total match", () => {
    const chunks = [
      { id: "b1", subjectId: BIO, similarity: 0.62 },
      { id: "m1", subjectId: MATH, similarity: 0.6 },
      { id: "m2", subjectId: MATH, similarity: 0.58 },
      { id: "f1", subjectId: FRENCH, similarity: 0.55 },
    ];
    expect(keepDominantSubject(chunks).map((c) => c.id)).toEqual(["m1", "m2"]);
    expect(keepDominantSubject([])).toEqual([]);
  });
});

describe("ragChatStream", () => {
  it("searches the detected subject with the rewritten query (Q01)", async () => {
    mocks.generateJSON.mockResolvedValue({ query: "مفهوم التباديل وقانونه", subject: "math" });
    mocks.rpc.mockResolvedValue({ data: [row("m1", MATH, 0.8)], error: null });
    await ragChatStream("اشرح لي التباديل دي شنو؟");
    expect(mocks.embedText).toHaveBeenCalledWith("مفهوم التباديل وقانونه");
    expect(mocks.rpc.mock.calls[0][1].filter_subject_id).toBe(MATH);
    const systemPrompt = mocks.generateTextStream.mock.calls[0][1] as string;
    expect(systemPrompt).toContain("تعليمات خاصة بالمادة"); // math addendum now applies
  });

  it("sends the model and the sources card the same single-subject chunks when detection fails", async () => {
    mocks.generateJSON.mockRejectedValue(new Error("timeout"));
    mocks.rpc.mockResolvedValue({
      data: [row("b1", BIO, 0.7), row("m1", MATH, 0.66), row("m2", MATH, 0.65), row("f1", FRENCH, 0.6)],
      error: null,
    });
    const { sources } = await ragChatStream("التباديل");
    expect(sources.map((s) => s.chunkId)).toEqual(["m1", "m2"]);
    const systemPrompt = mocks.generateTextStream.mock.calls[0][1] as string;
    expect(systemPrompt).toContain("excerpt m1");
    expect(systemPrompt).not.toContain("excerpt b1");
    expect(systemPrompt).not.toContain("excerpt f1");
  });

  it("rewrites a bare follow-up before searching (Q04)", async () => {
    mocks.generateJSON.mockResolvedValue({ query: "معادلة الدائرة بالصورة القياسية", subject: "math" });
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await ragChatStream("جاهز", "math", [
      { role: "user", content: "اعطني خطة لدراسة باب الدائرة" },
      { role: "assistant", content: "المحطة الأولى…" },
    ]);
    expect(mocks.embedText).toHaveBeenCalledWith("معادلة الدائرة بالصورة القياسية");
  });

  it("still answers when retrieval fails", async () => {
    mocks.generateJSON.mockResolvedValue({ query: "q", subject: "math" });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "db down" } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sources } = await ragChatStream("سؤال", "math", [{ role: "user", content: "قبل" }]);
    expect(sources).toEqual([]);
    warn.mockRestore();
    error.mockRestore();
  });
});

describe("source previews (bug 7)", () => {
  it("never cuts inside a formula", () => {
    const text = `${"نص ".repeat(70)}$\\frac{n!}{(n-r)!}$ بقية النص`;
    const out = sourceExcerpt(text, 220);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toContain("\\frac");
    expect((out.match(/\$/g) ?? []).length % 2).toBe(0);
  });
  it("keeps whole formulas that fit", () => {
    expect(sourceExcerpt("قانون التباديل $\\frac{n!}{(n-r)!}$ مهم")).toBe("قانون التباديل $\\frac{n!}{(n-r)!}$ مهم");
  });
  it("repairs older previews stored with a half formula", () => {
    expect(sourceExcerpt("معادلة الدائرة $x^2 + y^2 = r...")).toBe("معادلة الدائرة…");
  });
  it("does not mark short whole excerpts as cut", () => {
    expect(sourceExcerpt("  سطر\n\nقصير  ")).toBe("سطر قصير");
  });
});

describe("chat prompt rules (bugs 3, 5, 6)", () => {
  it("tells the model to ignore unrelated excerpts silently and never narrate them", () => {
    expect(CHAT_SYSTEM_PROMPT).toContain("وتجاهل الباقي بصمت");
    expect(CHAT_SYSTEM_PROMPT).toContain("لا تتحدث أبداً عن السياق أو المقاطع أو المصادر");
    expect(CHAT_SYSTEM_PROMPT_EN).toContain("silently ignore the rest");
  });
  it("defines the beginner answer shape and a length limit", () => {
    expect(CHAT_SYSTEM_PROMPT).toContain("## شكل الإجابة:");
    expect(CHAT_SYSTEM_PROMPT).toContain("نبدأ بالمحطة الأولى؟");
    expect(CHAT_SYSTEM_PROMPT).toContain("150 كلمة");
    expect(CHAT_SYSTEM_PROMPT_EN).toContain("## Answer shape:");
  });
  it("moves the exam-importance note to the end instead of opening with it", () => {
    expect(CHAT_SYSTEM_PROMPT).not.toContain('نبّه: "هذا الموضوع يأتي كثيراً في الامتحانات"');
    expect(CHAT_SYSTEM_PROMPT).toContain("في نهاية الإجابة، وليس في بدايتها");
  });
  it("asks for isolated formulas with real LaTeX for Arabic letters", () => {
    const prompt = buildChatPrompt([]);
    expect(prompt).toContain("$\\text{س}^2 + \\text{ص}^2 = \\text{نق}^2$");
    expect(prompt).not.toContain("\t" + "ext{");
    expect(prompt).toContain("لا تخلط في الإجابة الواحدة بين رموز عربية");
  });
  it("only offers page numbers that come from the source labels", () => {
    const withPage = buildChatPrompt([{ content: "x", chapter: null, pageNumber: 152 }]);
    const withoutPage = buildChatPrompt([{ content: "x", chapter: null, pageNumber: null }]);
    const contextOf = (prompt: string) => prompt.split("## سياق من الكتاب المدرسي:")[1].split("## ملاحظة:")[0];
    expect(contextOf(withPage)).toContain("صفحة 152");
    expect(contextOf(withoutPage)).not.toMatch(/صفحة \d/);
  });
});
