#!/usr/bin/env npx tsx
/**
 * ingest-sudanexams.ts
 *
 * Ingests extracted exam text from data/sudanexams/extractions/ into Supabase.
 * Reads metadata from data/sudanexams/manifest.json to link documents to
 * subjects, years, and content types.
 *
 * Follows the same patterns as scripts/ingest.ts:
 * - Service-role Supabase client (bypasses RLS)
 * - Subject UUID lookup via getSubjectUUID()
 * - Batch-of-5 embedding with exponential backoff retry
 * - Clean-and-replace by source_url to prevent duplicates on re-run
 *
 * Usage:
 *   npx tsx scripts/ingest-sudanexams.ts              Ingest all extractions
 *   npx tsx scripts/ingest-sudanexams.ts --dry-run    Chunk only, no DB/embedding writes
 *   npx tsx scripts/ingest-sudanexams.ts --help       Show this help
 */

import dotenv from "dotenv";
import { readFileSync, existsSync, readdirSync } from "fs";
import { join, basename, dirname } from "path";
import { fileURLToPath } from "url";

// Load .env.local for Supabase credentials and Gemini API key
dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chunkDocument, type Chunk } from "@/lib/rag/chunker";
import { embedText } from "@/lib/rag/embeddings";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, "..", "data", "sudanexams");
const MANIFEST_PATH = join(DATA_DIR, "manifest.json");
const EXTRACTION_DIR = join(DATA_DIR, "extractions");

// ---------------------------------------------------------------------------
// Types (matching scrape-sudanexams.ts manifest shape)
// ---------------------------------------------------------------------------
interface ManifestPost {
  postId: string;
  title: string;
  published: string;
  url: string;
  year: number | null;
  labels: string[];
  subjectSlugs: string[];
  contentType: string;
  pdfUrls: string[];
  inlineText: string;
}

interface Manifest {
  scrapedAt: string;
  totalPosts: number;
  posts: ManifestPost[];
}

// ---------------------------------------------------------------------------
// Subject slug → English name for DB lookup (mirrors ingest.ts SUBJECT_NAMES)
// ---------------------------------------------------------------------------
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

// Arabic names for chapter field formatting
const SUBJECT_ARABIC: Record<string, string> = {
  // Common
  islamic: "التربية الإسلامية",
  arabic: "اللغة العربية",
  english: "اللغة الإنجليزية",
  // Sciences mandatory
  math: "الرياضيات المتخصصة",
  physics: "الفيزياء",
  chemistry: "الكيمياء",
  // Sciences electives
  biology: "الأحياء",
  computer_science: "علوم الحاسوب",
  engineering: "العلوم الهندسية",
  family_science: "العلوم الأسرية",
  // Arts mandatory
  math_basic: "الرياضيات الأساسية",
  geography: "الجغرافيا",
  history: "التاريخ",
  // Arts electives
  islamic_studies: "الدراسات الإسلامية",
  english_literature: "الأدب الإنجليزي",
  french: "اللغة الفرنسية",
  // Shared elective
  arts_design: "الفنون والتصميم",
};

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const HELP = args.includes("--help") || args.includes("-h");

if (HELP) {
  console.log(`
Dof3a sudanexams.com Ingestion Pipeline

Usage:
  npx tsx scripts/ingest-sudanexams.ts              Ingest all extractions
  npx tsx scripts/ingest-sudanexams.ts --dry-run    Chunk only, no DB/embedding writes
  npx tsx scripts/ingest-sudanexams.ts --help       Show this help

Prerequisites:
  - Run scrape-sudanexams.ts to generate manifest.json
  - Run process-sudanexams.ts to download PDFs and extract text
  - Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local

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
  subjectSlug: string
): Promise<string | null> {
  if (subjectUUIDCache.has(subjectSlug)) {
    return subjectUUIDCache.get(subjectSlug)!;
  }

  const targetName = SUBJECT_NAMES[subjectSlug];
  if (!targetName) {
    console.error(`  ⚠ Unknown subject slug: "${subjectSlug}"`);
    return null;
  }

  const { data, error } = await supabase
    .from("subjects")
    .select("id, name_en")
    .eq("name_en", targetName)
    .single();

  if (error || !data) {
    console.error(`  ⚠ Subject lookup failed for "${targetName}": ${error?.message ?? "not found"}`);
    return null;
  }

  subjectUUIDCache.set(subjectSlug, data.id);
  return data.id;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const EMBED_RETRY_BACKOFF = [3, 8, 15, 30, 60]; // seconds

/**
 * Embed a batch of chunks with exponential backoff retry.
 * Follows K001: call embedText as method on provider instance.
 */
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
// Extraction file → manifest post mapping
// ---------------------------------------------------------------------------

/**
 * Extract Google Drive file ID from various URL patterns.
 * Matches the logic in process-sudanexams.ts.
 */
function extractFileId(url: string): string | null {
  const ucMatch = url.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (ucMatch) return ucMatch[1];
  const fileMatch = url.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
  if (fileMatch) return fileMatch[1];
  const openMatch = url.match(/\/open\?id=([A-Za-z0-9_-]+)/);
  if (openMatch) return openMatch[1];
  return null;
}

/** Get slug from post URL (matches process-sudanexams.ts). */
function getPostSlug(url: string): string {
  const lastPart = url.split("/").pop() || "";
  return lastPart.replace(/\.html$/, "") || "unknown";
}

interface ExtractionFile {
  filename: string;
  filepath: string;
  source: "inline" | "pdf";
  /** For inline: post slug; for pdf: Google Drive file ID */
  sourceId: string;
  /** Matched manifest post, if found */
  post: ManifestPost | null;
}

/**
 * Scan extraction directory and match each file to its manifest post.
 */
function resolveExtractionFiles(manifest: Manifest): ExtractionFile[] {
  if (!existsSync(EXTRACTION_DIR)) {
    return [];
  }

  const files = readdirSync(EXTRACTION_DIR).filter((f) => f.endsWith(".txt"));
  const results: ExtractionFile[] = [];

  // Build lookup maps for fast matching
  const slugToPost = new Map<string, ManifestPost>();
  const fileIdToPost = new Map<string, ManifestPost>();

  for (const post of manifest.posts) {
    const slug = getPostSlug(post.url);
    slugToPost.set(slug, post);
    for (const pdfUrl of post.pdfUrls) {
      const fileId = extractFileId(pdfUrl);
      if (fileId) {
        fileIdToPost.set(fileId, post);
      }
    }
  }

  for (const filename of files) {
    const filepath = join(EXTRACTION_DIR, filename);

    if (filename.startsWith("inline-")) {
      // inline-{slug}.txt
      const slug = filename.replace(/^inline-/, "").replace(/\.txt$/, "");
      results.push({
        filename,
        filepath,
        source: "inline",
        sourceId: slug,
        post: slugToPost.get(slug) ?? null,
      });
    } else if (filename.startsWith("pdf-")) {
      // pdf-{fileId}.txt
      const fileId = filename.replace(/^pdf-/, "").replace(/\.txt$/, "");
      results.push({
        filename,
        filepath,
        source: "pdf",
        sourceId: fileId,
        post: fileIdToPost.get(fileId) ?? null,
      });
    }
    // Ignore files that don't match either pattern
  }

  return results;
}

// ---------------------------------------------------------------------------
// Per-file ingestion
// ---------------------------------------------------------------------------

interface FileStats {
  filename: string;
  subjectSlugs: string[];
  textLength: number;
  chunkCount: number;
  embeddingsGenerated: number;
  chunksStored: number;
  documentsCreated: number;
  skipped: boolean;
  error?: string;
}

/**
 * Determine the file_type for a document based on source and content type.
 * Per task plan: 'exam_paper' for PDFs, 'article' for inline blog content.
 */
function resolveFileType(source: "inline" | "pdf", contentType: string): string {
  if (source === "pdf") return "exam_paper";
  // Inline content: use article for everything (blog posts, explanations, etc.)
  return "article";
}

/**
 * Build a source_url for clean-and-replace dedup.
 * Inline: use the sudanexams.com post URL.
 * PDF: use the Google Drive download URL.
 */
function resolveSourceUrl(file: ExtractionFile): string {
  if (file.source === "inline" && file.post) {
    return file.post.url;
  }
  if (file.source === "pdf") {
    return `https://docs.google.com/uc?export=download&id=${file.sourceId}`;
  }
  return file.filename; // fallback
}

/**
 * Build the chapter field: "year - subjectArabicName" or just subjectArabicName.
 * Per task plan: e.g. '2021 - الفيزياء'.
 */
function buildChapterLabel(year: number | null, subjectSlug: string): string {
  const arabicName = SUBJECT_ARABIC[subjectSlug] ?? subjectSlug;
  if (year) {
    return `${year} - ${arabicName}`;
  }
  return arabicName;
}

async function ingestFile(
  file: ExtractionFile,
  supabase: SupabaseClient | null
): Promise<FileStats> {
  const post = file.post;
  const subjectSlugs = post?.subjectSlugs ?? [];
  const stats: FileStats = {
    filename: file.filename,
    subjectSlugs,
    textLength: 0,
    chunkCount: 0,
    embeddingsGenerated: 0,
    chunksStored: 0,
    documentsCreated: 0,
    skipped: false,
  };

  console.log(`\n📄 Processing: ${file.filename} (${file.source})`);

  if (!post) {
    console.log("  ⚠ No matching manifest post — skipping");
    stats.skipped = true;
    stats.error = "No matching manifest post";
    return stats;
  }

  if (subjectSlugs.length === 0) {
    console.log("  ⚠ No subject slugs — skipping");
    stats.skipped = true;
    stats.error = "No subject slugs";
    return stats;
  }

  // --- Read extraction text ---
  const text = readFileSync(file.filepath, "utf-8");
  if (text.trim().length < 50) {
    console.log(`  ⚠ Extraction too short (${text.trim().length} chars) — skipping`);
    stats.skipped = true;
    stats.error = "Text too short";
    return stats;
  }
  stats.textLength = text.length;
  console.log(`  📊 Text: ${text.length.toLocaleString()} chars, subjects: [${subjectSlugs.join(", ")}]`);

  // --- Chunk ---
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
    const sample = chunks[0];
    console.log(`  📋 Sample chunk: ${sample.content.slice(0, 80)}...`);
    return stats;
  }

  if (!supabase) {
    stats.skipped = true;
    stats.error = "No Supabase client";
    return stats;
  }

  // --- Process for each subject slug (a post can map to multiple subjects) ---
  const fileType = resolveFileType(file.source, post.contentType);
  const sourceUrl = resolveSourceUrl(file);

  for (const slug of subjectSlugs) {
    const subjectId = await getSubjectUUID(supabase, slug);
    if (!subjectId) {
      console.error(`  ⚠ Skipping subject "${slug}" — UUID not found`);
      continue;
    }

    const chapterLabel = buildChapterLabel(post.year, slug);
    const docTitle = post.title.slice(0, 200); // safety truncation

    // --- Clean-and-replace: delete existing documents with matching source_url + subject ---
    const { data: oldDocs } = await supabase
      .from("documents")
      .select("id")
      .eq("source_url", sourceUrl)
      .eq("subject_id", subjectId);

    if (oldDocs && oldDocs.length > 0) {
      for (const d of oldDocs) {
        await supabase.from("chunks").delete().eq("document_id", d.id);
        await supabase.from("documents").delete().eq("id", d.id);
      }
      console.log(`  🗑️  Deleted ${oldDocs.length} old doc(s) for subject "${slug}"`);
    }

    // --- Create document row ---
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .insert({
        title: docTitle,
        subject_id: subjectId,
        file_type: fileType,
        source_url: sourceUrl,
        chapter: chapterLabel,
      })
      .select("id")
      .single();

    if (docErr || !doc) {
      console.error(`  ✗ Document insert failed for "${slug}": ${docErr?.message ?? "no data returned"}`);
      continue;
    }
    stats.documentsCreated++;

    // --- Embed and store chunks in batches of 5 ---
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
          chapter: batch[j].metadata.chapter ?? chapterLabel,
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
        `\r  💾 [${slug}] Progress: ${stored}/${chunks.length} stored, ${embedded}/${chunks.length} embedded`
      );
    }

    stats.embeddingsGenerated += embedded;
    stats.chunksStored += stored;
    console.log(`\n  ✓ [${slug}] ${stored} chunks stored (${embedded} embedded)`);
  }

  return stats;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("🚀 Dof3a sudanexams.com Ingestion Pipeline");
  console.log(`   Mode: ${DRY_RUN ? "DRY RUN (no DB writes)" : "LIVE"}`);

  // --- Load manifest ---
  if (!existsSync(MANIFEST_PATH)) {
    console.error("❌ Manifest not found at", MANIFEST_PATH);
    console.error("   Run scrape-sudanexams.ts first.");
    process.exit(1);
  }

  const manifest: Manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8"));
  console.log(`   Manifest: ${manifest.posts.length} posts (scraped ${manifest.scrapedAt})`);

  // --- Resolve extraction files ---
  const files = resolveExtractionFiles(manifest);
  console.log(`   Extraction files: ${files.length}`);

  if (files.length === 0) {
    console.log("\n⚠ No extraction files found in data/sudanexams/extractions/");
    console.log("  Run process-sudanexams.ts first to download and extract content.");
    console.log("\n🏜️  Nothing to ingest.");
    process.exit(0);
  }

  const inlineCount = files.filter((f) => f.source === "inline").length;
  const pdfCount = files.filter((f) => f.source === "pdf").length;
  const unmatchedCount = files.filter((f) => !f.post).length;
  console.log(`   Inline: ${inlineCount}, PDF: ${pdfCount}, Unmatched: ${unmatchedCount}`);

  // --- Initialize Supabase client ---
  let supabase: SupabaseClient | null = null;
  if (!DRY_RUN) {
    supabase = createSupabaseAdmin();
    console.log("   ✓ Supabase client initialized");
  }

  // --- Process each extraction file ---
  const allStats: FileStats[] = [];
  const subjectChunkCounts: Record<string, number> = {};

  for (const file of files) {
    const fileStats = await ingestFile(file, supabase);
    allStats.push(fileStats);

    // Accumulate per-subject chunk counts
    for (const slug of fileStats.subjectSlugs) {
      subjectChunkCounts[slug] = (subjectChunkCounts[slug] ?? 0) + fileStats.chunkCount;
    }
  }

  // --- Summary ---
  console.log("\n" + "═".repeat(60));
  console.log("📊 INGESTION SUMMARY");
  console.log("═".repeat(60));

  let totalChunks = 0;
  let totalEmbeddings = 0;
  let totalStored = 0;
  let totalDocuments = 0;
  let skippedCount = 0;

  for (const s of allStats) {
    const status = s.skipped
      ? `⚠ SKIPPED (${s.error})`
      : `✓ ${s.chunksStored} chunks stored, ${s.documentsCreated} doc(s)`;
    console.log(
      `  ${s.filename.slice(0, 40).padEnd(42)} ${String(s.chunkCount).padStart(4)} chunks  ${status}`
    );
    totalChunks += s.chunkCount;
    totalEmbeddings += s.embeddingsGenerated;
    totalStored += s.chunksStored;
    totalDocuments += s.documentsCreated;
    if (s.skipped) skippedCount++;
  }

  console.log("─".repeat(60));
  console.log(`  Total files: ${allStats.length} (${skippedCount} skipped)`);
  console.log(`  Total documents created: ${totalDocuments}`);
  console.log(`  Total chunks: ${totalChunks} (${totalEmbeddings} embedded, ${totalStored} stored)`);

  // Per-subject breakdown
  const slugs = Object.keys(subjectChunkCounts).sort();
  if (slugs.length > 0) {
    console.log("\n  Per-subject chunk counts:");
    for (const slug of slugs) {
      const arabicName = SUBJECT_ARABIC[slug] ?? slug;
      console.log(`    ${arabicName.padEnd(20)} ${String(subjectChunkCounts[slug]).padStart(6)} chunks`);
    }
  }

  console.log(DRY_RUN ? "\n🏜️  Dry run complete (no data written)" : "\n✅ Ingestion complete!");
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
