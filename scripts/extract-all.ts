/**
 * Batch extraction of all scanned textbook PDFs using Gemini PDF vision.
 *
 * Loops through all scanned textbooks (excludes biology, geography, history
 * which have clean digital text and physics which is already extracted).
 * Skips files that already have extractions in data/gemini-extractions/.
 * Writes each file immediately after extraction for crash safety.
 *
 * Usage:
 *   npx tsx scripts/extract-all.ts
 *   npx tsx scripts/extract-all.ts --force   # re-extract even if output exists
 */

import dotenv from "dotenv";
import { join, dirname, basename } from "path";
import { fileURLToPath } from "url";

// Load .env.local for GEMINI_API_KEY
dotenv.config({
  path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local"),
});

import { existsSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from "fs";
import { GeminiPdfExtractor } from "@/lib/ai/pdf-extract";

// ---------------------------------------------------------------------------
// Config — page counts from manual inspection of each textbook
// ---------------------------------------------------------------------------

/** Scanned textbooks that need Gemini extraction, with their page counts. */
const SCANNED_BOOKS: Record<string, number> = {
  "arabic_grammar.pdf": 143,
  "arabic_literature.pdf": 223,
  "arabic_rhetoric.pdf": 102,
  "business.pdf": 156,
  "chemistry.pdf": 406,
  "english.pdf": 178,
  "islamic_studies.pdf": 178,
  "math_basic.pdf": 163,
  "math_specialized_1.pdf": 179,
  "math_specialized_2.pdf": 206,
};

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const textbooksDir = join(projectRoot, "data", "textbooks");
  const outputDir = join(projectRoot, "data", "gemini-extractions");

  mkdirSync(outputDir, { recursive: true });

  const entries = Object.entries(SCANNED_BOOKS);
  const skipped: string[] = [];
  const completed: string[] = [];
  const failed: string[] = [];

  /** Max concurrent extractions — set to 1 for unreliable connections. */
  const CONCURRENCY = 1;

  console.log(`\n📚 Batch Gemini PDF Extraction`);
  console.log(`   Total scanned textbooks: ${entries.length}`);
  console.log(`   Concurrency: ${CONCURRENCY}`);
  console.log(`   Force re-extract: ${force}`);
  console.log(`   Output dir: ${outputDir}\n`);

  const overallStart = Date.now();

  // Build work items, filtering out already-done files
  type WorkItem = { filename: string; totalPages: number; pdfPath: string; outputPath: string; index: number };
  const work: WorkItem[] = [];

  for (let i = 0; i < entries.length; i++) {
    const [filename, totalPages] = entries[i];
    const stem = basename(filename, ".pdf");
    const pdfPath = join(textbooksDir, filename);
    const outputPath = join(outputDir, `${stem}.txt`);

    if (!existsSync(pdfPath)) {
      console.error(`   ❌ PDF not found: ${pdfPath}`);
      failed.push(filename);
      continue;
    }

    if (existsSync(outputPath) && !force) {
      const existingSize = readFileSync(outputPath, "utf-8").length;
      console.log(`   ⏭️  [${i + 1}/${entries.length}] ${filename} — already extracted (${existingSize.toLocaleString()} chars)`);
      skipped.push(filename);
      continue;
    }

    work.push({ filename, totalPages, pdfPath, outputPath, index: i });
  }

  console.log(`\n   📋 ${work.length} books to extract, ${skipped.length} already done\n`);

  // Process work items with bounded concurrency
  async function extractOne(item: WorkItem): Promise<void> {
    const { filename, totalPages, pdfPath, outputPath, index } = item;
    const label = `[${index + 1}/${entries.length}] ${filename}`;
    console.log(`\n━━━ 📖 ${label} (${totalPages} pages) — starting`);

    const startTime = Date.now();
    try {
      const extractor = new GeminiPdfExtractor();
      const text = await extractor.extractFullPdf(pdfPath, {
        totalPages,
        onBatchComplete: (batch, total, batchText) => {
          console.log(`   ${filename}: batch ${batch}/${total} — ${batchText.length.toLocaleString()} chars`);
        },
      });

      writeFileSync(outputPath, text, "utf-8");

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      const pageMarkers = (text.match(/\[صفحة/g) || []).length;
      console.log(`   ✅ ${filename} — ${text.length.toLocaleString()} chars, ${pageMarkers} page markers, ${elapsed}s`);
      completed.push(filename);
    } catch (err) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      const message = err instanceof Error ? err.message : String(err);
      console.error(`   ❌ ${filename} FAILED after ${elapsed}s: ${message}`);
      failed.push(filename);
    }
  }

  // Run with concurrency pool (semaphore pattern)
  async function runWithConcurrency(items: WorkItem[], limit: number): Promise<void> {
    let idx = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) {
        const item = items[idx++];
        await extractOne(item);
      }
    });
    await Promise.all(workers);
  }

  await runWithConcurrency(work, CONCURRENCY);

  // ---------------------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------------------

  const totalElapsed = ((Date.now() - overallStart) / 1000 / 60).toFixed(1);

  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`\n📊 Batch Extraction Summary`);
  console.log(`   Total time: ${totalElapsed} min`);
  console.log(`   Completed: ${completed.length} (${completed.join(", ") || "none"})`);
  console.log(`   Skipped:   ${skipped.length} (${skipped.join(", ") || "none"})`);
  console.log(`   Failed:    ${failed.length} (${failed.join(", ") || "none"})`);

  // Final quality check on all extraction files
  console.log(`\n📋 Quality Check (all extractions):`);
  const allTxtFiles = readdirSync(outputDir).filter((f) => f.endsWith(".txt"));
  let allPass = true;
  for (const f of allTxtFiles) {
    const text = readFileSync(join(outputDir, f), "utf-8");
    const markers = (text.match(/\[صفحة/g) || []).length;
    const pass = text.length >= 10000 && markers >= 50;
    const status = pass ? "✅" : "❌";
    console.log(`   ${status} ${f}: ${text.length.toLocaleString()} chars, ${markers} page markers`);
    if (!pass) allPass = false;
  }

  console.log(`\n   Total extraction files: ${allTxtFiles.length}`);
  if (failed.length > 0) {
    console.error(`\n⚠️  ${failed.length} file(s) failed extraction. Re-run to retry.`);
    process.exit(1);
  }
  if (!allPass) {
    console.error(`\n⚠️  Some files below quality threshold.`);
    process.exit(1);
  }
  console.log(`\n✅ All extractions passed quality check.\n`);
}

main().catch((err) => {
  console.error("Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
