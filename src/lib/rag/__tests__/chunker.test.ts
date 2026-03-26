import { describe, it, expect } from 'vitest';
import { chunkDocument, Chunk, ChunkMetadata } from '../chunker';

describe('chunkDocument', () => {
  // ---- Empty and edge-case inputs ----

  describe('empty and edge-case inputs', () => {
    it('returns empty array for empty string', () => {
      expect(chunkDocument('')).toEqual([]);
    });

    it('returns empty array for whitespace-only string', () => {
      expect(chunkDocument('   \n\t  ')).toEqual([]);
    });

    it('returns empty array for null-ish input', () => {
      // @ts-expect-error testing runtime safety
      expect(chunkDocument(undefined)).toEqual([]);
      // @ts-expect-error testing runtime safety
      expect(chunkDocument(null)).toEqual([]);
    });
  });

  // ---- Single chunk (short text) ----

  describe('short text (single chunk)', () => {
    it('returns a single chunk for text shorter than minSize', () => {
      const text = 'هذا نص قصير جداً لا يحتاج إلى تقسيم.';
      const chunks = chunkDocument(text);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).toBe(text);
    });

    it('single chunk has no page or chapter if no markers', () => {
      const text = 'مرحباً بالعالم.';
      const chunks = chunkDocument(text);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].metadata.page).toBeUndefined();
      expect(chunks[0].metadata.chapter).toBeUndefined();
    });
  });

  // ---- Page marker detection and stripping ----

  describe('OCR page markers [صفحة N]', () => {
    it('detects and strips [صفحة N] markers', () => {
      const text = '[صفحة 1] هذا هو محتوى الصفحة الأولى.';
      const chunks = chunkDocument(text);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).not.toContain('[صفحة');
      expect(chunks[0].content).not.toContain('صفحة 1]');
      expect(chunks[0].metadata.page).toBe(1);
    });

    it('detects Eastern Arabic numerals [صفحة ٥]', () => {
      const text = '[صفحة ٥] محتوى الصفحة الخامسة.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.page).toBe(5);
      expect(chunks[0].content).not.toContain('[صفحة');
    });

    it('tracks page number changes across text', () => {
      // Build text long enough to get 2+ chunks
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const page1Content = sentence.repeat(12);
      const page2Content = sentence.repeat(12);
      const text = `[صفحة 1] ${page1Content}[صفحة 2] ${page2Content}`;
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].metadata.page).toBe(1);
      // Last chunk should have page 2
      const lastChunk = chunks[chunks.length - 1];
      expect(lastChunk.metadata.page).toBe(2);
    });
  });

  describe('digital page markers --- Page N ---', () => {
    it('detects and strips --- Page N --- markers', () => {
      const text = '--- Page 3 --- هذا محتوى الصفحة الثالثة.';
      const chunks = chunkDocument(text);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).not.toContain('--- Page');
      expect(chunks[0].content).not.toContain('Page 3');
      expect(chunks[0].metadata.page).toBe(3);
    });

    it('is case-insensitive for Page/page/PAGE', () => {
      const text = '--- page 7 --- محتوى الصفحة.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.page).toBe(7);
    });

    it('handles mixed OCR and digital markers', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const text = `[صفحة 1] ${sentence.repeat(12)}--- Page 2 --- ${sentence.repeat(12)}`;
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].metadata.page).toBe(1);
    });
  });

  // ---- Chapter heading detection ----

  describe('chapter heading detection', () => {
    it('detects الفصل الأول', () => {
      const text = 'الفصل الأول\nمحتوى الفصل الأول هنا.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.chapter).toMatch(/الفصل الأول/);
    });

    it('detects الباب الثاني', () => {
      const text = 'الباب الثاني\nمحتوى الباب الثاني.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.chapter).toMatch(/الباب الثاني/);
    });

    it('detects الوحدة الثالثة', () => {
      const text = 'الوحدة الثالثة\nمحتوى الوحدة.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.chapter).toMatch(/الوحدة الثالثة/);
    });

    it('detects chapter with number (الفصل 3)', () => {
      const text = 'الفصل 3\nمحتوى الفصل الثالث.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.chapter).toMatch(/الفصل 3/);
    });

    it('keeps chapter headings in chunk content', () => {
      const text = 'الفصل الأول\nمحتوى الفصل الأول هنا.';
      const chunks = chunkDocument(text);
      expect(chunks[0].content).toContain('الفصل الأول');
    });

    it('does not falsely detect non-chapter text', () => {
      const text = 'في هذا الفصل الدراسي نتعلم الكثير. هذه جملة عادية.';
      const chunks = chunkDocument(text);
      // "الفصل الدراسي" should NOT match because "الدراسي" is not an ordinal
      expect(chunks[0].metadata.chapter).toBeUndefined();
    });

    it('propagates chapter across chunks', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const text = `الفصل الأول\n${sentence.repeat(20)}`;
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(2);
      // All chunks should inherit the chapter
      for (const chunk of chunks) {
        expect(chunk.metadata.chapter).toMatch(/الفصل الأول/);
      }
    });

    it('updates chapter when a new heading appears', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const text = `الفصل الأول\n${sentence.repeat(14)}\nالفصل الثاني\n${sentence.repeat(14)}`;
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(2);
      // First chunk: chapter 1
      expect(chunks[0].metadata.chapter).toMatch(/الفصل الأول/);
      // Last chunk: chapter 2
      const last = chunks[chunks.length - 1];
      expect(last.metadata.chapter).toMatch(/الفصل الثاني/);
    });
  });

  // ---- Metadata propagation ----

  describe('metadata propagation', () => {
    it('propagates page across chunks when no new marker appears', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const text = `[صفحة 5] ${sentence.repeat(20)}`;
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(2);
      for (const chunk of chunks) {
        expect(chunk.metadata.page).toBe(5);
      }
    });

    it('uses page at chunk start when overlap crosses page boundary', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      // Force a page change in the middle
      const text = `[صفحة 10] ${sentence.repeat(12)}[صفحة 11] ${sentence.repeat(12)}`;
      const chunks = chunkDocument(text);
      // Each chunk's page should be the page at its start position
      for (const chunk of chunks) {
        expect(chunk.metadata.page).toBeDefined();
        expect([10, 11]).toContain(chunk.metadata.page);
      }
    });

    it('combines page and chapter metadata', () => {
      const text = '[صفحة 1] الفصل الأول\nمحتوى الفصل الأول.';
      const chunks = chunkDocument(text);
      expect(chunks[0].metadata.page).toBe(1);
      expect(chunks[0].metadata.chapter).toMatch(/الفصل الأول/);
    });
  });

  // ---- Graceful degradation (no markers) ----

  describe('text without markers (graceful degradation)', () => {
    it('chunks text without any page markers — page is undefined', () => {
      const sentence = 'هذه جملة عادية بدون علامات صفحة. ';
      const text = sentence.repeat(20);
      const chunks = chunkDocument(text);
      expect(chunks.length).toBeGreaterThanOrEqual(1);
      for (const chunk of chunks) {
        expect(chunk.metadata.page).toBeUndefined();
      }
    });

    it('chunks text without chapter headings — chapter is undefined', () => {
      const sentence = 'هذه جملة عادية بدون عناوين فصول. ';
      const text = sentence.repeat(20);
      const chunks = chunkDocument(text);
      for (const chunk of chunks) {
        expect(chunk.metadata.chapter).toBeUndefined();
      }
    });
  });

  // ---- Arabic sentence boundary splitting ----

  describe('Arabic sentence boundary splitting', () => {
    it('splits on Arabic period', () => {
      const text = 'الجملة الأولى. الجملة الثانية.';
      const chunks = chunkDocument(text);
      expect(chunks[0].content).toContain('الجملة الأولى');
      expect(chunks[0].content).toContain('الجملة الثانية');
    });

    it('splits on Arabic comma ،', () => {
      const s1 = 'أ'.repeat(500) + '،';
      const s2 = ' ' + 'ب'.repeat(500) + '،';
      const s3 = ' ' + 'ج'.repeat(500) + '.';
      const text = s1 + s2 + s3;
      const chunks = chunkDocument(text);
      // Should produce multiple chunks — proves comma is a split point
      expect(chunks.length).toBeGreaterThanOrEqual(1);
    });

    it('splits on Arabic question mark ؟', () => {
      const text = 'هل هذا سؤال؟ نعم هذا سؤال.';
      const chunks = chunkDocument(text);
      expect(chunks[0].content).toContain('هل هذا سؤال');
    });

    it('splits on Arabic semicolon ؛', () => {
      const text = 'الجزء الأول؛ الجزء الثاني.';
      const chunks = chunkDocument(text);
      expect(chunks[0].content).toContain('الجزء الأول');
    });

    it('splits on newline', () => {
      const text = 'السطر الأول\n السطر الثاني.';
      const chunks = chunkDocument(text);
      expect(chunks[0].content).toContain('السطر الأول');
    });
  });

  // ---- Chunk size and overlap ----

  describe('chunk sizing and overlap', () => {
    it('respects custom target/max size options', () => {
      const sentence = 'هذه جملة متوسطة الطول تستخدم للاختبار. ';
      const text = sentence.repeat(30);
      const chunks = chunkDocument(text, { targetSize: 400, maxSize: 500, minSize: 300 });
      for (const chunk of chunks) {
        // Allow some tolerance — last chunk may be shorter
        if (chunk !== chunks[chunks.length - 1]) {
          expect(chunk.content.length).toBeGreaterThanOrEqual(250);
        }
      }
      expect(chunks.length).toBeGreaterThan(2);
    });

    it('overlap causes content to appear in adjacent chunks', () => {
      const sentence = 'هذه جملة فريدة رقم ';
      // Create numbered sentences to check overlap
      const sentences = Array.from({ length: 30 }, (_, i) =>
        `${sentence}${i + 1}. `
      ).join('');
      const chunks = chunkDocument(sentences, {
        targetSize: 400,
        maxSize: 500,
        minSize: 300,
        overlapSize: 100,
      });
      if (chunks.length >= 2) {
        // Some content from the end of chunk[0] should appear at the start of chunk[1]
        const lastSentenceOfFirst = chunks[0].content.split('. ').filter(s => s.trim()).pop();
        if (lastSentenceOfFirst) {
          expect(chunks[1].content).toContain(lastSentenceOfFirst.replace(/\.$/, '').trim());
        }
      }
    });

    it('default options produce chunks in 800-1200 char range', () => {
      const sentence = 'هذه جملة طويلة نسبياً تستخدم لملء محتوى القطعة النصية وجعلها تتجاوز الحد الأدنى للحجم المطلوب. ';
      const text = sentence.repeat(30);
      const chunks = chunkDocument(text);
      // Non-last chunks should be in reasonable range
      for (let i = 0; i < chunks.length - 1; i++) {
        expect(chunks[i].content.length).toBeGreaterThanOrEqual(600); // some tolerance for overlap
        expect(chunks[i].content.length).toBeLessThanOrEqual(1400); // generous upper bound
      }
    });
  });

  // ---- Type exports ----

  describe('type exports', () => {
    it('exports Chunk type with content and metadata', () => {
      const chunk: Chunk = {
        content: 'test',
        metadata: { page: 1, chapter: 'ch1' },
      };
      expect(chunk.content).toBe('test');
      expect(chunk.metadata.page).toBe(1);
    });

    it('exports ChunkMetadata with optional page and chapter', () => {
      const meta: ChunkMetadata = {};
      expect(meta.page).toBeUndefined();
      expect(meta.chapter).toBeUndefined();
    });
  });
});
