import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveSubjectId, getAllSubjects, clearSubjectCache } from "../subjects";

// ---------------------------------------------------------------------------
// Mock @supabase/supabase-js so no real network calls are made
// ---------------------------------------------------------------------------

const FAKE_SUBJECTS = [
  { id: "uuid-arabic", name_ar: "اللغة العربية", name_en: "Arabic Language", path: "common", icon: "📖" },
  { id: "uuid-english", name_ar: "اللغة الإنجليزية", name_en: "English Language", path: "common", icon: "🔤" },
  { id: "uuid-islamic", name_ar: "التربية الإسلامية", name_en: "Islamic Studies", path: "common", icon: "🕌" },
  { id: "uuid-math", name_ar: "الرياضيات", name_en: "Mathematics", path: "sciences", icon: "📐" },
  { id: "uuid-physics", name_ar: "الفيزياء", name_en: "Physics", path: "sciences", icon: "⚡" },
  { id: "uuid-chemistry", name_ar: "الكيمياء", name_en: "Chemistry", path: "sciences", icon: "🧪" },
  { id: "uuid-biology", name_ar: "الأحياء", name_en: "Biology", path: "sciences", icon: "🧬" },
  { id: "uuid-geography", name_ar: "الجغرافيا", name_en: "Geography", path: "arts", icon: "🌍" },
  { id: "uuid-history", name_ar: "التاريخ", name_en: "History", path: "arts", icon: "📜" },
  { id: "uuid-accounting", name_ar: "المحاسبة", name_en: "Accounting", path: "arts", icon: "📊" },
  { id: "uuid-business", name_ar: "إدارة الأعمال", name_en: "Business Administration", path: "arts", icon: "💼" },
];

const mockSelect = vi.fn().mockReturnValue({
  data: FAKE_SUBJECTS,
  error: null,
});

const mockFrom = vi.fn().mockReturnValue({
  select: mockSelect,
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: mockFrom,
  })),
}));

// Provide env vars the resolver expects
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("subjects resolver", () => {
  beforeEach(() => {
    clearSubjectCache();
    mockSelect.mockClear();
    mockFrom.mockClear();
    // Reset mock return value in case a test changed it
    mockSelect.mockReturnValue({ data: FAKE_SUBJECTS, error: null });
  });

  describe("resolveSubjectId", () => {
    it("resolves slug 'math' to UUID", async () => {
      const id = await resolveSubjectId("math");
      expect(id).toBe("uuid-math");
    });

    it("resolves slug 'physics' to UUID", async () => {
      const id = await resolveSubjectId("physics");
      expect(id).toBe("uuid-physics");
    });

    it("resolves slug 'arabic' to UUID", async () => {
      const id = await resolveSubjectId("arabic");
      expect(id).toBe("uuid-arabic");
    });

    it("resolves all 11 subject slugs", async () => {
      const slugToExpected: Record<string, string> = {
        arabic: "uuid-arabic",
        english: "uuid-english",
        islamic: "uuid-islamic",
        math: "uuid-math",
        physics: "uuid-physics",
        chemistry: "uuid-chemistry",
        biology: "uuid-biology",
        geography: "uuid-geography",
        history: "uuid-history",
        accounting: "uuid-accounting",
        business: "uuid-business",
      };

      for (const [slug, expectedId] of Object.entries(slugToExpected)) {
        clearSubjectCache(); // force fresh fetch each time for thorough test
        const id = await resolveSubjectId(slug);
        expect(id, `slug "${slug}" should resolve to "${expectedId}"`).toBe(expectedId);
      }
    });

    it("passes through a valid UUID unchanged", async () => {
      const uuid = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
      const id = await resolveSubjectId(uuid);
      expect(id).toBe(uuid);
      // Should NOT have called Supabase since it's already a UUID
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("returns null for unknown slug", async () => {
      const id = await resolveSubjectId("underwater-basket-weaving");
      expect(id).toBeNull();
    });

    it("returns null for empty string", async () => {
      const id = await resolveSubjectId("");
      expect(id).toBeNull();
    });
  });

  describe("getAllSubjects", () => {
    it("returns all subjects from DB", async () => {
      const subjects = await getAllSubjects();
      expect(subjects).toHaveLength(11);
      expect(subjects[0]).toEqual({
        id: "uuid-arabic",
        nameAr: "اللغة العربية",
        nameEn: "Arabic Language",
        path: "common",
        icon: "📖",
      });
    });

    it("caches results — only one DB call for multiple invocations", async () => {
      await getAllSubjects();
      await getAllSubjects();
      await getAllSubjects();
      // from() should only have been called once
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
  });

  describe("caching", () => {
    it("caches subjects after first fetch", async () => {
      await resolveSubjectId("math");
      await resolveSubjectId("physics");
      // Second call should use cache, not re-fetch
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });

    it("clearSubjectCache forces a refetch", async () => {
      await resolveSubjectId("math");
      expect(mockFrom).toHaveBeenCalledTimes(1);

      clearSubjectCache();
      await resolveSubjectId("math");
      expect(mockFrom).toHaveBeenCalledTimes(2);
    });
  });

  describe("error handling", () => {
    it("throws when Supabase returns an error", async () => {
      mockSelect.mockReturnValueOnce({
        data: null,
        error: { message: "connection refused" },
      });

      await expect(resolveSubjectId("math")).rejects.toThrow(
        "Failed to fetch subjects: connection refused"
      );
    });

    it("throws when env vars are missing", async () => {
      // Temporarily remove env
      const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      await expect(resolveSubjectId("math")).rejects.toThrow(
        /Missing NEXT_PUBLIC_SUPABASE_URL/
      );

      // Restore
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    });
  });
});
