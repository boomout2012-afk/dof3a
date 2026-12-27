import { afterEach, describe, expect, it, vi } from "vitest";

const generateJSON = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ getProvider: () => ({ generateJSON }) }));

import { fallbackQuery, planRetrieval } from "../query-planner";

const OPTIONS = [
  { slug: "math", nameAr: "الرياضيات المتخصصة" },
  { slug: "physics", nameAr: "الفيزياء" },
  { slug: "biology", nameAr: "الأحياء" },
];

afterEach(() => vi.clearAllMocks());

describe("planRetrieval", () => {
  it("skips the model when the student picked a subject and there is no history", async () => {
    const plan = await planRetrieval({ question: "اشرح لي التباديل", subject: "math", options: OPTIONS });
    expect(plan).toEqual({ query: "اشرح لي التباديل", subject: "math", source: "direct" });
    expect(generateJSON).not.toHaveBeenCalled();
  });

  it("detects the subject when none was picked (the tester's Q01)", async () => {
    generateJSON.mockResolvedValue({ query: "مفهوم التباديل وقانونه", subject: "math" });
    const plan = await planRetrieval({ question: "اشرح لي التباديل دي شنو؟", options: OPTIONS });
    expect(plan).toEqual({ query: "مفهوم التباديل وقانونه", subject: "math", source: "model" });
    const [prompt, schema] = generateJSON.mock.calls[0];
    expect(prompt).toContain("math: الرياضيات المتخصصة");
    expect(schema.properties.subject.enum).toEqual(["math", "physics", "biology", "none"]);
  });

  it("rewrites a bare follow-up from the conversation (the tester's Q04)", async () => {
    generateJSON.mockResolvedValue({ query: "معادلة الدائرة بالصورة القياسية", subject: "math" });
    const history = [
      { role: "user" as const, content: "اعطني خطة لدراسة باب الدائرة" },
      { role: "assistant" as const, content: "المحطة الأولى: الصورة القياسية…" },
    ];
    const plan = await planRetrieval({ question: "جاهز", history, subject: "math", options: OPTIONS });
    expect(plan.query).toBe("معادلة الدائرة بالصورة القياسية");
    expect(generateJSON.mock.calls[0][0]).toContain("اعطني خطة لدراسة باب الدائرة");
  });

  it("never lets detection override the subject the student picked", async () => {
    generateJSON.mockResolvedValue({ query: "الدائرة الكهربية", subject: "physics" });
    const plan = await planRetrieval({
      question: "الدائرة دا شنو؟",
      history: [{ role: "user", content: "سلام" }],
      subject: "math",
      options: OPTIONS,
    });
    expect(plan.subject).toBe("math");
  });

  it("treats 'none' or an unknown subject as no filter", async () => {
    generateJSON.mockResolvedValueOnce({ query: "سؤال عام", subject: "none" });
    expect((await planRetrieval({ question: "سؤال عام عن المذاكرة", options: OPTIONS })).subject).toBeNull();
    generateJSON.mockResolvedValueOnce({ query: "x", subject: "chemistry" });
    expect((await planRetrieval({ question: "سؤال", options: OPTIONS })).subject).toBeNull();
  });

  it("falls back safely when the model fails or returns nothing usable", async () => {
    const history = [{ role: "user" as const, content: "اشرح معادلة الدائرة" }];
    generateJSON.mockRejectedValueOnce(new Error("timeout"));
    expect(await planRetrieval({ question: "جاهز", history, subject: "math", options: OPTIONS })).toEqual({
      query: "اشرح معادلة الدائرة جاهز",
      subject: "math",
      source: "fallback",
    });
    generateJSON.mockResolvedValueOnce({ query: "   ", subject: "math" });
    const plan = await planRetrieval({ question: "اشرح التكامل بالتجزئة لو سمحت", options: OPTIONS });
    expect(plan).toEqual({ query: "اشرح التكامل بالتجزئة لو سمحت", subject: null, source: "fallback" });
  });

  it("passes a timeout signal so a slow planner cannot hold up the answer", async () => {
    generateJSON.mockResolvedValue({ query: "q", subject: "math" });
    await planRetrieval({ question: "سؤال", options: OPTIONS });
    expect(generateJSON.mock.calls[0][3].signal).toBeInstanceOf(AbortSignal);
  });
});

describe("fallbackQuery", () => {
  it("keeps longer questions as they are", () => {
    expect(fallbackQuery("كيف أجد مركز الدائرة ونصف قطرها", [{ role: "user", content: "قبل" }]))
      .toBe("كيف أجد مركز الدائرة ونصف قطرها");
  });
  it("leaves a short message alone when there is no earlier student message", () => {
    expect(fallbackQuery("جاهز", [{ role: "assistant", content: "نبدأ؟" }])).toBe("جاهز");
  });
});
