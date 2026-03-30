/**
 * Unified textbook + exam guide ingestion pipeline for Dof3a (دفعة).
 *
 * Replaces both ingest.mjs and ocr-ingest.mjs with a single TypeScript script.
 * - 25 textbooks mapped to 17 subjects:
 *   - 3 digital PDFs (biology, geography, history): extracts text via pdfjs-dist
 *   - 22 scanned textbooks: reads Gemini PDF vision extractions from
 *     data/gemini-extractions/{name}.txt (skips files without extraction)
 * - Exam guide (data/exam_guide_full.txt): split by page ranges into per-subject
 *   sections, chunked and ingested as file_type 'exam_guide'
 * - Chunks via S02 semantic chunker (chunkDocument)
 * - Embeds via S01 embedding pipeline (embedText → Gemini text-embedding-004)
 * - Stores in Supabase (documents + chunks tables with pgvector embeddings)
 *
 * Usage:
 *   npx tsx scripts/ingest.ts                # Process all 25 textbooks + exam guide
 *   npx tsx scripts/ingest.ts --dry-run      # Parse + chunk only, no DB writes
 *   npx tsx scripts/ingest.ts --help         # Show usage
 */

import dotenv from "dotenv";
import { readFileSync, existsSync } from "fs";
import { join, basename, dirname } from "path";
import { fileURLToPath } from "url";

// Load .env.local for Supabase credentials and other env vars
dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local") });
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chunkDocument, type Chunk } from "@/lib/rag/chunker";
import { embedText } from "@/lib/rag/embeddings";

// pdfjs-dist uses top-level await in ESM — must be dynamically imported
// to avoid tsx/esbuild CJS transform errors.
async function loadPdfjs() {
  const mod = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return mod;
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, "..", "data", "textbooks");
const GEMINI_DIR = join(__dirname, "..", "data", "gemini-extractions");

// ---------------------------------------------------------------------------
// Subject mapping (filename → subject key → English name for DB lookup)
// ---------------------------------------------------------------------------
const FILE_TO_SUBJECT: Record<string, string> = {
  // Common subjects
  "islamic_studies.pdf": "islamic",
  "arabic_literature.pdf": "arabic",
  "arabic_rhetoric.pdf": "arabic",
  "arabic_grammar.pdf": "arabic",
  "arabic_special.pdf": "arabic",
  "linguistic_studies.pdf": "arabic",
  "english.pdf": "english",
  // Sciences path
  "math_specialized_1.pdf": "math",
  "math_specialized_2.pdf": "math",
  "physics.pdf": "physics",
  "chemistry.pdf": "chemistry",
  "biology.pdf": "biology",
  "biology_ar.pdf": "biology",
  "computer_science.pdf": "computer_science",
  "engineering.pdf": "engineering",
  "family_science.pdf": "family_science",
  // Arts path
  "math_basic.pdf": "math_basic",
  "geography.pdf": "geography",
  "history.pdf": "history",
  "islamic_studies_adv.pdf": "islamic_studies",
  "french.pdf": "french",
  // Shared elective — arts & design (multi-chapter book)
  "arts_ch1.pdf": "arts_design",
  "arts_ch2.pdf": "arts_design",
  "arts_ch3.pdf": "arts_design",
  "arts_ch4.pdf": "arts_design",
  "arts_appendix.pdf": "arts_design",
};

const SUBJECT_NAMES: Record<string, string> = {
  // Common
  islamic: "Islamic Studies",
  arabic: "Arabic Language",
  english: "English Language",
  // Sciences mandatory
  math: "Mathematics",
  physics: "Physics",
  chemistry: "Chemistry",
  // Sciences electives
  biology: "Biology",
  computer_science: "Computer Science",
  engineering: "Engineering",
  family_science: "Family Science",
  // Arts mandatory
  math_basic: "Basic Mathematics",
  geography: "Geography",
  history: "History",
  // Arts electives
  islamic_studies: "Islamic Studies Advanced",
  english_literature: "English Literature",
  french: "French",
  // Shared elective
  arts_design: "Arts & Design",
};

/** Files with clean digital text extraction via pdfjs (rest use Gemini extraction) */
const GOOD_PDFJS = new Set(["biology.pdf", "geography.pdf", "history.pdf"]);

/** All 25 PDF filenames in processing order */
const ALL_FILES = Object.keys(FILE_TO_SUBJECT);

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const CLEAR = args.includes("--clear");
const GUIDE_ONLY = args.includes("--guide-only");
const HELP = args.includes("--help") || args.includes("-h");

// --file <pattern> — process only files whose name contains the pattern
const fileFilterIdx = args.indexOf("--file");
const FILE_FILTER = fileFilterIdx !== -1 ? args[fileFilterIdx + 1] ?? null : null;

if (HELP) {
  console.log(`
Dof3a Textbook + Exam Guide Ingestion Pipeline

Usage:
  npx tsx scripts/ingest.ts                     Process all 25 textbooks + exam guide
  npx tsx scripts/ingest.ts --dry-run            Parse + chunk only, no DB/embedding writes
  npx tsx scripts/ingest.ts --force              Try pdfjs fallback when Gemini extraction is missing (don't skip)
  npx tsx scripts/ingest.ts --clear              Wipe ALL existing chunks + documents before ingesting (clean slate)
  npx tsx scripts/ingest.ts --file <pattern>     Process only files matching pattern (e.g. --file math)
  npx tsx scripts/ingest.ts --guide-only         Ingest only the exam guide (skip textbooks)
  npx tsx scripts/ingest.ts --help               Show this help

Flags can be combined:
  npx tsx scripts/ingest.ts --clear --force --dry-run
  npx tsx scripts/ingest.ts --clear --file physics

Environment variables:
  NEXT_PUBLIC_SUPABASE_URL     Supabase project URL
  SUPABASE_SERVICE_ROLE_KEY    Supabase service role key (bypasses RLS)
`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Supabase client (service role — bypasses RLS for ingestion)
// ---------------------------------------------------------------------------
function createSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment"
    );
  }
  return createClient(url, key);
}

// ---------------------------------------------------------------------------
// Subject UUID cache (avoids repeated DB queries)
// ---------------------------------------------------------------------------
const subjectUUIDCache = new Map<string, string>();

async function getSubjectUUID(
  supabase: SupabaseClient,
  subjectKey: string
): Promise<string | null> {
  if (subjectUUIDCache.has(subjectKey)) {
    return subjectUUIDCache.get(subjectKey)!;
  }

  const targetName = SUBJECT_NAMES[subjectKey];
  if (!targetName) return null;

  const { data, error } = await supabase
    .from("subjects")
    .select("id, name_en")
    .eq("name_en", targetName)
    .single();

  if (error || !data) {
    console.error(`  ⚠ Subject lookup failed for "${targetName}": ${error?.message ?? "not found"}`);
    return null;
  }

  subjectUUIDCache.set(subjectKey, data.id);
  return data.id;
}

// ---------------------------------------------------------------------------
// Text extraction: Gemini PDF vision extraction (higher quality than OCR)
// ---------------------------------------------------------------------------
function readGeminiExtraction(filename: string): string | null {
  const stem = basename(filename, ".pdf");
  const geminiPath = join(GEMINI_DIR, `${stem}.txt`);
  if (!existsSync(geminiPath)) {
    return null;
  }
  const text = readFileSync(geminiPath, "utf-8");
  if (text.length < 200) {
    console.error(`  ⚠ Gemini extraction too short (${text.length} chars), skipping`);
    return null;
  }
  return text;
}

// ---------------------------------------------------------------------------
// Text extraction: pdfjs for digital PDFs
// ---------------------------------------------------------------------------
async function extractPdfText(filepath: string): Promise<string | null> {
  try {
    const { getDocument } = await loadPdfjs();
    const buffer = readFileSync(filepath);
    const uint8 = new Uint8Array(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength
    );
    const pdf = await getDocument({ data: uint8, useSystemFonts: true }).promise;
    const pageTexts: string[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pageText = (content.items as any[])
        .map((item) => item.str as string)
        .join(" ");
      if (pageText.trim()) {
        // Inject digital page marker — the S02 chunker recognizes this format
        pageTexts.push(`--- Page ${i} ---\n${pageText}`);
      }
      page.cleanup();
    }

    pdf.destroy();

    const fullText = pageTexts.join("\n\n");
    if (fullText.length < 200) {
      console.error(`  ⚠ pdfjs extracted too little text (${fullText.length} chars)`);
      return null;
    }
    return fullText;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  ✗ pdfjs extraction failed: ${msg}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const EMBED_RETRY_BACKOFF = [3, 8, 15, 30, 60]; // seconds

// ---------------------------------------------------------------------------
// Embedding batching (batch of 5, individual embedText calls per K001)
// With network retry for unstable connections.
// ---------------------------------------------------------------------------
async function embedChunkBatch(
  chunks: Chunk[],
  startIdx: number,
  totalCount: number
): Promise<(number[] | null)[]> {
  const results: (number[] | null)[] = [];
  for (let i = 0; i < chunks.length; i++) {
    let embedding: number[] | null = null;
    for (let attempt = 0; attempt < EMBED_RETRY_BACKOFF.length; attempt++) {
      try {
        embedding = await embedText(chunks[i].content);
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt < EMBED_RETRY_BACKOFF.length - 1) {
          const waitSec = EMBED_RETRY_BACKOFF[attempt];
          process.stdout.write(
            `\n  ⚠ Embedding retry chunk ${startIdx + i + 1}/${totalCount} in ${waitSec}s: ${msg}`
          );
          await sleep(waitSec * 1000);
        } else {
          console.error(
            `\n  ❌ Embedding failed for chunk ${startIdx + i + 1}/${totalCount} after ${EMBED_RETRY_BACKOFF.length} attempts: ${msg}`
          );
        }
      }
    }
    results.push(embedding);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Per-file ingestion
// ---------------------------------------------------------------------------

interface FileStats {
  filename: string;
  subjectKey: string;
  textLength: number;
  chunkCount: number;
  embeddingsGenerated: number;
  chunksStored: number;
  skipped: boolean;
  error?: string;
}

async function ingestFile(
  filename: string,
  subjectKey: string,
  supabase: SupabaseClient
): Promise<FileStats> {
  const stats: FileStats = {
    filename,
    subjectKey,
    textLength: 0,
    chunkCount: 0,
    embeddingsGenerated: 0,
    chunksStored: 0,
    skipped: false,
  };

  console.log(`\n📖 Processing: ${filename} (subject: ${subjectKey})`);

  // --- Step 1: Extract text ---
  let text: string | null;
  if (GOOD_PDFJS.has(filename)) {
    console.log("  📄 Using pdfjs extraction (digital PDF)");
    text = await extractPdfText(join(DATA_DIR, filename));
  } else {
    // Gemini PDF vision extraction only — no OCR fallback
    text = readGeminiExtraction(filename);
    if (text) {
      console.log("  🤖 Using Gemini PDF vision extraction");
    } else {
      console.log("  ⏭️  Skipped — no Gemini extraction available");
    }
  }

  // --force: fall back to pdfjs extraction when Gemini extraction is missing
  if (!text && FORCE && !GOOD_PDFJS.has(filename)) {
    const pdfPath = join(DATA_DIR, filename);
    if (existsSync(pdfPath)) {
      console.log("  🔄 --force: falling back to pdfjs extraction");
      text = await extractPdfText(pdfPath);
    } else {
      console.log("  ⚠ --force: PDF file not on disk either, cannot extract");
    }
  }

  if (!text) {
    stats.skipped = true;
    stats.error = "No text extracted";
    return stats;
  }
  stats.textLength = text.length;
  console.log(`  📊 Text: ${text.length.toLocaleString()} chars`);

  // --- Step 2: Chunk via S02 chunker (K004: pass markers intact) ---
  const chunks = chunkDocument(text);
  stats.chunkCount = chunks.length;
  console.log(`  🔪 Chunks: ${chunks.length}`);

  if (chunks.length === 0) {
    stats.skipped = true;
    stats.error = "No chunks produced";
    return stats;
  }

  if (DRY_RUN) {
    console.log("  🏜️  Dry run — skipping embeddings and DB writes");
    // Log sample chunk metadata
    const sample = chunks[0];
    console.log(
      `  📋 Sample chunk: ${sample.content.slice(0, 80)}...`
    );
    console.log(
      `     metadata: page=${sample.metadata.page ?? "?"}, chapter=${sample.metadata.chapter ?? "none"}`
    );
    return stats;
  }

  // --- Step 3: Resolve subject UUID ---
  const subjectId = await getSubjectUUID(supabase, subjectKey);
  if (!subjectId) {
    stats.skipped = true;
    stats.error = `Subject UUID not found for "${subjectKey}"`;
    return stats;
  }

  // --- Step 4: Clean-and-replace — delete existing documents for this file ---
  // Skip when --clear was used (DB already wiped)
  const docTitle = filename.replace(".pdf", "").replace(/_/g, " ");
  if (!CLEAR) {
    const { data: oldDocs } = await supabase
      .from("documents")
      .select("id")
      .eq("subject_id", subjectId)
      .eq("title", docTitle);

    if (oldDocs && oldDocs.length > 0) {
      for (const d of oldDocs) {
        await supabase.from("chunks").delete().eq("document_id", d.id);
        await supabase.from("documents").delete().eq("id", d.id);
      }
      console.log(`  🗑️  Deleted ${oldDocs.length} old document(s) for "${docTitle}"`);
    }
  }

  // --- Step 5: Create document row ---
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .insert({
      title: docTitle,
      subject_id: subjectId,
      file_type: "textbook",
      source_url: filename,
    })
    .select("id")
    .single();

  if (docErr || !doc) {
    stats.skipped = true;
    stats.error = `Document insert failed: ${docErr?.message ?? "no data returned"}`;
    console.error(`  ✗ ${stats.error}`);
    return stats;
  }

  // --- Step 6: Embed and store chunks in batches of 5 ---
  const BATCH_SIZE = 5;
  let stored = 0;
  let embedded = 0;

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const embeddings = await embedChunkBatch(batch, i, chunks.length);

    const rows: Array<{
      document_id: string;
      subject_id: string;
      content: string;
      embedding: number[];
      chapter: string | null;
      page_number: number | null;
    }> = [];

    for (let j = 0; j < batch.length; j++) {
      const emb = embeddings[j];
      if (!emb) continue; // skip failed embeddings
      embedded++;
      rows.push({
        document_id: doc.id,
        subject_id: subjectId,
        content: batch[j].content,
        embedding: emb,
        chapter: batch[j].metadata.chapter ?? null,
        page_number: batch[j].metadata.page ?? null,
      });
    }

    if (rows.length > 0) {
      const { error } = await supabase.from("chunks").insert(rows);
      if (error) {
        console.error(`\n  ✗ Chunk insert error (batch ${Math.floor(i / BATCH_SIZE) + 1}): ${error.message}`);
      } else {
        stored += rows.length;
      }
    }

    process.stdout.write(
      `\r  💾 Progress: ${stored}/${chunks.length} stored, ${embedded}/${chunks.length} embedded`
    );
  }

  stats.embeddingsGenerated = embedded;
  stats.chunksStored = stored;
  console.log(
    `\n  ✓ Done: ${stored} chunks stored (${embedded} embedded)`
  );

  return stats;
}

// ---------------------------------------------------------------------------
// Exam guide page-range-to-subject mapping (from guide table of contents)
// ---------------------------------------------------------------------------
interface ExamGuideSection {
  startPage: number;
  endPage: number;
  subject: string;
}

const EXAM_GUIDE_SECTIONS: ExamGuideSection[] = [
  { startPage: 5, endPage: 7, subject: "islamic" },
  // pages 8-15: Christian Education — SKIP
  { startPage: 16, endPage: 23, subject: "arabic" },
  { startPage: 24, endPage: 34, subject: "english" },
  { startPage: 35, endPage: 42, subject: "math_basic" },
  { startPage: 43, endPage: 46, subject: "math" },
  { startPage: 47, endPage: 52, subject: "chemistry" },
  { startPage: 53, endPage: 63, subject: "physics" },
  { startPage: 64, endPage: 87, subject: "geography" },
  { startPage: 88, endPage: 104, subject: "history" },
  { startPage: 105, endPage: 112, subject: "biology" },
  { startPage: 113, endPage: 117, subject: "computer_science" },
  { startPage: 118, endPage: 122, subject: "engineering" },
  { startPage: 123, endPage: 125, subject: "islamic_studies" },
  { startPage: 126, endPage: 131, subject: "english_literature" },
  { startPage: 132, endPage: 134, subject: "arts_design" },
  { startPage: 135, endPage: 141, subject: "family_science" },
  { startPage: 142, endPage: 147, subject: "french" },
];

// ---------------------------------------------------------------------------
// Exam guide ingestion
// ---------------------------------------------------------------------------
interface ExamGuideStats {
  subject: string;
  pageRange: string;
  textLength: number;
  chunkCount: number;
  embeddingsGenerated: number;
  chunksStored: number;
  skipped: boolean;
  error?: string;
}

async function ingestExamGuide(
  supabase: SupabaseClient | null
): Promise<ExamGuideStats[]> {
  const guidePath = join(__dirname, "..", "data", "exam_guide_full.txt");
  if (!existsSync(guidePath)) {
    console.log("\n⚠ Exam guide not found at data/exam_guide_full.txt — skipping");
    return [];
  }

  console.log("\n" + "─".repeat(60));
  console.log("📋 EXAM GUIDE INGESTION");
  console.log("─".repeat(60));

  const guideText = readFileSync(guidePath, "utf-8");

  // Parse pages into a map: pageNum → pageText
  const pageMap = new Map<number, string>();
  const pageSegments = guideText.split(/(?=--- Page \d+ ---)/);
  for (const segment of pageSegments) {
    const headerMatch = segment.match(/^--- Page (\d+) ---\n?/);
    if (headerMatch) {
      const pageNum = parseInt(headerMatch[1], 10);
      const pageContent = segment.slice(headerMatch[0].length).trim();
      if (pageContent) {
        pageMap.set(pageNum, pageContent);
      }
    }
  }
  console.log(`  📄 Parsed ${pageMap.size} pages from exam guide`);

  const allStats: ExamGuideStats[] = [];

  for (const section of EXAM_GUIDE_SECTIONS) {
    const stats: ExamGuideStats = {
      subject: section.subject,
      pageRange: `${section.startPage}-${section.endPage}`,
      textLength: 0,
      chunkCount: 0,
      embeddingsGenerated: 0,
      chunksStored: 0,
      skipped: false,
    };

    // Concatenate pages for this section
    const sectionPages: string[] = [];
    for (let p = section.startPage; p <= section.endPage; p++) {
      const pageText = pageMap.get(p);
      if (pageText) {
        sectionPages.push(`--- Page ${p} ---\n${pageText}`);
      }
    }

    if (sectionPages.length === 0) {
      stats.skipped = true;
      stats.error = "No page content found";
      allStats.push(stats);
      continue;
    }

    const sectionText = sectionPages.join("\n\n");
    stats.textLength = sectionText.length;

    // Chunk via S02 chunker (K004: pass text directly, page markers auto-detected)
    const chunks = chunkDocument(sectionText);
    stats.chunkCount = chunks.length;

    console.log(
      `\n  📖 exam_guide_${section.subject} (pages ${section.startPage}-${section.endPage}): ` +
      `${sectionText.length.toLocaleString()} chars → ${chunks.length} chunks`
    );

    if (chunks.length === 0) {
      stats.skipped = true;
      stats.error = "No chunks produced";
      allStats.push(stats);
      continue;
    }

    if (DRY_RUN) {
      console.log("     🏜️  Dry run — skipping embeddings and DB writes");
      allStats.push(stats);
      continue;
    }

    // Resolve subject UUID
    const subjectId = await getSubjectUUID(supabase!, section.subject);
    if (!subjectId) {
      stats.skipped = true;
      stats.error = `Subject UUID not found for "${section.subject}"`;
      allStats.push(stats);
      continue;
    }

    // Clean-and-replace: delete existing exam guide document for this subject
    // Skip when --clear was used (DB already wiped)
    const docTitle = `exam_guide_${section.subject}`;
    if (!CLEAR) {
      const { data: oldDocs } = await supabase!
        .from("documents")
        .select("id")
        .eq("subject_id", subjectId)
        .eq("title", docTitle);

      if (oldDocs && oldDocs.length > 0) {
        for (const d of oldDocs) {
          await supabase!.from("chunks").delete().eq("document_id", d.id);
          await supabase!.from("documents").delete().eq("id", d.id);
        }
        console.log(`     🗑️  Deleted ${oldDocs.length} old exam guide doc(s)`);
      }
    }

    // Create document row
    const { data: doc, error: docErr } = await supabase!
      .from("documents")
      .insert({
        title: docTitle,
        subject_id: subjectId,
        file_type: "exam_guide",
        source_url: "exam_guide_full.txt",
      })
      .select("id")
      .single();

    if (docErr || !doc) {
      stats.skipped = true;
      stats.error = `Document insert failed: ${docErr?.message ?? "no data returned"}`;
      console.error(`     ✗ ${stats.error}`);
      allStats.push(stats);
      continue;
    }

    // Embed and store chunks (same batching as textbook pipeline)
    const BATCH_SIZE = 5;
    let stored = 0;
    let embedded = 0;

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      const embeddings = await embedChunkBatch(batch, i, chunks.length);

      const rows: Array<{
        document_id: string;
        subject_id: string;
        content: string;
        embedding: number[];
        chapter: string | null;
        page_number: number | null;
      }> = [];

      for (let j = 0; j < batch.length; j++) {
        const emb = embeddings[j];
        if (!emb) continue;
        embedded++;
        rows.push({
          document_id: doc.id,
          subject_id: subjectId,
          content: batch[j].content,
          embedding: emb,
          chapter: batch[j].metadata.chapter ?? null,
          page_number: batch[j].metadata.page ?? null,
        });
      }

      if (rows.length > 0) {
        const { error } = await supabase!.from("chunks").insert(rows);
        if (error) {
          console.error(`\n     ✗ Chunk insert error: ${error.message}`);
        } else {
          stored += rows.length;
        }
      }
    }

    stats.embeddingsGenerated = embedded;
    stats.chunksStored = stored;
    console.log(`     ✓ ${stored} chunks stored (${embedded} embedded)`);
    allStats.push(stats);
  }

  return allStats;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("🚀 Dof3a Textbook + Exam Guide Ingestion Pipeline");
  console.log(`   Mode: ${DRY_RUN ? "DRY RUN (no DB writes)" : "LIVE"}`);
  if (FORCE) console.log("   --force: pdfjs fallback enabled for missing Gemini extractions");
  if (CLEAR) console.log("   --clear: will wipe ALL existing chunks + documents before ingesting");

  // Apply --file filter if provided
  const filesToProcess = FILE_FILTER
    ? ALL_FILES.filter((f) => f.includes(FILE_FILTER))
    : ALL_FILES;

  if (FILE_FILTER) {
    if (filesToProcess.length === 0) {
      console.error(`❌ No files match pattern "${FILE_FILTER}". Available: ${ALL_FILES.join(", ")}`);
      process.exit(1);
    }
    console.log(`   --file filter: "${FILE_FILTER}" → ${filesToProcess.length} file(s): ${filesToProcess.join(", ")}`);
  }
  console.log(`   Files: ${filesToProcess.length} textbook(s)${FILE_FILTER ? "" : " + exam guide"}\n`);

  // Validate PDF existence — only hard-fail for GOOD_PDFJS files (digital PDFs
  // that we extract directly). All others use Gemini extractions, and the
  // processing loop already handles missing extractions gracefully.
  const requiredPdfs = filesToProcess.filter((f) => GOOD_PDFJS.has(f));
  const missingRequired = requiredPdfs.filter(
    (f) => !existsSync(join(DATA_DIR, f))
  );
  if (missingRequired.length > 0) {
    console.error(`❌ Missing required digital PDFs: ${missingRequired.join(", ")}`);
    console.error("   These PDFs are needed for pdfjs text extraction.");
    process.exit(1);
  }

  // Warn about missing non-essential PDFs (Gemini-extracted ones)
  const optionalMissing = filesToProcess.filter(
    (f) => !GOOD_PDFJS.has(f) && !existsSync(join(DATA_DIR, f))
  );
  if (optionalMissing.length > 0) {
    console.log(`   ⚠ ${optionalMissing.length} optional PDFs not on disk (will use Gemini extractions if available):`);
    console.log(`     ${optionalMissing.join(", ")}`);
  }

  // Report Gemini extraction coverage for scanned files
  const scannedFiles = filesToProcess.filter((f) => !GOOD_PDFJS.has(f));
  const withGemini = scannedFiles.filter(
    (f) => existsSync(join(GEMINI_DIR, `${basename(f, ".pdf")}.txt`))
  );
  const withoutGemini = scannedFiles.filter(
    (f) => !existsSync(join(GEMINI_DIR, `${basename(f, ".pdf")}.txt`))
  );
  console.log(`   Gemini extractions: ${withGemini.length}/${scannedFiles.length} scanned files`);
  if (withoutGemini.length > 0) {
    if (FORCE) {
      console.log(`   🔄 Will attempt pdfjs fallback for: ${withoutGemini.map(f => basename(f, ".pdf")).join(", ")}`);
    } else {
      console.log(`   ⚠ Will skip (no extraction, use --force for pdfjs fallback): ${withoutGemini.map(f => basename(f, ".pdf")).join(", ")}`);
    }
  }

  let supabase: SupabaseClient | null = null;
  if (!DRY_RUN) {
    supabase = createSupabaseAdmin();
    console.log("✓ Supabase client initialized\n");

    // --- --clear: wipe all existing chunks and documents ---
    if (CLEAR) {
      console.log("🗑️  --clear: Wiping all existing chunks and documents...");

      // Delete all chunks first (FK dependency on documents)
      const { error: chunksErr, count: chunksCount } = await supabase
        .from("chunks")
        .delete({ count: "exact" })
        .neq("id", "00000000-0000-0000-0000-000000000000"); // match all rows

      if (chunksErr) {
        console.error(`   ✗ Failed to delete chunks: ${chunksErr.message}`);
        process.exit(1);
      }
      console.log(`   ✓ Deleted ${chunksCount ?? "all"} chunks`);

      // Delete all documents
      const { error: docsErr, count: docsCount } = await supabase
        .from("documents")
        .delete({ count: "exact" })
        .neq("id", "00000000-0000-0000-0000-000000000000"); // match all rows

      if (docsErr) {
        console.error(`   ✗ Failed to delete documents: ${docsErr.message}`);
        process.exit(1);
      }
      console.log(`   ✓ Deleted ${docsCount ?? "all"} documents`);
      console.log("   ✓ Database cleared — starting fresh\n");
    }
  }

  const allStats: FileStats[] = [];

  if (!GUIDE_ONLY) {
    for (const filename of filesToProcess) {
      const subjectKey = FILE_TO_SUBJECT[filename];
      const fileStats = await ingestFile(filename, subjectKey, supabase!);
      allStats.push(fileStats);
    }
  } else {
    console.log("\n⏭️  --guide-only: skipping textbook ingestion");
  }

  // --- Summary ---
  console.log("\n" + "=".repeat(60));
  console.log("📊 INGESTION SUMMARY — TEXTBOOKS");
  console.log("=".repeat(60));

  let totalChunks = 0;
  let totalEmbeddings = 0;
  let totalStored = 0;
  let skipped = 0;

  for (const s of allStats) {
    const status = s.skipped
      ? `⚠ SKIPPED (${s.error})`
      : `✓ ${s.chunksStored} chunks stored`;
    console.log(
      `  ${s.filename.padEnd(28)} ${s.textLength.toLocaleString().padStart(8)} chars → ${String(s.chunkCount).padStart(4)} chunks  ${status}`
    );
    totalChunks += s.chunkCount;
    totalEmbeddings += s.embeddingsGenerated;
    totalStored += s.chunksStored;
    if (s.skipped) skipped++;
  }

  console.log("─".repeat(60));
  console.log(`  Textbooks: ${totalChunks} chunks, ${totalEmbeddings} embeddings, ${totalStored} stored`);
  if (skipped > 0) console.log(`  ⚠ ${skipped} textbook(s) skipped`);

  // --- Exam guide (skip when --file filter is active) ---
  const examStats = (FILE_FILTER && !GUIDE_ONLY) ? [] : await ingestExamGuide(supabase);

  if (examStats.length > 0) {
    console.log("\n" + "=".repeat(60));
    console.log("📊 INGESTION SUMMARY — EXAM GUIDE");
    console.log("=".repeat(60));

    let examChunks = 0;
    let examEmbeddings = 0;
    let examStored = 0;
    let examSkipped = 0;

    for (const s of examStats) {
      const status = s.skipped
        ? `⚠ SKIPPED (${s.error})`
        : `✓ ${s.chunksStored} chunks stored`;
      console.log(
        `  exam_guide_${s.subject.padEnd(20)} pages ${s.pageRange.padEnd(7)} ${s.textLength.toLocaleString().padStart(8)} chars → ${String(s.chunkCount).padStart(4)} chunks  ${status}`
      );
      examChunks += s.chunkCount;
      examEmbeddings += s.embeddingsGenerated;
      examStored += s.chunksStored;
      if (s.skipped) examSkipped++;
    }

    console.log("─".repeat(60));
    console.log(`  Exam guide: ${examChunks} chunks, ${examEmbeddings} embeddings, ${examStored} stored`);
    if (examSkipped > 0) console.log(`  ⚠ ${examSkipped} exam guide section(s) skipped`);

    totalChunks += examChunks;
    totalEmbeddings += examEmbeddings;
    totalStored += examStored;
  }

  console.log("\n" + "=".repeat(60));
  console.log(`  TOTAL: ${totalChunks} chunks, ${totalEmbeddings} embeddings, ${totalStored} stored`);
  console.log(DRY_RUN ? "\n🏜️  Dry run complete (no data written)" : "\n✅ Ingestion complete!");
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
