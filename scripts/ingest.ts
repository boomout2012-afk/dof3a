/**
 * Unified textbook ingestion pipeline for Dof3a (دفعة).
 *
 * Replaces both ingest.mjs and ocr-ingest.mjs with a single TypeScript script.
 * - 11 scanned textbooks: reads Gemini PDF vision extractions from
 *   data/gemini-extractions/{name}.txt (skips files without extraction)
 * - 3 digital PDFs (biology, geography, history): extracts text via pdfjs-dist
 * - Chunks via S02 semantic chunker (chunkDocument)
 * - Embeds via S01 embedding pipeline (embedText → Gemini text-embedding-004)
 * - Stores in Supabase (documents + chunks tables with pgvector embeddings)
 *
 * Usage:
 *   npx tsx scripts/ingest.ts                # Process all 14 textbooks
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
  "islamic_studies.pdf": "islamic",
  "arabic_literature.pdf": "arabic",
  "arabic_rhetoric.pdf": "arabic",
  "arabic_grammar.pdf": "arabic",
  "english.pdf": "english",
  "math_specialized_1.pdf": "math",
  "math_specialized_2.pdf": "math",
  "math_basic.pdf": "math",
  "physics.pdf": "physics",
  "chemistry.pdf": "chemistry",
  "biology.pdf": "biology",
  "geography.pdf": "geography",
  "history.pdf": "history",
  "business.pdf": "business",
};

const SUBJECT_NAMES: Record<string, string> = {
  islamic: "Islamic Studies",
  arabic: "Arabic Language",
  english: "English Language",
  math: "Mathematics",
  physics: "Physics",
  chemistry: "Chemistry",
  biology: "Biology",
  geography: "Geography",
  history: "History",
  business: "Business Administration",
};

/** Files with clean digital text extraction via pdfjs (rest use Gemini extraction) */
const GOOD_PDFJS = new Set(["biology.pdf", "geography.pdf", "history.pdf"]);

/** All 14 PDF filenames in processing order */
const ALL_FILES = Object.keys(FILE_TO_SUBJECT);

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const HELP = args.includes("--help") || args.includes("-h");

if (HELP) {
  console.log(`
Dof3a Textbook Ingestion Pipeline

Usage:
  npx tsx scripts/ingest.ts              Process all 14 textbooks
  npx tsx scripts/ingest.ts --dry-run    Parse + chunk only, no DB/embedding writes
  npx tsx scripts/ingest.ts --help       Show this help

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
  // We delete by matching title (since multiple files map to the same subject)
  const docTitle = filename.replace(".pdf", "").replace(/_/g, " ");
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
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("🚀 Dof3a Textbook Ingestion Pipeline");
  console.log(`   Mode: ${DRY_RUN ? "DRY RUN (no DB writes)" : "LIVE"}`);
  console.log(`   Files: ${ALL_FILES.length} textbooks\n`);

  // Validate all PDFs exist (early fail)
  const missing = ALL_FILES.filter(
    (f) => !existsSync(join(DATA_DIR, f))
  );
  if (missing.length > 0) {
    console.error(`❌ Missing PDFs: ${missing.join(", ")}`);
    console.error("   Run the textbook download script first.");
    process.exit(1);
  }

  // Report Gemini extraction coverage for scanned files
  const scannedFiles = ALL_FILES.filter((f) => !GOOD_PDFJS.has(f));
  const withGemini = scannedFiles.filter(
    (f) => existsSync(join(GEMINI_DIR, `${basename(f, ".pdf")}.txt`))
  );
  const withoutGemini = scannedFiles.filter(
    (f) => !existsSync(join(GEMINI_DIR, `${basename(f, ".pdf")}.txt`))
  );
  console.log(`   Gemini extractions: ${withGemini.length}/${scannedFiles.length} scanned files`);
  if (withoutGemini.length > 0) {
    console.log(`   ⚠ Will skip (no extraction): ${withoutGemini.map(f => basename(f, ".pdf")).join(", ")}`);
  }

  let supabase: SupabaseClient | null = null;
  if (!DRY_RUN) {
    supabase = createSupabaseAdmin();
    console.log("✓ Supabase client initialized\n");
  }

  const allStats: FileStats[] = [];

  for (const filename of ALL_FILES) {
    const subjectKey = FILE_TO_SUBJECT[filename];
    const fileStats = await ingestFile(filename, subjectKey, supabase!);
    allStats.push(fileStats);
  }

  // --- Summary ---
  console.log("\n" + "=".repeat(60));
  console.log("📊 INGESTION SUMMARY");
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
  console.log(`  Total: ${totalChunks} chunks, ${totalEmbeddings} embeddings, ${totalStored} stored`);
  if (skipped > 0) console.log(`  ⚠ ${skipped} file(s) skipped`);
  console.log(DRY_RUN ? "\n🏜️  Dry run complete (no data written)" : "\n✅ Ingestion complete!");
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
