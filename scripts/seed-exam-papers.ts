#!/usr/bin/env npx tsx
/**
 * seed-exam-papers.ts
 *
 * Reads data/exam-papers.json (37 curated past Sudanese Certificate papers),
 * maps each paper's subject slug to a Supabase UUID via resolveSubjectId(),
 * and upserts rows into the exam_papers table.
 *
 * Also regenerates supabase/seed-exam-papers.sql with all valid papers.
 *
 * Usage:
 *   npx tsx scripts/seed-exam-papers.ts              Seed all papers to Supabase
 *   npx tsx scripts/seed-exam-papers.ts --dry-run     Parse and map only, no DB writes
 *   npx tsx scripts/seed-exam-papers.ts --sql-only    Regenerate SQL file only, no DB writes
 */

import dotenv from "dotenv";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

// Load .env.local for Supabase credentials
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, "..", ".env.local") });

import { createClient } from "@supabase/supabase-js";
import { resolveSubjectId } from "@/lib/subjects";
import { SUBJECTS } from "@/lib/constants";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DATA_PATH = join(__dirname, "..", "data", "exam-papers.json");
const SQL_OUTPUT_PATH = join(__dirname, "..", "supabase", "seed-exam-papers.sql");

/**
 * Maps paper JSON slugs that don't match constants.ts subject IDs.
 * Slugs NOT in this map pass through as-is to resolveSubjectId().
 */
const PAPER_SLUG_TO_APP_SLUG: Record<string, string> = {
  math_specialized: "math",
  islamic_education: "islamic",
  computer: "computer_science",
  islamic_studies_open: "islamic_studies",
};

/** Slugs to drop entirely (not official subjects). */
const DROP_SLUGS = new Set(["military"]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ExamPaperEntry {
  year: number;
  subject: string;
  title: string;
  url: string;
}

// ---------------------------------------------------------------------------
// Slug-to-nameEn mapping (for SQL generation)
// ---------------------------------------------------------------------------

/** Build a slug→nameEn map from constants + the paper slug overrides. */
function buildSlugToNameEn(): Record<string, string> {
  // Start with direct constants mappings
  const map: Record<string, string> = {};
  for (const s of SUBJECTS) {
    map[s.id] = s.nameEn;
  }
  return map;
}

const SLUG_TO_NAME_EN = buildSlugToNameEn();

function resolveNameEn(paperSlug: string): string | null {
  if (DROP_SLUGS.has(paperSlug)) return null;
  const appSlug = PAPER_SLUG_TO_APP_SLUG[paperSlug] ?? paperSlug;
  return SLUG_TO_NAME_EN[appSlug] ?? null;
}

// ---------------------------------------------------------------------------
// Data loading and validation
// ---------------------------------------------------------------------------

function loadPapers(): ExamPaperEntry[] {
  if (!existsSync(DATA_PATH)) {
    console.error(`[seed-exam-papers] FATAL: ${DATA_PATH} not found`);
    process.exit(1);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(DATA_PATH, "utf-8"));
  } catch (err) {
    console.error(`[seed-exam-papers] FATAL: Failed to parse exam-papers.json: ${err}`);
    process.exit(1);
  }

  if (!Array.isArray(raw)) {
    console.error("[seed-exam-papers] FATAL: exam-papers.json must be an array");
    process.exit(1);
  }

  // Validate each entry
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i] as Record<string, unknown>;
    const missing: string[] = [];
    if (typeof entry.year !== "number") missing.push("year");
    if (typeof entry.subject !== "string") missing.push("subject");
    if (typeof entry.title !== "string") missing.push("title");
    if (typeof entry.url !== "string") missing.push("url");
    if (missing.length > 0) {
      console.error(
        `[seed-exam-papers] FATAL: Entry ${i} missing fields: ${missing.join(", ")}`,
      );
      process.exit(1);
    }
  }

  return raw as ExamPaperEntry[];
}

// ---------------------------------------------------------------------------
// SQL generation
// ---------------------------------------------------------------------------

function generateSQL(papers: ExamPaperEntry[]): string {
  const validPapers = papers.filter((p) => !DROP_SLUGS.has(p.subject));

  // Group by year (descending)
  const byYear = new Map<number, ExamPaperEntry[]>();
  for (const p of validPapers) {
    if (!byYear.has(p.year)) byYear.set(p.year, []);
    byYear.get(p.year)!.push(p);
  }

  const years = Array.from(byYear.keys()).sort((a, b) => b - a);

  const lines: string[] = [
    "-- =============================================================================",
    "-- Seed: Exam Papers (past Sudanese Certificate papers)",
    "-- Auto-generated by scripts/seed-exam-papers.ts",
    `-- Total: ${validPapers.length} papers across ${years.length} years`,
    "-- =============================================================================",
    "",
  ];

  for (const year of years) {
    const yearPapers = byYear.get(year)!;
    lines.push(`-- ${year} papers`);
    lines.push("INSERT INTO public.exam_papers (subject_id, year, title, file_url) VALUES");

    const valueBlocks: string[] = [];
    for (const p of yearPapers) {
      const nameEn = resolveNameEn(p.subject);
      if (!nameEn) continue; // shouldn't happen after filter, but defensive

      // Escape single quotes in title and URL
      const safeTitle = p.title.replace(/'/g, "''");
      const safeUrl = p.url.replace(/'/g, "''");

      valueBlocks.push(
        `  ((SELECT id FROM public.subjects WHERE name_en = '${nameEn}' LIMIT 1),\n` +
        `   ${p.year}, '${safeTitle}',\n` +
        `   '${safeUrl}')`,
      );
    }

    lines.push(valueBlocks.join(",\n\n"));
    lines.push("ON CONFLICT DO NOTHING;");
    lines.push("");
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// DB seeding
// ---------------------------------------------------------------------------

async function seedToDatabase(papers: ExamPaperEntry[]): Promise<{
  inserted: number;
  skipped: number;
  failed: number;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error(
      "[seed-exam-papers] FATAL: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY",
    );
    process.exit(1);
  }

  const supabase = createClient(url, key);
  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  for (const paper of papers) {
    if (DROP_SLUGS.has(paper.subject)) continue;

    const appSlug = PAPER_SLUG_TO_APP_SLUG[paper.subject] ?? paper.subject;

    // Resolve subject UUID
    let subjectId: string | null;
    try {
      subjectId = await resolveSubjectId(appSlug);
    } catch (err) {
      console.warn(
        `[seed-exam-papers] WARNING: resolveSubjectId("${appSlug}") failed: ${err}`,
      );
      failed++;
      continue;
    }

    if (!subjectId) {
      console.warn(
        `[seed-exam-papers] WARNING: No subject UUID for slug "${appSlug}" (paper: "${paper.title}") — skipping`,
      );
      failed++;
      continue;
    }

    // Check for existing row (idempotency)
    const { data: existing, error: checkError } = await supabase
      .from("exam_papers")
      .select("id")
      .eq("subject_id", subjectId)
      .eq("year", paper.year)
      .eq("title", paper.title)
      .limit(1);

    if (checkError) {
      console.warn(
        `[seed-exam-papers] WARNING: Check query failed for "${paper.title}": ${checkError.message}`,
      );
      // Retry once after 2s
      await sleep(2000);
      const { data: retryExisting, error: retryError } = await supabase
        .from("exam_papers")
        .select("id")
        .eq("subject_id", subjectId)
        .eq("year", paper.year)
        .eq("title", paper.title)
        .limit(1);
      if (retryError) {
        console.error(
          `[seed-exam-papers] ERROR: Retry also failed for "${paper.title}": ${retryError.message}`,
        );
        failed++;
        continue;
      }
      if (retryExisting && retryExisting.length > 0) {
        skipped++;
        continue;
      }
    } else if (existing && existing.length > 0) {
      skipped++;
      continue;
    }

    // Insert
    const { error: insertError } = await supabase.from("exam_papers").insert({
      subject_id: subjectId,
      year: paper.year,
      title: paper.title,
      file_url: paper.url,
    });

    if (insertError) {
      console.warn(
        `[seed-exam-papers] WARNING: Insert failed for "${paper.title}": ${insertError.message}`,
      );
      // Retry once after 2s
      await sleep(2000);
      const { error: retryInsertError } = await supabase.from("exam_papers").insert({
        subject_id: subjectId,
        year: paper.year,
        title: paper.title,
        file_url: paper.url,
      });
      if (retryInsertError) {
        console.error(
          `[seed-exam-papers] ERROR: Retry insert also failed for "${paper.title}": ${retryInsertError.message}`,
        );
        failed++;
        continue;
      }
    }

    inserted++;
    console.log(`  ✓ Inserted: ${paper.title}`);
  }

  return { inserted, skipped, failed };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sqlOnly = args.includes("--sql-only");

  console.log("[seed-exam-papers] Loading exam papers data...");
  const allPapers = loadPapers();
  console.log(`[seed-exam-papers] Loaded ${allPapers.length} total entries`);

  // Filter out dropped slugs
  const validPapers = allPapers.filter((p) => !DROP_SLUGS.has(p.subject));
  const droppedCount = allPapers.length - validPapers.length;
  console.log(
    `[seed-exam-papers] ${validPapers.length} valid papers (${droppedCount} dropped: ${Array.from(DROP_SLUGS).join(", ")})`,
  );

  // Validate all slugs resolve to known subjects
  const unmappedSlugs = new Set<string>();
  for (const p of validPapers) {
    const appSlug = PAPER_SLUG_TO_APP_SLUG[p.subject] ?? p.subject;
    const nameEn = SLUG_TO_NAME_EN[appSlug];
    if (!nameEn) {
      unmappedSlugs.add(p.subject);
    }
  }

  if (unmappedSlugs.size > 0) {
    console.error(
      `[seed-exam-papers] FATAL: Unmapped slugs: ${Array.from(unmappedSlugs).join(", ")}`,
    );
    process.exit(1);
  }

  // Show mapping summary
  console.log("\n[seed-exam-papers] Slug mapping summary:");
  const slugCounts = new Map<string, number>();
  for (const p of validPapers) {
    const appSlug = PAPER_SLUG_TO_APP_SLUG[p.subject] ?? p.subject;
    const nameEn = SLUG_TO_NAME_EN[appSlug]!;
    const key = `${p.subject} → ${appSlug} → ${nameEn}`;
    slugCounts.set(key, (slugCounts.get(key) ?? 0) + 1);
  }
  for (const [mapping, count] of Array.from(slugCounts.entries()).sort()) {
    console.log(`  ${mapping} (${count} papers)`);
  }

  // Generate SQL
  console.log("\n[seed-exam-papers] Generating seed SQL...");
  const sql = generateSQL(allPapers);
  writeFileSync(SQL_OUTPUT_PATH, sql, "utf-8");
  console.log(`[seed-exam-papers] Wrote ${SQL_OUTPUT_PATH}`);

  if (dryRun) {
    console.log("\n[seed-exam-papers] DRY RUN — no database writes.");
    console.log(`[seed-exam-papers] ✅ Complete: ${validPapers.length} papers mapped successfully.`);
    return;
  }

  if (sqlOnly) {
    console.log("\n[seed-exam-papers] SQL-ONLY — no database writes.");
    console.log(`[seed-exam-papers] ✅ Complete: SQL regenerated with ${validPapers.length} papers.`);
    return;
  }

  // Seed to database
  console.log("\n[seed-exam-papers] Seeding to database...");
  const { inserted, skipped, failed } = await seedToDatabase(validPapers);

  console.log("\n[seed-exam-papers] ════════════════════════════════════════");
  console.log(`[seed-exam-papers] ✅ Complete:`);
  console.log(`[seed-exam-papers]   Inserted: ${inserted}`);
  console.log(`[seed-exam-papers]   Skipped (existing): ${skipped}`);
  console.log(`[seed-exam-papers]   Failed: ${failed}`);
  console.log(`[seed-exam-papers]   Total valid: ${validPapers.length}`);
  console.log("[seed-exam-papers] ════════════════════════════════════════");

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[seed-exam-papers] FATAL:", err);
  process.exit(1);
});
