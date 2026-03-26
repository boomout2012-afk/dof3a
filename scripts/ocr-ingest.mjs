/**
 * Robust OCR ingestion for scanned Arabic PDF textbooks.
 * Uses pdftoppm (Poppler) + Tesseract with best Arabic model.
 *
 * Usage:
 *   node scripts/ocr-ingest.mjs                    # Process all scanned PDFs
 *   node scripts/ocr-ingest.mjs islamic_studies.pdf # Process one specific file
 */

import { execSync } from "child_process";
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, rmSync } from "fs";
import { join, dirname, basename } from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data", "textbooks");
const TEMP_DIR = join(__dirname, "..", "data", "ocr-temp");
const TESSDATA = join(__dirname, "..", "data");
const TESSERACT = "C:\\Program Files\\Tesseract-OCR\\tesseract.exe";

const OLLAMA_URL = "http://localhost:11434";
const EMBED_MODEL = "nomic-embed-text";

const supabase = createClient(
  "https://vofghmnqqqbxdeddzetx.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvZmdobW5xcXFieGRlZGR6ZXR4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDM4MTIwNSwiZXhwIjoyMDg5OTU3MjA1fQ.-bsPuxrYioy8CKQXRmBEh6IK7QmBZjS-91txLumtxcQ"
);

const FILE_TO_SUBJECT = {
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

const SUBJECT_NAMES = {
  islamic: "Islamic Studies", arabic: "Arabic Language", english: "English Language",
  math: "Mathematics", physics: "Physics", chemistry: "Chemistry",
  biology: "Biology", geography: "Geography", history: "History",
  business: "Business Administration",
};

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;

function arabicRatio(text) {
  const clean = text.replace(/\s/g, "");
  if (!clean.length) return 0;
  const arabic = (clean.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
  return arabic / clean.length;
}

function chunkText(text) {
  const chunks = [];
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= CHUNK_SIZE) return clean.length > 50 ? [clean] : [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(start + CHUNK_SIZE, clean.length);
    const chunk = clean.slice(start, end).trim();
    if (chunk.length > 50) chunks.push(chunk);
    if (end >= clean.length) break;
    start = end - CHUNK_OVERLAP;
    if (start <= 0) start = end;
  }
  return chunks;
}

async function getEmbedding(text) {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBED_MODEL, prompt: text.slice(0, 2000) }),
    });
    const data = await res.json();
    if (data.embedding) return data.embedding;
  } catch {}
  return null;
}

async function getSubjectUUID(subjectKey) {
  const { data } = await supabase.from("subjects").select("id, name_en").limit(100);
  if (!data) return null;
  return data.find((s) => s.name_en === SUBJECT_NAMES[subjectKey])?.id || null;
}

function ocrPdf(pdfPath, lang = "ara+eng") {
  const filename = basename(pdfPath, ".pdf");
  const pageDir = join(TEMP_DIR, filename);
  if (existsSync(pageDir)) rmSync(pageDir, { recursive: true });
  mkdirSync(pageDir, { recursive: true });

  // Step 1: Render PDF pages as high-res PNG images
  console.log("  📸 Rendering PDF pages with pdftoppm (300 DPI)...");
  try {
    execSync(`pdftoppm -png -r 300 "${pdfPath}" "${join(pageDir, "page")}"`, {
      timeout: 600000,
      stdio: "pipe",
    });
  } catch (err) {
    console.log(`  ✗ pdftoppm failed: ${err.message?.slice(0, 200)}`);
    return "";
  }

  const images = readdirSync(pageDir).filter((f) => f.endsWith(".png")).sort();
  console.log(`  ${images.length} page images`);
  if (images.length === 0) return "";

  // Step 2: OCR each page with Tesseract best Arabic model
  const allText = [];
  for (let i = 0; i < images.length; i++) {
    const imgPath = join(pageDir, images[i]);
    const outBase = join(pageDir, `ocr_${i}`);
    try {
      execSync(
        `"${TESSERACT}" "${imgPath}" "${outBase}" --tessdata-dir "${TESSDATA}" -l ${lang} --psm 6 --oem 1`,
        { timeout: 120000, stdio: "pipe" }
      );
      const txtFile = outBase + ".txt";
      if (existsSync(txtFile)) {
        const pageText = readFileSync(txtFile, "utf-8").trim();
        if (pageText.length > 20) allText.push(`[صفحة ${i + 1}]\n${pageText}`);
      }
    } catch {}
    if ((i + 1) % 10 === 0 || i === images.length - 1) {
      process.stdout.write(`\r  🔍 OCR: ${i + 1}/${images.length} pages`);
    }
  }
  console.log(`\n  ✓ ${allText.length}/${images.length} pages with text`);

  // Cleanup temp images
  rmSync(pageDir, { recursive: true, force: true });

  return allText.join("\n\n");
}

async function ingestPDF(filepath, subjectKey) {
  const filename = basename(filepath);
  console.log(`\n📖 ${filename}`);

  const subjectId = await getSubjectUUID(subjectKey);
  if (!subjectId) { console.log("  ⚠ Subject not found, skip"); return; }

  // Delete old chunks for this document
  const { data: oldDocs } = await supabase.from("documents").select("id").eq("subject_id", subjectId);
  if (oldDocs?.length) {
    for (const d of oldDocs) {
      await supabase.from("chunks").delete().eq("document_id", d.id);
    }
    console.log(`  🗑 Cleared ${oldDocs.length} old doc(s)`);
  }

  // Determine language for OCR
  const lang = filename.startsWith("english") ? "eng" : "ara+eng";

  // OCR the PDF
  const text = ocrPdf(filepath, lang);
  const ratio = arabicRatio(text);
  console.log(`  📊 ${text.length} chars, ${Math.round(ratio * 100)}% Arabic`);

  if (text.length < 200) {
    console.log("  ⚠ Too little text, skipping");
    return;
  }

  // Save OCR text for reference
  writeFileSync(join(TEMP_DIR, `${basename(filename, ".pdf")}.txt`), text);

  // Create document
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .insert({ title: filename.replace(".pdf", "").replace(/_/g, " "), subject_id: subjectId, file_type: "textbook", source_url: filepath })
    .select("id")
    .single();

  if (docErr) { console.log(`  ✗ Doc error: ${docErr.message}`); return; }

  // Chunk, embed, store
  const chunks = chunkText(text);
  console.log(`  🔪 ${chunks.length} chunks`);

  let stored = 0;
  for (let i = 0; i < chunks.length; i += 5) {
    const batch = chunks.slice(i, i + 5);
    const rows = [];
    for (const chunk of batch) {
      const embedding = await getEmbedding(chunk);
      if (!embedding) continue;
      rows.push({
        document_id: doc.id, subject_id: subjectId,
        content: chunk, embedding, chapter: null, page_number: null,
      });
    }
    if (rows.length) {
      const { error } = await supabase.from("chunks").insert(rows);
      if (!error) stored += rows.length;
    }
    process.stdout.write(`\r  💾 ${stored}/${chunks.length} embedded & stored`);
  }
  console.log(`\n  ✓ Done: ${stored} chunks`);
}

async function main() {
  console.log("🔍 OCR Ingestion Pipeline\n");

  // Verify deps
  if (!existsSync(TESSERACT)) { console.log("❌ Tesseract not found at", TESSERACT); return; }
  if (!existsSync(join(TESSDATA, "ara.traineddata"))) { console.log("❌ ara.traineddata not found"); return; }

  if (!existsSync(TEMP_DIR)) mkdirSync(TEMP_DIR, { recursive: true });

  // Determine which files to process
  const targetFile = process.argv[2];
  let files;
  if (targetFile) {
    files = [targetFile];
  } else {
    // Process all PDFs that need OCR (skip ones with good pdfjs extraction)
    const GOOD_PDFJS = ["history.pdf", "geography.pdf", "biology.pdf"];
    files = readdirSync(DATA_DIR)
      .filter((f) => f.endsWith(".pdf") && !GOOD_PDFJS.includes(f));
  }

  console.log(`Processing ${files.length} PDFs:\n${files.map(f => "  - " + f).join("\n")}\n`);

  for (const file of files) {
    const subjectKey = FILE_TO_SUBJECT[file];
    if (!subjectKey) { console.log(`⚠ Unknown: ${file}`); continue; }
    await ingestPDF(join(DATA_DIR, file), subjectKey);
  }

  console.log("\n✅ OCR ingestion complete!");
}

main().catch(console.error);
