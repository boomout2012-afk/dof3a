#!/usr/bin/env npx tsx
/**
 * process-sudanexams.ts
 *
 * Reads data/sudanexams/manifest.json (produced by scrape-sudanexams.ts) and:
 * 1. Downloads exam PDFs from Google Drive to data/sudanexams/pdfs/
 * 2. Extracts text from PDFs via Gemini PDF vision (GeminiPdfExtractor)
 * 3. Saves inline text content from manifest entries
 *
 * Idempotent: skips already-downloaded PDFs and already-extracted text files.
 *
 * Usage:
 *   npx tsx scripts/process-sudanexams.ts [options]
 *
 * Options:
 *   --skip-download   Skip PDF download phase
 *   --skip-extract    Skip text extraction phase
 *   --dry-run         Show what would be done without executing
 *   --help            Show this help message
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { GeminiPdfExtractor } from "../src/lib/ai/pdf-extract";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const DATA_DIR = path.join(process.cwd(), "data", "sudanexams");
const MANIFEST_PATH = path.join(DATA_DIR, "manifest.json");
const PDF_DIR = path.join(DATA_DIR, "pdfs");
const EXTRACTION_DIR = path.join(DATA_DIR, "extractions");

// ---------------------------------------------------------------------------
// Types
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

interface DownloadResult {
  fileId: string;
  success: boolean;
  skipped: boolean;
  error?: string;
}

interface ExtractionResult {
  filename: string;
  source: "pdf" | "inline";
  success: boolean;
  skipped: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DOWNLOAD_DELAY_MS = 2500; // 2.5s between downloads
const MAX_DOWNLOAD_RETRIES = 4;
const DOWNLOAD_RETRY_BACKOFF = [3, 8, 20, 45]; // seconds

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Extract Google Drive file ID from various URL patterns. */
function extractFileId(url: string): string | null {
  // Pattern 1: /uc?export=download&id=FILEID
  const ucMatch = url.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (ucMatch) return ucMatch[1];

  // Pattern 2: /file/d/FILEID/...
  const fileMatch = url.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
  if (fileMatch) return fileMatch[1];

  // Pattern 3: /open?id=FILEID
  const openMatch = url.match(/\/open\?id=([A-Za-z0-9_-]+)/);
  if (openMatch) return openMatch[1];

  return null;
}

/** Get slug from post URL. */
function getPostSlug(url: string): string {
  const lastPart = url.split("/").pop() || "";
  return lastPart.replace(/\.html$/, "") || "unknown";
}

/** Build a direct Google Drive download URL from a file ID. */
function buildDownloadUrl(fileId: string): string {
  return `https://docs.google.com/uc?export=download&id=${fileId}`;
}

/**
 * Download a file from Google Drive with exponential backoff retry.
 * Handles confirm-page redirects for large files.
 */
async function downloadPdf(
  fileId: string,
  outputPath: string,
): Promise<{ success: boolean; error?: string }> {
  for (let attempt = 0; attempt <= MAX_DOWNLOAD_RETRIES; attempt++) {
    try {
      let url = buildDownloadUrl(fileId);

      const res = await fetch(url, {
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      });

      if (!res.ok) {
        if (
          (res.status === 429 || res.status === 503) &&
          attempt < MAX_DOWNLOAD_RETRIES
        ) {
          const waitSec = DOWNLOAD_RETRY_BACKOFF[attempt];
          console.warn(
            `  ⚠ ${res.status} for ${fileId} — retrying in ${waitSec}s (attempt ${attempt + 2}/${MAX_DOWNLOAD_RETRIES + 1})`,
          );
          await sleep(waitSec * 1000);
          continue;
        }
        return {
          success: false,
          error: `HTTP ${res.status} ${res.statusText}`,
        };
      }

      const contentType = res.headers.get("content-type") || "";

      // Google Drive sometimes returns an HTML confirmation page for large files
      if (contentType.includes("text/html")) {
        const html = await res.text();
        const confirmMatch = html.match(
          /confirm=([A-Za-z0-9_-]+)&/,
        );
        if (confirmMatch) {
          // Retry with confirm token
          url = `${buildDownloadUrl(fileId)}&confirm=${confirmMatch[1]}`;
          const confirmRes = await fetch(url, {
            redirect: "follow",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            },
          });
          if (!confirmRes.ok) {
            return {
              success: false,
              error: `Confirm redirect failed: HTTP ${confirmRes.status}`,
            };
          }
          const buffer = Buffer.from(await confirmRes.arrayBuffer());
          fs.writeFileSync(outputPath, buffer);
          return { success: true };
        }
        // HTML but no confirm token — might be a non-PDF file or error page
        return {
          success: false,
          error: "Received HTML instead of PDF (no confirm token found)",
        };
      }

      const buffer = Buffer.from(await res.arrayBuffer());

      // Sanity check: valid PDFs start with %PDF
      if (buffer.length < 5 || buffer.subarray(0, 4).toString() !== "%PDF") {
        return {
          success: false,
          error: `Downloaded file is not a valid PDF (${buffer.length} bytes, starts with: ${buffer.subarray(0, 10).toString()})`,
        };
      }

      fs.writeFileSync(outputPath, buffer);
      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (attempt < MAX_DOWNLOAD_RETRIES) {
        const waitSec = DOWNLOAD_RETRY_BACKOFF[attempt];
        console.warn(
          `  ⚠ Network error for ${fileId}: ${message} — retrying in ${waitSec}s (attempt ${attempt + 2}/${MAX_DOWNLOAD_RETRIES + 1})`,
        );
        await sleep(waitSec * 1000);
      } else {
        return {
          success: false,
          error: `Network error after ${MAX_DOWNLOAD_RETRIES + 1} attempts: ${message}`,
        };
      }
    }
  }
  return { success: false, error: "Exhausted all retries" };
}

// ---------------------------------------------------------------------------
// Phase 1: Download PDFs
// ---------------------------------------------------------------------------

async function downloadPhase(manifest: Manifest, dryRun: boolean): Promise<DownloadResult[]> {
  console.log("\n📥 Phase 1: Download PDFs from Google Drive");
  console.log("─".repeat(50));

  // Collect all unique file IDs with their URLs
  const fileIdMap = new Map<string, string>(); // fileId -> url
  for (const post of manifest.posts) {
    for (const url of post.pdfUrls) {
      const fileId = extractFileId(url);
      if (fileId && !fileIdMap.has(fileId)) {
        fileIdMap.set(fileId, url);
      }
    }
  }

  const totalFiles = fileIdMap.size;
  console.log(`Found ${totalFiles} unique PDF files to download`);

  if (dryRun) {
    console.log("  (dry run — skipping downloads)");
    return [];
  }

  fs.mkdirSync(PDF_DIR, { recursive: true });

  const results: DownloadResult[] = [];
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;
  let idx = 0;

  const fileIds = Array.from(fileIdMap.keys());
  for (const fileId of fileIds) {
    idx++;
    const pdfPath = path.join(PDF_DIR, `${fileId}.pdf`);

    // Skip if already downloaded
    if (fs.existsSync(pdfPath)) {
      skipped++;
      results.push({ fileId, success: true, skipped: true });
      continue;
    }

    process.stdout.write(
      `  [${idx}/${totalFiles}] Downloading ${fileId.slice(0, 20)}... `,
    );

    const result = await downloadPdf(fileId, pdfPath);

    if (result.success) {
      downloaded++;
      const size = fs.statSync(pdfPath).size;
      console.log(`✓ (${(size / 1024).toFixed(0)} KB)`);
    } else {
      failed++;
      console.log(`✗ ${result.error}`);
    }

    results.push({
      fileId,
      success: result.success,
      skipped: false,
      error: result.error,
    });

    // Delay between downloads to avoid rate limiting
    if (idx < totalFiles) {
      await sleep(DOWNLOAD_DELAY_MS);
    }
  }

  console.log(
    `\n📊 Download summary: ${downloaded} downloaded, ${skipped} skipped (existing), ${failed} failed`,
  );

  if (failed > 0) {
    console.log("\n❌ Failed downloads:");
    for (const r of results) {
      if (!r.success && !r.skipped) {
        console.log(`  - ${r.fileId}: ${r.error}`);
      }
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Phase 2: Extract text
// ---------------------------------------------------------------------------

async function extractPhase(
  manifest: Manifest,
  dryRun: boolean,
): Promise<ExtractionResult[]> {
  console.log("\n📄 Phase 2: Extract text from PDFs and inline content");
  console.log("─".repeat(50));

  fs.mkdirSync(EXTRACTION_DIR, { recursive: true });

  const results: ExtractionResult[] = [];

  // --- 2a: Extract inline text from all posts ---
  console.log("\n  Inline text extraction:");
  let inlineSaved = 0;
  let inlineSkipped = 0;

  for (const post of manifest.posts) {
    const slug = getPostSlug(post.url);
    const outPath = path.join(EXTRACTION_DIR, `inline-${slug}.txt`);

    if (fs.existsSync(outPath)) {
      inlineSkipped++;
      results.push({
        filename: `inline-${slug}.txt`,
        source: "inline",
        success: true,
        skipped: true,
      });
      continue;
    }

    if (dryRun) {
      console.log(`    [dry run] Would save inline text for: ${slug}`);
      continue;
    }

    // The manifest already has cleaned inline text from the scraper
    if (post.inlineText && post.inlineText.trim().length > 0) {
      // Prepend metadata header for downstream processing
      const header = [
        `# ${post.title}`,
        `المصدر: ${post.url}`,
        `التاريخ: ${post.published}`,
        post.year ? `السنة: ${post.year}` : null,
        `المواد: ${post.subjectSlugs.join(", ")}`,
        `النوع: ${post.contentType}`,
        "",
        "---",
        "",
      ]
        .filter(Boolean)
        .join("\n");

      fs.writeFileSync(outPath, header + post.inlineText, "utf-8");
      inlineSaved++;
      results.push({
        filename: `inline-${slug}.txt`,
        source: "inline",
        success: true,
        skipped: false,
      });
    }
  }
  console.log(
    `    ${inlineSaved} saved, ${inlineSkipped} skipped (existing)`,
  );

  // --- 2b: Extract text from downloaded PDFs via Gemini ---
  console.log("\n  PDF text extraction (Gemini Vision):");

  // Collect PDFs that exist on disk
  const pdfFiles = fs.existsSync(PDF_DIR)
    ? fs.readdirSync(PDF_DIR).filter((f) => f.endsWith(".pdf"))
    : [];

  if (pdfFiles.length === 0) {
    console.log("    No PDFs found in data/sudanexams/pdfs/ — skipping");
    return results;
  }

  // Check for GEMINI_API_KEY
  if (!process.env.GEMINI_API_KEY) {
    console.warn(
      "    ⚠ GEMINI_API_KEY not set — skipping PDF extraction. Set it and rerun without --skip-download.",
    );
    return results;
  }

  const extractor = new GeminiPdfExtractor();
  let pdfExtracted = 0;
  let pdfSkipped = 0;
  let pdfFailed = 0;

  for (let i = 0; i < pdfFiles.length; i++) {
    const pdfFile = pdfFiles[i];
    const fileId = pdfFile.replace(/\.pdf$/, "");
    const extractionPath = path.join(EXTRACTION_DIR, `pdf-${fileId}.txt`);

    if (fs.existsSync(extractionPath)) {
      pdfSkipped++;
      results.push({
        filename: `pdf-${fileId}.txt`,
        source: "pdf",
        success: true,
        skipped: true,
      });
      continue;
    }

    if (dryRun) {
      console.log(`    [dry run] Would extract: ${pdfFile}`);
      continue;
    }

    const pdfPath = path.join(PDF_DIR, pdfFile);
    const pdfStat = fs.statSync(pdfPath);

    process.stdout.write(
      `    [${i + 1}/${pdfFiles.length}] Extracting ${fileId.slice(0, 20)}... (${(pdfStat.size / 1024).toFixed(0)} KB) `,
    );

    try {
      // Exam PDFs are typically 2-8 pages — use single batch extraction
      // Use extractPages with a generous range since we don't know exact page count
      const text = await extractor.extractPages(pdfPath, 1, 30);

      if (text.trim().length > 0) {
        // Look up which post references this fileId for metadata
        const ownerPost = manifest.posts.find((p) =>
          p.pdfUrls.some((u) => {
            const id = extractFileId(u);
            return id === fileId;
          }),
        );

        const header = ownerPost
          ? [
              `# ${ownerPost.title}`,
              `المصدر: ${ownerPost.url}`,
              ownerPost.year ? `السنة: ${ownerPost.year}` : null,
              `المواد: ${ownerPost.subjectSlugs.join(", ")}`,
              `النوع: ${ownerPost.contentType}`,
              `ملف: ${fileId}.pdf`,
              "",
              "---",
              "",
            ]
              .filter(Boolean)
              .join("\n")
          : "";

        fs.writeFileSync(extractionPath, header + text, "utf-8");
        pdfExtracted++;
        console.log(`✓ (${text.length} chars)`);
        results.push({
          filename: `pdf-${fileId}.txt`,
          source: "pdf",
          success: true,
          skipped: false,
        });
      } else {
        pdfFailed++;
        console.log(`✗ Empty extraction`);
        results.push({
          filename: `pdf-${fileId}.txt`,
          source: "pdf",
          success: false,
          skipped: false,
          error: "Empty extraction result",
        });
      }
    } catch (err: unknown) {
      pdfFailed++;
      const message = err instanceof Error ? err.message : String(err);
      console.log(`✗ ${message.slice(0, 100)}`);
      results.push({
        filename: `pdf-${fileId}.txt`,
        source: "pdf",
        success: false,
        skipped: false,
        error: message,
      });
    }

    // Small delay between Gemini calls
    if (i < pdfFiles.length - 1) {
      await sleep(1500);
    }
  }

  console.log(
    `\n📊 PDF extraction summary: ${pdfExtracted} extracted, ${pdfSkipped} skipped (existing), ${pdfFailed} failed`,
  );

  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help")) {
    console.log(`
process-sudanexams.ts — Download PDFs and extract text from scraped content

Usage:
  npx tsx scripts/process-sudanexams.ts [options]

Options:
  --skip-download   Skip PDF download phase
  --skip-extract    Skip text extraction phase
  --dry-run         Show what would be done without executing
  --help            Show this help message

Prerequisites:
  - Run scrape-sudanexams.ts first to generate manifest.json
  - Set GEMINI_API_KEY for PDF text extraction

Outputs:
  data/sudanexams/pdfs/          Downloaded PDF files
  data/sudanexams/extractions/   Extracted text files (inline-*.txt, pdf-*.txt)
`);
    process.exit(0);
  }

  const skipDownload = args.includes("--skip-download");
  const skipExtract = args.includes("--skip-extract");
  const dryRun = args.includes("--dry-run");

  console.log("🔄 process-sudanexams.ts — PDF Download & Text Extraction");
  console.log("═".repeat(50));

  // Load manifest
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(
      "❌ Manifest not found at",
      MANIFEST_PATH,
      "\n   Run scrape-sudanexams.ts first.",
    );
    process.exit(1);
  }

  const manifest: Manifest = JSON.parse(
    fs.readFileSync(MANIFEST_PATH, "utf-8"),
  );
  console.log(
    `📋 Loaded manifest: ${manifest.posts.length} posts, scraped at ${manifest.scrapedAt}`,
  );

  if (dryRun) {
    console.log("🔍 DRY RUN — no files will be created or downloaded");
  }

  // Phase 1: Download
  let downloadResults: DownloadResult[] = [];
  if (skipDownload) {
    console.log("\n⏭ Skipping download phase (--skip-download)");
  } else {
    downloadResults = await downloadPhase(manifest, dryRun);
  }

  // Phase 2: Extract
  let extractResults: ExtractionResult[] = [];
  if (skipExtract) {
    console.log("\n⏭ Skipping extraction phase (--skip-extract)");
  } else {
    extractResults = await extractPhase(manifest, dryRun);
  }

  // Summary
  console.log("\n" + "═".repeat(50));
  console.log("✅ Processing complete");

  if (downloadResults.length > 0) {
    const dlSuccess = downloadResults.filter(
      (r) => r.success && !r.skipped,
    ).length;
    const dlSkipped = downloadResults.filter((r) => r.skipped).length;
    const dlFailed = downloadResults.filter(
      (r) => !r.success && !r.skipped,
    ).length;
    console.log(
      `   Downloads: ${dlSuccess} new, ${dlSkipped} skipped, ${dlFailed} failed`,
    );
  }

  if (extractResults.length > 0) {
    const exInline = extractResults.filter(
      (r) => r.source === "inline" && r.success && !r.skipped,
    ).length;
    const exPdf = extractResults.filter(
      (r) => r.source === "pdf" && r.success && !r.skipped,
    ).length;
    const exSkipped = extractResults.filter((r) => r.skipped).length;
    const exFailed = extractResults.filter(
      (r) => !r.success && !r.skipped,
    ).length;
    console.log(
      `   Extractions: ${exInline} inline, ${exPdf} PDF, ${exSkipped} skipped, ${exFailed} failed`,
    );
  }
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
