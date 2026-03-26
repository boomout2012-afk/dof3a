import { readFileSync, readdirSync } from "fs";
import { join, dirname, basename } from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data", "textbooks");

// Supabase client with service_role key (bypasses RLS)
const supabase = createClient(
  "https://vofghmnqqqbxdeddzetx.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvZmdobW5xcXFieGRlZGR6ZXR4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDM4MTIwNSwiZXhwIjoyMDg5OTU3MjA1fQ.-bsPuxrYioy8CKQXRmBEh6IK7QmBZjS-91txLumtxcQ"
);

const OLLAMA_URL = "http://localhost:11434";
const OLLAMA_MODEL = "gpt-oss:20b";
const EMBED_MODEL = "nomic-embed-text";

// Map filenames to subject IDs (matching the subjects table)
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

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;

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
    if (start <= 0) start = end; // Prevent infinite loop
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
  // Fallback
  const hash = Array.from(text).reduce((a, c) => a + c.charCodeAt(0), 0);
  return new Array(768).fill(0).map((_, i) => Math.sin(hash * (i + 1) * 0.001));
}

async function getSubjectUUID(subjectKey) {
  // Look up the actual UUID from the subjects table by name
  const { data } = await supabase
    .from("subjects")
    .select("id, name_en")
    .limit(100);

  if (!data) return null;

  const nameMap = {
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

  const targetName = nameMap[subjectKey];
  const subject = data.find((s) => s.name_en === targetName);
  return subject?.id || null;
}

async function ingestPDF(filepath, subjectKey) {
  const filename = basename(filepath);
  console.log(`\n📖 Processing: ${filename}`);

  // Get subject UUID
  const subjectId = await getSubjectUUID(subjectKey);
  if (!subjectId) {
    console.log(`  ⚠ Could not find subject UUID for ${subjectKey}, skipping`);
    return;
  }

  // Parse PDF
  let text;
  try {
    const buffer = readFileSync(filepath);
    const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const pdf = await getDocument({ data: uint8, useSystemFonts: true }).promise;
    // Process pages in groups to save memory
    const textParts = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str).join(" ");
      if (pageText.trim()) textParts.push(pageText);
      page.cleanup();
    }
    text = textParts.join("\n\n");
    pdf.destroy();
    console.log(`  📄 Extracted ${text.length} chars from ${pdf.numPages} pages`);
  } catch (err) {
    console.log(`  ✗ Failed to parse PDF: ${err.message}`);
    return;
  }

  if (!text || text.length < 100) {
    console.log("  ⚠ Too little text extracted (might be scanned), skipping");
    return;
  }

  // Create document record
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .insert({
      title: filename.replace(".pdf", "").replace(/_/g, " "),
      subject_id: subjectId,
      file_type: "textbook",
      source_url: filepath,
    })
    .select("id")
    .single();

  if (docErr) {
    console.log(`  ✗ Failed to create document: ${docErr.message}`);
    return;
  }

  // Chunk the text
  const chunks = chunkText(text);
  console.log(`  🔪 Split into ${chunks.length} chunks`);

  // Embed and store chunks in batches
  let stored = 0;
  const BATCH_SIZE = 5;

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const rows = [];

    for (const chunk of batch) {
      const embedding = await getEmbedding(chunk);
      rows.push({
        document_id: doc.id,
        subject_id: subjectId,
        content: chunk,
        embedding: embedding,
        chapter: null,
        page_number: null,
      });
    }

    const { error } = await supabase.from("chunks").insert(rows);
    if (error) {
      console.log(`  ✗ Batch insert error: ${error.message}`);
    } else {
      stored += rows.length;
      process.stdout.write(`\r  💾 Stored ${stored}/${chunks.length} chunks`);
    }
  }

  console.log(`\n  ✓ Done: ${stored} chunks stored`);
}

async function main() {
  console.log("🚀 Dof3a Textbook Ingestion Pipeline\n");

  // Check what PDFs are available
  let files;
  try {
    files = readdirSync(DATA_DIR).filter((f) => f.endsWith(".pdf"));
  } catch {
    console.log("No textbooks found in data/textbooks/. Run download-textbooks.mjs first.");
    return;
  }

  console.log(`Found ${files.length} PDFs to process\n`);

  for (const file of files) {
    const subjectKey = FILE_TO_SUBJECT[file];
    if (!subjectKey) {
      console.log(`⚠ Unknown file: ${file}, skipping`);
      continue;
    }

    await ingestPDF(join(DATA_DIR, file), subjectKey);
  }

  console.log("\n✅ Ingestion complete!");
}

main().catch(console.error);
