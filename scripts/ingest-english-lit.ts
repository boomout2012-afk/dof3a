#!/usr/bin/env npx tsx
/**
 * ingest-english-lit.ts
 *
 * Ingests English Literature content into Supabase for the Dof3a RAG pipeline.
 *
 * Sources:
 * 1. 12 sudanexams.com Q&A posts about Things Fall Apart and Our Mutual Friend
 *    (from data/sudanexams/manifest.json — these had `subject: undefined` so the
 *    main sudanexams ingestion script skipped them)
 * 2. A Gemini-generated structured study reference covering both novels
 *    (plot summaries, characters, themes, quotes, exam tips)
 *
 * Follows the same patterns as scripts/ingest-sudanexams.ts:
 * - Service-role Supabase client (bypasses RLS)
 * - Subject UUID lookup
 * - Batch-of-5 embedding with exponential backoff retry
 * - Clean-and-replace by document title to prevent duplicates on re-run
 *
 * Usage:
 *   npx tsx scripts/ingest-english-lit.ts              Ingest all content
 *   npx tsx scripts/ingest-english-lit.ts --dry-run    Chunk only, no DB/embedding writes
 *   npx tsx scripts/ingest-english-lit.ts --help       Show this help
 */

import dotenv from "dotenv";
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

// Load .env.local for Supabase credentials and Gemini API key
dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chunkDocument, type Chunk } from "@/lib/rag/chunker";
import { embedText } from "@/lib/rag/embeddings";
// getProvider used indirectly via embedText; study reference uses callGeminiDirect

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const __dirname = dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = join(__dirname, "..", "data", "sudanexams", "manifest.json");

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

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const HELP = args.includes("--help") || args.includes("-h");

if (HELP) {
  console.log(`
Dof3a English Literature Ingestion Script

Ingests English Literature content from:
  1. 12 sudanexams.com Q&A posts (Things Fall Apart + Our Mutual Friend)
  2. AI-generated structured study reference for both novels

Usage:
  npx tsx scripts/ingest-english-lit.ts              Ingest all content
  npx tsx scripts/ingest-english-lit.ts --dry-run    Chunk only, no DB/embedding writes
  npx tsx scripts/ingest-english-lit.ts --help       Show this help

Prerequisites:
  - data/sudanexams/manifest.json must exist
  - Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY in .env.local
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
// Helpers
// ---------------------------------------------------------------------------
async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const EMBED_RETRY_BACKOFF = [3, 8, 15, 30, 60]; // seconds

/**
 * Embed a single text with exponential backoff retry.
 * Follows K001: call embedText which calls getProvider().generateEmbedding() as method.
 */
async function embedWithRetry(
  text: string,
  label: string,
): Promise<number[] | null> {
  for (let attempt = 0; attempt < EMBED_RETRY_BACKOFF.length; attempt++) {
    try {
      return await embedText(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < EMBED_RETRY_BACKOFF.length - 1) {
        const waitSec = EMBED_RETRY_BACKOFF[attempt];
        process.stdout.write(`\n  ⚠ Embedding retry ${label} in ${waitSec}s: ${msg}`);
        await sleep(waitSec * 1000);
      } else {
        console.error(`\n  ❌ Embedding failed for ${label} after ${EMBED_RETRY_BACKOFF.length} attempts: ${msg}`);
        return null;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. Filter English Literature posts from manifest
// ---------------------------------------------------------------------------
const ENGLISH_LIT_TITLE_PATTERNS = [
  /Things Fall Apart/i,
  /Our Mutual Friend/i,
  /صديقنا المشترك/,
];

function filterEnglishLitPosts(manifest: Manifest): ManifestPost[] {
  return manifest.posts.filter((post) => {
    // Match by title text
    const titleMatch = ENGLISH_LIT_TITLE_PATTERNS.some((re) => re.test(post.title));
    if (titleMatch) return true;
    // Match by labels
    if (post.labels) {
      const labelMatch = post.labels.some((label) =>
        ENGLISH_LIT_TITLE_PATTERNS.some((re) => re.test(label))
      );
      if (labelMatch) return true;
    }
    return false;
  });
}

// ---------------------------------------------------------------------------
// 2. Generate structured study reference via Gemini
// ---------------------------------------------------------------------------
/**
 * Call Gemini REST API directly for study reference generation.
 * Extracts text from ALL non-thought parts (gemini-2.5-flash returns
 * thinking parts that the standard generateText() skips by reading only parts[0]).
 */
async function callGeminiDirect(prompt: string, systemPrompt: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const parts = data.candidates?.[0]?.content?.parts || [];

  // Concatenate all non-thought text parts
  let text = "";
  for (const part of parts) {
    if (!part.thought && part.text) {
      text += part.text;
    }
  }
  return text;
}

async function generateStudyReference(): Promise<string> {
  console.log("\n📚 Generating structured study reference via Gemini...");

  const systemPrompt = `أنت مدرس أدب إنجليزي متخصص في منهج الشهادة السودانية.
اكتب بالعربية مع ذكر المصطلحات الإنجليزية بين قوسين.`;

  // Generate two separate references for reliability (shorter prompts work better)
  const tfaPrompt = `اكتب مرجعاً دراسياً شاملاً لطلاب الشهادة السودانية عن رواية Things Fall Apart لتشينوا أتشيبي (Chinua Achebe).

يجب أن يشمل المرجع:

الفصل الأول: ملخص الرواية
[صفحة 1]
ملخص مفصل للأحداث مقسم حسب الأجزاء الثلاثة:
- Part 1 الفصول 1-13: حياة أوكونكو في أوميفيا
- Part 2 الفصول 14-19: نفي أوكونكو إلى مبانتا
- Part 3 الفصول 20-25: عودة أوكونكو والصدام مع المبشرين

الفصل الثاني: الشخصيات
[صفحة 2]
وصف تفصيلي لكل شخصية: Okonkwo, Nwoye, Ikemefuna, Ezinma, Obierika, Unoka, Mr. Brown, Rev. Smith, District Commissioner

الفصل الثالث: الموضوعات
[صفحة 3]
الصراع بين التقاليد والحداثة، الرجولة والخوف، العدالة، الدين، تأثير الاستعمار

الفصل الرابع: اقتباسات مهمة
[صفحة 4]
10 اقتباسات مهمة مع شرحها ونسبتها للشخصيات

الفصل الخامس: أسئلة وأجوبة نموذجية
[صفحة 5]
15 سؤالاً متوقعاً مع إجابات تفصيلية`;

  const omfPrompt = `اكتب مرجعاً دراسياً شاملاً لطلاب الشهادة السودانية عن رواية Our Mutual Friend (صديقنا المشترك) لتشارلز ديكنز (Charles Dickens).

يجب أن يشمل المرجع:

الفصل الأول: ملخص الرواية
[صفحة 6]
ملخص مفصل مقسم حسب الأجزاء الأربعة (Book 1-4)

الفصل الثاني: الشخصيات
[صفحة 7]
وصف تفصيلي: John Harmon/Rokesmith, Bella Wilfer, Mr. Boffin, Mrs. Boffin, Lizzie Hexam, Eugene Wrayburn, Bradley Headstone, Silas Wegg, Mr. Venus, Charley Hexam, Rogue Riderhood

الفصل الثالث: الموضوعات
[صفحة 8]
المال والجشع، الهوية والتنكر، الطبقات الاجتماعية، الحب والزواج، نهر التايمز كرمز

الفصل الرابع: اقتباسات مهمة
[صفحة 9]
10 اقتباسات مهمة مع شرحها

الفصل الخامس: أسئلة وأجوبة نموذجية
[صفحة 10]
15 سؤالاً متوقعاً مع إجابات تفصيلية`;

  console.log("  📖 Generating Things Fall Apart reference...");
  const tfaRef = await callGeminiDirect(tfaPrompt, systemPrompt);
  console.log(`  ✓ TFA reference: ${tfaRef.length.toLocaleString()} chars`);

  console.log("  📖 Generating Our Mutual Friend reference...");
  const omfRef = await callGeminiDirect(omfPrompt, systemPrompt);
  console.log(`  ✓ OMF reference: ${omfRef.length.toLocaleString()} chars`);

  const combined = tfaRef + "\n\n" + omfRef;
  console.log(`  ✓ Combined study reference: ${combined.length.toLocaleString()} chars`);
  return combined;
}

// ---------------------------------------------------------------------------
// 3. Ingest content: chunk → embed → store
// ---------------------------------------------------------------------------

interface IngestStats {
  title: string;
  textLength: number;
  chunkCount: number;
  embeddingsGenerated: number;
  chunksStored: number;
}

async function ingestDocument(
  supabase: SupabaseClient | null,
  subjectId: string,
  title: string,
  text: string,
  chapter: string,
  sourceUrl: string,
  fileType: string,
): Promise<IngestStats> {
  const stats: IngestStats = {
    title,
    textLength: text.length,
    chunkCount: 0,
    embeddingsGenerated: 0,
    chunksStored: 0,
  };

  // Chunk the text
  const chunks = chunkDocument(text);
  stats.chunkCount = chunks.length;
  console.log(`  🔪 Chunks: ${chunks.length} (${text.length.toLocaleString()} chars)`);

  if (chunks.length === 0) {
    console.log("  ⚠ No chunks produced — skipping");
    return stats;
  }

  if (DRY_RUN || !supabase) {
    console.log("  🏜️  Dry run — skipping embeddings and DB writes");
    const sample = chunks[0];
    console.log(`  📋 Sample: ${sample.content.slice(0, 80)}...`);
    if (sample.metadata.chapter) console.log(`  📖 Chapter: ${sample.metadata.chapter}`);
    if (sample.metadata.page) console.log(`  📄 Page: ${sample.metadata.page}`);
    return stats;
  }

  // --- Clean-and-replace: delete existing documents with matching title + subject ---
  const { data: oldDocs } = await supabase
    .from("documents")
    .select("id")
    .eq("title", title)
    .eq("subject_id", subjectId);

  if (oldDocs && oldDocs.length > 0) {
    for (const d of oldDocs) {
      await supabase.from("chunks").delete().eq("document_id", d.id);
      await supabase.from("documents").delete().eq("id", d.id);
    }
    console.log(`  🗑️  Deleted ${oldDocs.length} old doc(s) with title "${title.slice(0, 40)}"`);
  }

  // --- Create document row ---
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .insert({
      title: title.slice(0, 200),
      subject_id: subjectId,
      file_type: fileType,
      source_url: sourceUrl,
      chapter,
    })
    .select("id")
    .single();

  if (docErr || !doc) {
    console.error(`  ✗ Document insert failed: ${docErr?.message ?? "no data returned"}`);
    return stats;
  }

  // --- Embed and store chunks in batches of 5 ---
  const BATCH_SIZE = 5;

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const rows: Array<{
      document_id: string;
      subject_id: string;
      content: string;
      embedding: number[];
      chapter: string | null;
      page_number: number | null;
    }> = [];

    for (let j = 0; j < batch.length; j++) {
      const embedding = await embedWithRetry(
        batch[j].content,
        `chunk ${i + j + 1}/${chunks.length}`,
      );
      if (!embedding) continue;
      stats.embeddingsGenerated++;

      rows.push({
        document_id: doc.id,
        subject_id: subjectId,
        content: batch[j].content,
        embedding,
        chapter: batch[j].metadata.chapter ?? chapter,
        page_number: batch[j].metadata.page ?? null,
      });
    }

    if (rows.length > 0) {
      const { error } = await supabase.from("chunks").insert(rows);
      if (error) {
        console.error(`\n  ✗ Chunk insert error (batch ${Math.floor(i / BATCH_SIZE) + 1}): ${error.message}`);
      } else {
        stats.chunksStored += rows.length;
      }
    }

    process.stdout.write(
      `\r  💾 Progress: ${stats.chunksStored}/${chunks.length} stored, ${stats.embeddingsGenerated}/${chunks.length} embedded`
    );
  }

  console.log(); // newline after progress
  return stats;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("🚀 Dof3a English Literature Ingestion");
  console.log(`   Mode: ${DRY_RUN ? "DRY RUN (no DB writes)" : "LIVE"}`);

  // --- Load manifest ---
  if (!existsSync(MANIFEST_PATH)) {
    console.error("❌ Manifest not found at", MANIFEST_PATH);
    console.error("   Run scrape-sudanexams.ts first.");
    process.exit(1);
  }

  const manifest: Manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8"));
  console.log(`   Manifest: ${manifest.posts.length} posts`);

  // --- Filter English Lit posts ---
  const litPosts = filterEnglishLitPosts(manifest);
  console.log(`   English Lit posts found: ${litPosts.length}`);

  if (litPosts.length === 0) {
    console.error("❌ No English Literature posts found in manifest");
    process.exit(1);
  }

  // Separate by novel
  const tfaPosts = litPosts.filter((p) =>
    /Things Fall Apart/i.test(p.title) ||
    (p.labels && p.labels.some((l) => /Things Fall Apart/i.test(l)))
  );
  const omfPosts = litPosts.filter((p) =>
    /Our Mutual Friend|صديقنا المشترك/i.test(p.title) ||
    (p.labels && p.labels.some((l) => /Our Mutual Friend/i.test(l)))
  );
  console.log(`   Things Fall Apart: ${tfaPosts.length} posts`);
  console.log(`   Our Mutual Friend: ${omfPosts.length} posts`);

  const totalInlineChars = litPosts.reduce((sum, p) => sum + (p.inlineText?.length ?? 0), 0);
  console.log(`   Total inline text: ${totalInlineChars.toLocaleString()} chars`);

  // --- Initialize Supabase and look up subject UUID ---
  let supabase: SupabaseClient | null = null;
  let subjectId: string | null = null;

  if (!DRY_RUN) {
    supabase = createSupabaseAdmin();
    console.log("   ✓ Supabase client initialized");

    const { data, error } = await supabase
      .from("subjects")
      .select("id")
      .eq("name_en", "English Literature")
      .single();

    if (error || !data) {
      console.error(`❌ Subject lookup failed: ${error?.message ?? "English Literature not found"}`);
      process.exit(1);
    }
    subjectId = data.id;
    console.log(`   ✓ English Literature subject ID: ${subjectId}`);
  }

  const allStats: IngestStats[] = [];

  // =========================================================================
  // Part 1: Ingest Q&A posts from manifest
  // =========================================================================
  console.log("\n" + "═".repeat(60));
  console.log("📝 PART 1: sudanexams.com Q&A Posts");
  console.log("═".repeat(60));

  // Combine TFA posts into a single document, sorted by part number
  const tfaSorted = [...tfaPosts].sort((a, b) => {
    const numA = parseInt(a.title.match(/\(\s*(\d+)\s*\)/)?.[1] ?? "0");
    const numB = parseInt(b.title.match(/\(\s*(\d+)\s*\)/)?.[1] ?? "0");
    return numA - numB;
  });

  const tfaText = tfaSorted
    .map((p, i) => {
      const partNum = p.title.match(/\(\s*(\d+)\s*\)/)?.[1] ?? String(i + 1);
      return `الفصل ${partNum}: Things Fall Apart - الجزء ${partNum}\n\n${p.inlineText}`;
    })
    .join("\n\n---\n\n");

  console.log(`\n📄 Things Fall Apart Q&A (${tfaPosts.length} posts combined)`);
  const tfaStats = await ingestDocument(
    supabase,
    subjectId ?? "",
    "Things Fall Apart - أسئلة وأجوبة",
    tfaText,
    "Things Fall Apart",
    tfaSorted[0]?.url ?? "sudanexams-tfa",
    "article",
  );
  allStats.push(tfaStats);

  // Combine OMF posts into a single document, sorted by part number
  const omfSorted = [...omfPosts].sort((a, b) => {
    const extractNum = (t: string) => {
      const arabic = t.match(/الجزء\s+(الأول|الثاني|الثالث|الرابع|الخامس|السادس)/);
      if (arabic) {
        const ordinals: Record<string, number> = {
          "الأول": 1, "الثاني": 2, "الثالث": 3,
          "الرابع": 4, "الخامس": 5, "السادس": 6,
        };
        return ordinals[arabic[1]] ?? 0;
      }
      return 0;
    };
    return extractNum(a.title) - extractNum(b.title);
  });

  const omfText = omfSorted
    .map((p, i) => {
      return `الفصل ${i + 1}: Our Mutual Friend - الجزء ${i + 1}\n\n${p.inlineText}`;
    })
    .join("\n\n---\n\n");

  console.log(`\n📄 Our Mutual Friend Q&A (${omfPosts.length} posts combined)`);
  const omfStats = await ingestDocument(
    supabase,
    subjectId ?? "",
    "Our Mutual Friend - أسئلة وأجوبة",
    omfText,
    "Our Mutual Friend",
    omfSorted[0]?.url ?? "sudanexams-omf",
    "article",
  );
  allStats.push(omfStats);

  // =========================================================================
  // Part 2: Generate and ingest study reference
  // =========================================================================
  console.log("\n" + "═".repeat(60));
  console.log("📚 PART 2: AI-Generated Study Reference");
  console.log("═".repeat(60));

  const studyRef = await generateStudyReference();

  console.log(`\n📄 Study Reference (both novels)`);
  const refStats = await ingestDocument(
    supabase,
    subjectId ?? "",
    "English Literature Study Reference - مرجع الأدب الإنجليزي",
    studyRef,
    "الأدب الإنجليزي",
    "gemini-study-reference",
    "article",
  );
  allStats.push(refStats);

  // =========================================================================
  // Summary
  // =========================================================================
  console.log("\n" + "═".repeat(60));
  console.log("📊 INGESTION SUMMARY");
  console.log("═".repeat(60));

  let totalChunks = 0;
  let totalEmbeddings = 0;
  let totalStored = 0;

  for (const s of allStats) {
    const status = DRY_RUN
      ? `${s.chunkCount} chunks (dry run)`
      : `✓ ${s.chunksStored} stored, ${s.embeddingsGenerated} embedded`;
    console.log(`  ${s.title.slice(0, 45).padEnd(47)} ${String(s.chunkCount).padStart(4)} chunks  ${status}`);
    totalChunks += s.chunkCount;
    totalEmbeddings += s.embeddingsGenerated;
    totalStored += s.chunksStored;
  }

  console.log("─".repeat(60));
  console.log(`  Total documents: ${allStats.length}`);
  console.log(`  Total chunks: ${totalChunks} (${totalEmbeddings} embedded, ${totalStored} stored)`);
  console.log(DRY_RUN ? "\n🏜️  Dry run complete (no data written)" : "\n✅ Ingestion complete!");
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
