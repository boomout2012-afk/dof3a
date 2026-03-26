/**
 * CLI tool for extracting text from scanned PDF textbooks using Gemini PDF vision.
 *
 * Usage:
 *   npx tsx scripts/extract-pdf.ts <pdf-filename> --pages <N>
 *
 * Example:
 *   npx tsx scripts/extract-pdf.ts physics.pdf --pages 216
 *
 * Reads the PDF from data/textbooks/<pdf-filename>, extracts clean Arabic text
 * via GeminiPdfExtractor, and writes output to data/gemini-extractions/<stem>.txt.
 */

import dotenv from "dotenv";
import { join, dirname, basename } from "path";
import { fileURLToPath } from "url";

// Load .env.local for GEMINI_API_KEY (same pattern as scripts/ingest.ts)
dotenv.config({
  path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local"),
});

import { existsSync, mkdirSync, writeFileSync } from "fs";
import { GeminiPdfExtractor } from "@/lib/ai/pdf-extract";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

function parseArgs(): { filename: string; totalPages: number } {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.log(`Usage: npx tsx scripts/extract-pdf.ts <pdf-filename> --pages <N>

Arguments:
  pdf-filename   Filename in data/textbooks/ (e.g. physics.pdf)
  --pages N      Total number of pages in the PDF (required)

Example:
  npx tsx scripts/extract-pdf.ts physics.pdf --pages 216`);
    process.exit(0);
  }

  const filename = args[0];
  const pagesIdx = args.indexOf("--pages");
  if (pagesIdx === -1 || !args[pagesIdx + 1]) {
    console.error("Error: --pages <N> is required");
    process.exit(1);
  }

  const totalPages = parseInt(args[pagesIdx + 1], 10);
  if (isNaN(totalPages) || totalPages < 1) {
    console.error(`Error: --pages must be a positive integer, got "${args[pagesIdx + 1]}"`);
    process.exit(1);
  }

  return { filename, totalPages };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { filename, totalPages } = parseArgs();

  // Resolve paths
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const pdfPath = join(projectRoot, "data", "textbooks", filename);
  const outputDir = join(projectRoot, "data", "gemini-extractions");
  const stem = basename(filename, ".pdf");
  const outputPath = join(outputDir, `${stem}.txt`);

  // Validate input
  if (!existsSync(pdfPath)) {
    console.error(`Error: PDF not found at ${pdfPath}`);
    process.exit(1);
  }

  // Create output directory
  mkdirSync(outputDir, { recursive: true });

  console.log(`\n📖 Extracting: ${filename}`);
  console.log(`   Pages: ${totalPages}`);
  console.log(`   Output: ${outputPath}\n`);

  const startTime = Date.now();
  const extractor = new GeminiPdfExtractor();

  const text = await extractor.extractFullPdf(pdfPath, {
    totalPages,
    onBatchComplete: (batch, total, batchText) => {
      const chars = batchText.length;
      console.log(`   Batch ${batch}/${total} complete — ${chars.toLocaleString()} chars extracted`);
    },
  });

  // Write output
  writeFileSync(outputPath, text, "utf-8");

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  const totalChars = text.length;
  const charsPerPage = Math.round(totalChars / totalPages);
  const pageMarkers = (text.match(/\[صفحة/g) || []).length;

  console.log(`\n✅ Extraction complete`);
  console.log(`   Total pages: ${totalPages}`);
  console.log(`   Page markers found: ${pageMarkers}`);
  console.log(`   Total chars: ${totalChars.toLocaleString()}`);
  console.log(`   Chars/page avg: ${charsPerPage.toLocaleString()}`);
  console.log(`   Time: ${elapsed}s`);
  console.log(`   Output: ${outputPath}\n`);
}

main().catch((err) => {
  console.error("Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
