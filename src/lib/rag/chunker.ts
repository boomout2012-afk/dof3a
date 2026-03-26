export interface ChunkMetadata {
  page?: number;
  chapter?: string;
}

export interface Chunk {
  content: string;
  metadata: ChunkMetadata;
}

export interface ChunkOptions {
  /** Target chunk size in characters. Default: 1000 */
  targetSize?: number;
  /** Maximum chunk size before forcing a split. Default: 1200 */
  maxSize?: number;
  /** Minimum chunk size (won't split below this unless at end). Default: 800 */
  minSize?: number;
  /** Overlap in characters carried from previous chunk. Default: 100 */
  overlapSize?: number;
}

const DEFAULT_OPTIONS: Required<ChunkOptions> = {
  targetSize: 1000,
  maxSize: 1200,
  minSize: 800,
  overlapSize: 100,
};

// --- Page marker patterns ---
// OCR-style: [صفحة 5] or [صفحة ٥]
const OCR_PAGE_MARKER = /\[صفحة\s+(\d+|[٠-٩]+)\]\s*/g;
// Digital PDF style: --- Page 5 --- or --- Page ٥ ---
const DIGITAL_PAGE_MARKER = /---\s*Page\s+(\d+|[٠-٩]+)\s*---\s*/gi;

// --- Chapter heading patterns ---
// الفصل الأول / الباب الثاني / الوحدة الثالثة (with ordinal or number)
// Masculine and feminine ordinals (الأول/الأولى, الثاني/الثانية, الثالث/الثالثة, etc.)
const ARABIC_ORDINALS =
  'الأول(?:ى)?|الثاني(?:ة)?|الثالث(?:ة)?|الرابع(?:ة)?|الخامس(?:ة)?|السادس(?:ة)?|السابع(?:ة)?|الثامن(?:ة)?|التاسع(?:ة)?|العاشر(?:ة)?' +
  '|الحادي(?:ة)? عشر(?:ة)?|الثاني(?:ة)? عشر(?:ة)?|الثالث(?:ة)? عشر(?:ة)?|الرابع(?:ة)? عشر(?:ة)?|الخامس(?:ة)? عشر(?:ة)?';
const CHAPTER_HEADING_RE = new RegExp(
  `(الفصل|الباب|الوحدة)\\s+(?:${ARABIC_ORDINALS}|\\d+|[٠-٩]+)(?:\\s*[:\\-–—]\\s*(.+))?`,
);

// Arabic sentence boundaries: split after Arabic/common punctuation followed by whitespace
const SENTENCE_BOUNDARY = /(?<=[.،؟!؛\n])\s+/;

/** Convert Eastern Arabic numerals (٠-٩) to Western Arabic (0-9) */
function easternToWestern(s: string): number {
  const western = s.replace(/[٠-٩]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x0660 + 48),
  );
  return parseInt(western, 10);
}

/** Parse a number that may be Eastern or Western Arabic */
function parsePageNumber(raw: string): number {
  if (/[٠-٩]/.test(raw)) return easternToWestern(raw);
  return parseInt(raw, 10);
}

interface PageAnnotation {
  position: number;
  page: number;
}

interface ChapterAnnotation {
  position: number;
  chapter: string;
}

/**
 * Scan text for page markers, record their positions and values,
 * then return cleaned text with markers stripped.
 */
function extractPageMarkers(text: string): {
  cleaned: string;
  markers: PageAnnotation[];
} {
  const markers: PageAnnotation[] = [];
  let cleaned = text;
  let offset = 0;

  // Collect OCR markers using exec loop (avoids matchAll spread TS target issues)
  const ocrRe = new RegExp(OCR_PAGE_MARKER.source, 'g');
  let ocrMatch: RegExpExecArray | null;
  while ((ocrMatch = ocrRe.exec(text)) !== null) {
    markers.push({
      position: ocrMatch.index - offset,
      page: parsePageNumber(ocrMatch[1]),
    });
    cleaned =
      cleaned.slice(0, ocrMatch.index - offset) +
      cleaned.slice(ocrMatch.index - offset + ocrMatch[0].length);
    offset += ocrMatch[0].length;
  }

  // Collect digital markers from the already-OCR-cleaned text
  const digitalText = cleaned;
  const digitalRe = new RegExp(DIGITAL_PAGE_MARKER.source, 'gi');
  let digitalMatch: RegExpExecArray | null;
  let digitalOffset = 0;
  while ((digitalMatch = digitalRe.exec(digitalText)) !== null) {
    markers.push({
      position: digitalMatch.index - digitalOffset,
      page: parsePageNumber(digitalMatch[1]),
    });
    cleaned =
      cleaned.slice(0, digitalMatch.index - digitalOffset) +
      cleaned.slice(digitalMatch.index - digitalOffset + digitalMatch[0].length);
    digitalOffset += digitalMatch[0].length;
  }

  // Sort by position in the cleaned text
  markers.sort((a, b) => a.position - b.position);
  return { cleaned, markers };
}

/**
 * Scan text for chapter headings. Does NOT strip them — chapter headings
 * are semantically meaningful and should remain in chunk content.
 */
function extractChapterHeadings(text: string): ChapterAnnotation[] {
  const annotations: ChapterAnnotation[] = [];
  // Scan line by line for chapter headings
  let pos = 0;
  const lines = text.split('\n');
  for (const line of lines) {
    const match = line.match(CHAPTER_HEADING_RE);
    if (match) {
      const heading = match[2] ? `${match[0]}` : match[0];
      annotations.push({
        position: pos,
        chapter: heading.trim(),
      });
    }
    pos += line.length + 1; // +1 for the \n
  }
  return annotations;
}

/** Split text into sentences respecting Arabic punctuation */
function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_BOUNDARY)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Determine the page number at a given character position using page markers.
 * Returns the page from the latest marker at or before `position`, or undefined.
 */
function pageAtPosition(
  position: number,
  markers: PageAnnotation[],
): number | undefined {
  let page: number | undefined;
  for (const m of markers) {
    if (m.position <= position) {
      page = m.page;
    } else {
      break;
    }
  }
  return page;
}

/**
 * Determine the chapter at a given character position using chapter annotations.
 * Returns the chapter from the latest heading at or before `position`, or undefined.
 */
function chapterAtPosition(
  position: number,
  annotations: ChapterAnnotation[],
): string | undefined {
  let chapter: string | undefined;
  for (const a of annotations) {
    if (a.position <= position) {
      chapter = a.chapter;
    } else {
      break;
    }
  }
  return chapter;
}

/**
 * Chunk a document into overlapping segments that respect Arabic sentence boundaries.
 * Extracts page and chapter metadata per chunk.
 *
 * - Page markers `[صفحة N]` and `--- Page N ---` are stripped from content.
 * - Chapter headings (`الفصل` / `الباب` / `الوحدة`) are detected but kept in content.
 * - Targets 800-1200 chars per chunk with configurable overlap.
 * - When overlap crosses a page boundary, the page at chunk start is used.
 */
export function chunkDocument(
  text: string,
  options?: ChunkOptions,
): Chunk[] {
  if (!text || text.trim().length === 0) return [];

  const opts = { ...DEFAULT_OPTIONS, ...options };

  // Extract chapter headings from original text (before stripping page markers)
  const chapterAnnotations = extractChapterHeadings(text);

  // Extract page markers and strip from text
  const { cleaned, markers: pageMarkers } = extractPageMarkers(text);

  // We need to map cleaned-text positions back to original-text positions
  // for chapter lookup. Since page markers are stripped, chapter positions
  // may shift. Re-extract chapters from cleaned text for accuracy.
  const cleanedChapterAnnotations = extractChapterHeadings(cleaned);

  const sentences = splitSentences(cleaned);
  if (sentences.length === 0) return [];

  // Build a position map: for each sentence, track its start position in cleaned text
  const sentencePositions: number[] = [];
  let searchFrom = 0;
  for (const sentence of sentences) {
    const idx = cleaned.indexOf(sentence, searchFrom);
    sentencePositions.push(idx >= 0 ? idx : searchFrom);
    searchFrom = (idx >= 0 ? idx : searchFrom) + sentence.length;
  }

  const chunks: Chunk[] = [];
  let i = 0;

  while (i < sentences.length) {
    let chunkContent = sentences[i];
    const chunkStartPos = sentencePositions[i];
    let j = i + 1;

    // Accumulate sentences up to the target/max size
    while (j < sentences.length) {
      const candidate = chunkContent + ' ' + sentences[j];
      if (candidate.length > opts.maxSize && chunkContent.length >= opts.minSize) {
        break;
      }
      chunkContent = candidate;
      j++;
      // If we've passed the target and have enough, stop accumulating
      if (chunkContent.length >= opts.targetSize) {
        break;
      }
    }

    const page = pageAtPosition(chunkStartPos, pageMarkers);
    const chapter = chapterAtPosition(
      chunkStartPos,
      cleanedChapterAnnotations,
    );

    chunks.push({
      content: chunkContent.trim(),
      metadata: {
        ...(page !== undefined && { page }),
        ...(chapter !== undefined && { chapter }),
      },
    });

    // Advance index, accounting for overlap
    if (j >= sentences.length) break;

    // For overlap: step back to include some sentences from the end of this chunk
    // Find the overlap point by walking backward from j
    let overlapChars = 0;
    let overlapStart = j;
    for (let k = j - 1; k > i; k--) {
      overlapChars += sentences[k].length + 1; // +1 for space
      if (overlapChars >= opts.overlapSize) {
        overlapStart = k;
        break;
      }
    }
    i = overlapStart;
  }

  return chunks;
}
