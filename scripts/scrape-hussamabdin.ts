/**
 * hussamabdin.com/edsudan API scraper.
 *
 * Queries the edsudan REST API to fetch Year 12 (ثالث ثانوي) exam papers.
 * The site exposes:
 *   - GET /api_filters.php — available grades, courses, years, states
 *   - GET /api_search.php  — paginated search with filters
 *
 * Writes structured manifest to data/hussamabdin/manifest.json.
 *
 * Usage:
 *   npx tsx scripts/scrape-hussamabdin.ts              Scrape all Year 12 papers
 *   npx tsx scripts/scrape-hussamabdin.ts --dry-run    Fetch and display stats only
 */

import { writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, "..");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const BASE_URL = "https://hussamabdin.com/edsudan";
const SEARCH_URL = `${BASE_URL}/api_search.php`;
const GRADE_12_ID = 3; // grade_id for "ثالث ثانوي"
const PAGE_SIZE = 50;
const DELAY_MS = 1000; // Polite delay between API pages

// ---------------------------------------------------------------------------
// Course name → app subject slug mapping
// ---------------------------------------------------------------------------

const COURSE_TO_SUBJECT: Record<string, string> = {
  "الأحياء": "biology",
  "التاريخ": "history",
  "التربية إسلامية": "islamic",
  "التربية الإسلامية-أدبي": "islamic_studies",
  "الجغرافيا": "geography",
  "الرياضيات": "math",
  "الرياضيات الأساسية": "math_basic",
  "الرياضيات المتخصصة": "math",
  "العلوم الهندسية": "engineering",
  "الفنون والتصميم": "arts_design",
  "الفيزياء": "physics",
  "الكيمياء": "chemistry",
  "اللغة الإنجليزية": "english",
  "اللغة العربية": "arabic",
  "علوم الحاسوب": "computer_science",
};

/** Courses to skip (not in our Year 12 curriculum). */
const SKIP_COURSES = new Set([
  "العلوم العسكرية",
  "التكنولوجيا",
  "التربية التقنية",
  "العلوم",
]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ApiResult {
  id: number;
  file_path: string;
  year_name: string;
  state_name: string;
  administration_name: string;
  grade_name: string;
  course_name: string;
  paper_type_name: string; // "أسئلة" | "الإجابات"
  exam_type_name: string;  // "نهائي" | "تجريبي"
  grade_display: string;
  is_question: boolean;
  paired_id: number | null;
}

interface ApiResponse {
  success: boolean;
  count: number;
  page: number;
  limit: number;
  total_pages: number;
  has_more: boolean;
  results: ApiResult[];
}

export interface ManifestEntry {
  id: number;
  year: number;
  subject: string; // app slug
  courseName: string; // original Arabic course name
  title: string;
  fileUrl: string;
  paperType: "questions" | "answers";
  examType: "final" | "trial";
  state: string;
  pairedId: number | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildTitle(entry: ApiResult): string {
  const type = entry.paper_type_name === "أسئلة" ? "أسئلة" : "إجابات";
  const exam = entry.exam_type_name === "نهائي" ? "نهائي" : "تجريبي";
  return `${entry.course_name} — ${type} ${exam} ${entry.year_name} (${entry.state_name})`;
}

// ---------------------------------------------------------------------------
// Main scraper
// ---------------------------------------------------------------------------

async function scrapeAllPages(): Promise<ApiResult[]> {
  const allResults: ApiResult[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const url = `${SEARCH_URL}?grade_id=${GRADE_12_ID}&limit=${PAGE_SIZE}&page=${page}`;
    console.log(`  Fetching page ${page}... (${url})`);

    const res = await fetch(url);
    if (!res.ok) {
      console.error(`  HTTP ${res.status} on page ${page}, stopping.`);
      break;
    }

    const data: ApiResponse = await res.json();
    if (!data.success || !data.results?.length) {
      console.log(`  No more results on page ${page}.`);
      break;
    }

    allResults.push(...data.results);
    hasMore = data.has_more;
    page++;

    if (hasMore) await sleep(DELAY_MS);
  }

  return allResults;
}

function transformToManifest(results: ApiResult[]): ManifestEntry[] {
  const entries: ManifestEntry[] = [];
  let skipped = 0;
  let unmapped = 0;

  for (const r of results) {
    // Filter: only Year 12
    if (r.grade_name !== "12") continue;

    // Skip non-curriculum courses
    if (SKIP_COURSES.has(r.course_name)) {
      skipped++;
      continue;
    }

    const subject = COURSE_TO_SUBJECT[r.course_name];
    if (!subject) {
      console.warn(`  Unmapped course: "${r.course_name}" (id=${r.id})`);
      unmapped++;
      continue;
    }

    const year = parseInt(r.year_name, 10);
    if (isNaN(year)) continue;

    entries.push({
      id: r.id,
      year,
      subject,
      courseName: r.course_name,
      title: buildTitle(r),
      fileUrl: `${BASE_URL}/${r.file_path}`,
      paperType: r.is_question ? "questions" : "answers",
      examType: r.exam_type_name === "نهائي" ? "final" : "trial",
      state: r.state_name,
      pairedId: r.paired_id,
    });
  }

  console.log(`\n  Transformed: ${entries.length} entries, ${skipped} skipped (non-curriculum), ${unmapped} unmapped courses`);
  return entries;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log(`\n🔍 hussamabdin.com/edsudan scraper${isDryRun ? " (DRY RUN)" : ""}\n`);

  // 1. Scrape all Year 12 pages
  console.log("Step 1: Fetching Year 12 papers from API...");
  const rawResults = await scrapeAllPages();
  console.log(`  Total raw results: ${rawResults.length}`);

  // 2. Transform to manifest entries
  console.log("\nStep 2: Transforming to manifest...");
  const manifest = transformToManifest(rawResults);

  // 3. Stats
  const subjects = new Set(manifest.map((e) => e.subject));
  const years = new Set(manifest.map((e) => e.year));
  const questions = manifest.filter((e) => e.paperType === "questions").length;
  const answers = manifest.filter((e) => e.paperType === "answers").length;

  console.log(`\n📊 Summary:`);
  console.log(`  Papers: ${manifest.length} (${questions} questions, ${answers} answers)`);
  console.log(`  Subjects: ${subjects.size} — ${Array.from(subjects).sort().join(", ")}`);
  console.log(`  Years: ${Array.from(years).sort().join(", ")}`);

  if (isDryRun) {
    console.log("\n  (Dry run — not writing manifest.json)");
    // Show first 3 entries as sample
    console.log("\n  Sample entries:");
    manifest.slice(0, 3).forEach((e) => {
      console.log(`    ${e.title}`);
      console.log(`    → ${e.fileUrl}`);
    });
    return;
  }

  // 4. Write manifest
  const outputDir = join(PROJECT_ROOT, "data", "hussamabdin");
  mkdirSync(outputDir, { recursive: true });
  const outputPath = join(outputDir, "manifest.json");
  writeFileSync(outputPath, JSON.stringify(manifest, null, 2), "utf-8");
  console.log(`\n✅ Wrote ${manifest.length} entries to ${outputPath}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
