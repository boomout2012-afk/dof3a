# Testing Patterns

**Analysis Date:** 2026-04-11

## Test Framework

**Runner:**
- Vitest 4.1.2
- Config: `vitest.config.ts`
- Node environment (not browser/DOM)

**Assertion Library:**
- Vitest built-in (expect API)

**Run Commands:**
```bash
npm run test          # (not defined in package.json — use: npx vitest)
npx vitest            # Run all tests
npx vitest --watch   # Watch mode
npx vitest --coverage # Coverage report
```

## Test File Organization

**Location:**
- Co-located with source in `__tests__/` subdirectories
- Pattern: `src/lib/__tests__/quiz-validator.test.ts` alongside `src/lib/quiz-validator.ts`
- Also: `src/lib/rag/__tests__/chunker.test.ts`, `src/lib/ai/__tests__/provider.test.ts`

**Naming:**
- `.test.ts` suffix for unit tests: `subjects.test.ts`, `chunker.test.ts`
- `.integration.test.ts` suffix for integration tests: `src/__tests__/integration/subject-quality.integration.test.ts`
- Excluded from vitest config: `"src/__tests__/integration/**"`

**Structure:**
```
src/
├── lib/
│   ├── subjects.ts
│   ├── __tests__/
│   │   ├── subjects.test.ts
│   │   ├── quiz-grading.test.ts
│   │   └── quiz-validator.test.ts
│   ├── rag/
│   │   ├── chunker.ts
│   │   └── __tests__/
│   │       ├── chunker.test.ts
│   │       └── prompts.test.ts
│   └── ai/
│       └── __tests__/
│           └── provider.test.ts
└── __tests__/
    └── integration/
        └── subject-quality.integration.test.ts
```

## Test Structure

**Suite Organization:**
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

describe("subjects resolver", () => {
  beforeEach(() => {
    clearSubjectCache();
    mockSelect.mockClear();
    mockFrom.mockClear();
  });

  describe("resolveSubjectId", () => {
    it("resolves slug 'math' to UUID", async () => {
      const id = await resolveSubjectId("math");
      expect(id).toBe("uuid-math");
    });
  });
});
```

**Patterns:**
- Use `describe()` for grouping related tests (feature, function, behavior)
- Nested `describe()` blocks for sub-features: `describe("resolveSubjectId")` inside `describe("subjects resolver")`
- Use `it()` for individual test cases — plain English description
- Use `beforeEach()` to reset state (mocks, cache) between tests
- Flat assertion style: `expect(value).toBe(expected)` or `expect(value).toEqual(expected)`

## Mocking

**Framework:** Vitest `vi` module

**Patterns:**
```typescript
// Mock entire module
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: mockFrom,
  })),
}));

// Mock functions
const mockSelect = vi.fn().mockReturnValue({
  data: FAKE_SUBJECTS,
  error: null,
});

// Mock environment variables
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");

// Reset mocks between tests
mockSelect.mockClear();
mockSelect.mockReturnValue({ data: FAKE_SUBJECTS, error: null });
```

**What to Mock:**
- External dependencies (Supabase, API clients, SDKs): `vi.mock("@supabase/supabase-js")`
- Environment variables: `vi.stubEnv()`
- Functions that make network calls
- Module-level cache clearing: `clearSubjectCache()` called in `beforeEach()`

**What NOT to Mock:**
- Internal utility functions being tested directly
- Array/string methods or standard library
- Logic under test (only mock its dependencies)
- Don't mock unless necessary — prefer testing real implementations when possible

## Fixtures and Factories

**Test Data:**
```typescript
const FAKE_SUBJECTS = [
  { id: "uuid-arabic", name_ar: "اللغة العربية", name_en: "Arabic Language", path: "common", icon: "📖" },
  { id: "uuid-math", name_ar: "الرياضيات المتخصصة", name_en: "Mathematics", path: "sciences", icon: "📐" },
  // ... more subjects
];
```

**Location:**
- Defined at top of test file as constants
- Reused across multiple tests via `mockSelect.mockReturnValue()`
- Fresh test data created for edge cases (empty strings, null values) inline

**Pattern:**
- Use realistic test data (actual subject names, valid UUIDs)
- Include edge cases in fixtures: empty strings, Arabic/English text, null values
- Keep fixtures minimal — only fields being tested

## Coverage

**Requirements:** Not enforced (no coverage threshold configured)

**View Coverage:**
```bash
npx vitest --coverage
```

**Config:** `vitest.config.ts` has no coverage section — default settings would apply if enabled.

## Test Types

**Unit Tests:**
- Scope: Single function or module in isolation
- Examples: `subjects.test.ts` tests `resolveSubjectId()`, `getAllSubjects()` with mocked Supabase
- Approach: Mock external dependencies, test all branches and edge cases
- Files: `src/lib/__tests__/*.test.ts`, `src/lib/rag/__tests__/chunker.test.ts`

**Integration Tests:**
- Scope: Multiple modules working together, or module with real services (excluded from default test run)
- Examples: `src/__tests__/integration/subject-quality.integration.test.ts`
- Approach: May use real database or limited mocking; tests business logic flow
- Excluded from CI: vitest config excludes `"src/__tests__/integration/**"` — run manually: `npx vitest src/__tests__/integration`

**E2E Tests:**
- Not present in codebase
- Would test full user flows (if added in future)

## Common Patterns

**Async Testing:**
```typescript
it("resolves slug 'math' to UUID", async () => {
  const id = await resolveSubjectId("math");
  expect(id).toBe("uuid-math");
});

// For async errors
it("throws when Supabase returns an error", async () => {
  mockSelect.mockReturnValueOnce({
    data: null,
    error: { message: "connection refused" },
  });

  await expect(resolveSubjectId("math")).rejects.toThrow(
    "Failed to fetch subjects: connection refused"
  );
});
```

**Error Testing:**
```typescript
it("returns null for unknown slug", async () => {
  const id = await resolveSubjectId("underwater-basket-weaving");
  expect(id).toBeNull();
});

it("throws when env vars are missing", async () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;

  await expect(resolveSubjectId("math")).rejects.toThrow(
    /Missing NEXT_PUBLIC_SUPABASE_URL/
  );

  process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
});
```

**Metadata Propagation (from chunker.test.ts):**
```typescript
it("propagates page across chunks when no new marker appears", () => {
  const sentence = "هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ";
  const text = `[صفحة 5] ${sentence.repeat(20)}`;
  const chunks = chunkDocument(text);
  expect(chunks.length).toBeGreaterThanOrEqual(2);
  for (const chunk of chunks) {
    expect(chunk.metadata.page).toBe(5);
  }
});
```

**Mocking with Validation:**
```typescript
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
```

**Type Validation (from chunker.test.ts):**
```typescript
it("exports Chunk type with content and metadata", () => {
  const chunk: Chunk = {
    content: "test",
    metadata: { page: 1, chapter: "ch1" },
  };
  expect(chunk.content).toBe("test");
  expect(chunk.metadata.page).toBe(1);
});
```

## Test Data for Arabic Content

Arabic sentence used throughout tests:
```typescript
const sentence = "هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ";
```

Chapter headings tested:
- `الفصل الأول` (Chapter One)
- `الباب الثاني` (Part Two)
- `الوحدة الثالثة` (Unit Three)

Page markers tested:
- OCR: `[صفحة 1]`, `[صفحة ٥]` (Eastern Arabic numerals)
- Digital: `--- Page 3 ---`, `--- page 7 ---` (case-insensitive)

---

*Testing analysis: 2026-04-11*
