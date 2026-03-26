import { describe, it, expect } from "vitest";
import { buildChatPrompt, ChunkWithMeta, CHAT_SYSTEM_PROMPT } from "../prompts";

describe("buildChatPrompt", () => {
  describe("citation formatting with metadata", () => {
    it("includes chapter and page when both present", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى الفقرة الأولى", chapter: "الفصل الثالث", pageNumber: 45 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1 | الفصل: الفصل الثالث | صفحة: 45]");
      expect(result).toContain("محتوى الفقرة الأولى");
    });

    it("includes only chapter when pageNumber is null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون صفحة", chapter: "الباب الأول", pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1 | الفصل: الباب الأول]");
      expect(result).not.toContain("صفحة:");
    });

    it("includes only page when chapter is null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون فصل", chapter: null, pageNumber: 12 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1 | صفحة: 12]");
      expect(result).not.toContain("الفصل:");
    });

    it("shows only source number when both chapter and page are null", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون بيانات", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1]");
      expect(result).not.toContain("الفصل:");
      expect(result).not.toContain("صفحة:");
    });

    it("shows only source number when metadata fields are undefined", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى بدون بيانات" },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1]");
      expect(result).not.toContain("الفصل:");
      expect(result).not.toContain("صفحة:");
    });
  });

  describe("multiple chunks with mixed metadata", () => {
    it("correctly numbers and annotates each chunk", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "نص أول", chapter: "الوحدة الثانية", pageNumber: 10 },
        { content: "نص ثاني", chapter: null, pageNumber: 25 },
        { content: "نص ثالث", chapter: "الفصل الخامس", pageNumber: null },
        { content: "نص رابع", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);

      expect(result).toContain("[مصدر 1 | الفصل: الوحدة الثانية | صفحة: 10]");
      expect(result).toContain("[مصدر 2 | صفحة: 25]");
      expect(result).toContain("[مصدر 3 | الفصل: الفصل الخامس]");
      expect(result).toContain("[مصدر 4]");

      expect(result).toContain("نص أول");
      expect(result).toContain("نص ثاني");
      expect(result).toContain("نص ثالث");
      expect(result).toContain("نص رابع");
    });

    it("separates chunks with dividers", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "أول", chapter: null, pageNumber: null },
        { content: "ثاني", chapter: null, pageNumber: null },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("---");
    });
  });

  describe("backward compatibility with plain strings", () => {
    it("accepts plain strings with basic [مصدر N] label", () => {
      const result = buildChatPrompt(["نص عادي بدون بيانات وصفية"]);
      expect(result).toContain("[مصدر 1]");
      expect(result).toContain("نص عادي بدون بيانات وصفية");
    });

    it("handles the fallback 'no content' message as a plain string", () => {
      const fallback = "لا يوجد محتوى من الكتاب المدرسي متاح حالياً.";
      const result = buildChatPrompt([fallback]);
      expect(result).toContain("[مصدر 1]");
      expect(result).toContain(fallback);
    });

    it("handles mixed plain strings and ChunkWithMeta objects", () => {
      const chunks: (string | ChunkWithMeta)[] = [
        { content: "محتوى مع بيانات", chapter: "الفصل الأول", pageNumber: 5 },
        "نص عادي",
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1 | الفصل: الفصل الأول | صفحة: 5]");
      expect(result).toContain("[مصدر 2]");
      expect(result).toContain("نص عادي");
    });
  });

  describe("empty chunks array", () => {
    it("produces a prompt with empty context when given no chunks", () => {
      const result = buildChatPrompt([]);
      // Should still contain the system prompt structure
      expect(result).toContain("سياق من الكتاب المدرسي:");
      // The context area (after the header) should have no numbered source blocks
      const contextSection = result.split("سياق من الكتاب المدرسي:")[1];
      expect(contextSection).not.toContain("[مصدر 1");
    });
  });

  describe("system prompt content", () => {
    it("instructs the LLM to cite sources with page and chapter when available", () => {
      expect(CHAT_SYSTEM_PROMPT).toContain("رقم المصدر");
      expect(CHAT_SYSTEM_PROMPT).toContain("صفحة");
      expect(CHAT_SYSTEM_PROMPT).toContain("فصل");
    });

    it("instructs the LLM not to invent page or chapter numbers", () => {
      expect(CHAT_SYSTEM_PROMPT).toContain("لا تخترع أرقام صفحات أو فصول");
    });
  });

  describe("edge cases", () => {
    it("handles page number 0 correctly", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "مقدمة", chapter: null, pageNumber: 0 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain("[مصدر 1 | صفحة: 0]");
    });

    it("handles empty string chapter as falsy (omits it)", () => {
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى", chapter: "", pageNumber: 10 },
      ];
      const result = buildChatPrompt(chunks);
      // Empty string chapter should be omitted
      expect(result).toContain("[مصدر 1 | صفحة: 10]");
      expect(result).not.toContain("الفصل:");
    });

    it("handles very long chapter names", () => {
      const longChapter = "الفصل الأول: مقدمة في علم الأحياء والتطور والبيئة";
      const chunks: ChunkWithMeta[] = [
        { content: "محتوى", chapter: longChapter, pageNumber: 1 },
      ];
      const result = buildChatPrompt(chunks);
      expect(result).toContain(`الفصل: ${longChapter}`);
    });
  });
});
