/**
 * sudanexams.com Blogger JSON API scraper.
 *
 * Crawls all posts via the Blogger JSON feed, extracts:
 *   - Google Drive PDF download links (via cheerio HTML parsing)
 *   - Inline text content (HTML → plain text)
 *   - Subject slug mappings (Arabic label → app subject ID)
 *   - Year (parsed from title)
 *   - Content type classification (exam, model_answer, article, etc.)
 *
 * Writes structured manifest to data/sudanexams/manifest.json.
 *
 * Usage:
 *   npx tsx scripts/scrape-sudanexams.ts
 */

import { writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, "..");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const FEED_BASE = "https://www.sudanexams.com/feeds/posts/default";
const PAGE_SIZE = 150; // Blogger max per request
const DELAY_MS = 1500; // Polite delay between API pages

// ---------------------------------------------------------------------------
// Label → Subject slug mapping
// ---------------------------------------------------------------------------

/** Maps Arabic blog labels to our app subject IDs (from constants.ts). */
const LABEL_TO_SUBJECT: Record<string, string> = {
  "الفيزياء": "physics",
  "الكيمياء": "chemistry",
  "الاحياء": "biology",
  "التربية الاسلامية": "islamic",
  "الدراسات الاسلامية": "islamic",
  "اللغة العربية": "arabic",
  "اللغة الانجليزية": "english",
  "التاريخ": "history",
  "الجغرافيا": "geography",
  "الرياضيات المتخصصة": "math",
  // English literature labels → english
  "Things Fall Apart": "english",
  "Our Mutual Friend": "english",
  "treasure island": "english",
};

/** Labels to skip entirely (non-exam content, per D017). */
const SKIP_LABELS = new Set([
  "خدمات",
  "تطوير الذات",
  "تقنية",
  "كتب",
  // Engineering/CS tracks not in our curriculum
  "الهندسية",
  "الحاسوب",
]);

/** Labels that are NOT subject labels but should not cause a post to be skipped.
 *  These are content-type or meta labels. */
const META_LABELS = new Set([
  "امتحانات الشهادة السودانية pdf",
  "اجابات نموذجية",
  "تجريبي",
  "شروحات",
  "شهادة الاساس",
  "اخبار الشهادة السودانية",
  "كتب انجليزية",
  "كتب سودانية",
  "اَخرى",
  "الصف الثاني",
  "الصف الأول",
  "المتوسطة",
  "العسكرية",
  "الفنون والتصميم",
  "كلية النيل الأبيض",
  "تجريبي الجزيرة",
  "الرائد",
  "المريح",
]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ManifestEntry {
  postId: string;
  title: string;
  published: string;
  url: string;
  year: number | null;
  labels: string[];
  subjectSlugs: string[];
  contentType: "exam" | "model_answer" | "trial_exam" | "explanation" | "article";
  pdfUrls: string[];
  inlineText: string;
}

interface Manifest {
  scrapedAt: string;
  totalBlogPosts: number;
  posts: ManifestEntry[];
  stats: {
    totalPosts: number;
    withPdfs: number;
    withInlineText: number;
    bySubject: Record<string, number>;
    byContentType: Record<string, number>;
    byYear: Record<string, number>;
    skippedPosts: number;
  };
}

// ---------------------------------------------------------------------------
// Blogger JSON API types (partial)
// ---------------------------------------------------------------------------

interface BloggerEntry {
  id: { $t: string };
  published: { $t: string };
  title: { $t: string };
  content?: { $t: string };
  category?: Array<{ term: string }>;
  link?: Array<{ rel: string; type: string; href: string }>;
}

interface BloggerFeed {
  feed: {
    entry?: BloggerEntry[];
    openSearch$totalResults: { $t: string };
    openSearch$startIndex: { $t: string };
    openSearch$itemsPerPage: { $t: string };
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Extract year from post title. Looks for 4-digit year patterns (2003-2029). */
function parseYear(title: string): number | null {
  const match = title.match(/(20[0-2]\d|200[3-9]|201\d|202\d)/);
  if (match) {
    const year = parseInt(match[1], 10);
    if (year >= 2003 && year <= 2029) return year;
  }
  return null;
}

/** Extract Google Drive download URLs from HTML content using cheerio. */
function extractPdfUrls(html: string): string[] {
  const $ = cheerio.load(html);
  const urls = new Set<string>();

  // Find all links
  $("a[href]").each((_i, el) => {
    const href = $(el).attr("href") || "";
    // Google Drive direct download links
    if (href.includes("docs.google.com/uc?export=download")) {
      // Decode HTML entities (&amp; → &)
      const decoded = href.replace(/&amp;/g, "&");
      urls.add(decoded);
    }
    // Google Drive file view links — extract ID and build download URL
    const viewMatch = href.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (viewMatch) {
      urls.add(`https://docs.google.com/uc?export=download&id=${viewMatch[1]}`);
    }
    // Google Drive open links
    const openMatch = href.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
    if (openMatch) {
      urls.add(`https://docs.google.com/uc?export=download&id=${openMatch[1]}`);
    }
  });

  return Array.from(urls);
}

/** Strip HTML to plain text using cheerio. */
function htmlToPlainText(html: string): string {
  const $ = cheerio.load(html);
  // Remove script/style
  $("script, style").remove();
  // Get text, collapse whitespace
  return $("body").text().replace(/\s+/g, " ").trim();
}

/** Classify content type from labels and title. */
function classifyContentType(
  labels: string[],
  title: string
): ManifestEntry["contentType"] {
  const labelSet = new Set(labels);
  const lowerTitle = title.toLowerCase();

  if (labelSet.has("اجابات نموذجية") || lowerTitle.includes("حل") || lowerTitle.includes("اجاب") || lowerTitle.includes("نموذج")) {
    return "model_answer";
  }
  if (labelSet.has("تجريبي") || lowerTitle.includes("تجريبي")) {
    return "trial_exam";
  }
  if (labelSet.has("شروحات") || lowerTitle.includes("شرح")) {
    return "explanation";
  }
  if (
    labelSet.has("امتحانات الشهادة السودانية pdf") ||
    lowerTitle.includes("امتحان") ||
    lowerTitle.includes("exam")
  ) {
    return "exam";
  }
  return "article";
}

/** Map labels to app subject slugs. Returns unique slugs. */
function mapSubjectSlugs(labels: string[]): string[] {
  const slugs = new Set<string>();
  for (const label of labels) {
    const slug = LABEL_TO_SUBJECT[label];
    if (slug) slugs.add(slug);
  }
  return Array.from(slugs);
}

/** Check if a post should be skipped based on its labels. */
function shouldSkip(labels: string[]): boolean {
  // Skip if ALL labels are in the skip set or meta-only labels with no subject mapping
  const hasSubjectLabel = labels.some((l) => LABEL_TO_SUBJECT[l] !== undefined);
  const hasSkipLabel = labels.some((l) => SKIP_LABELS.has(l));

  // If any label is a skip-only label and no subject label exists, skip
  if (hasSkipLabel && !hasSubjectLabel) return true;

  // If no subject label at all, skip (news, services, etc.)
  if (!hasSubjectLabel) return true;

  return false;
}

/** Get the alternate (public) URL for a post. */
function getPostUrl(entry: BloggerEntry): string {
  const altLink = entry.link?.find(
    (l) => l.rel === "alternate" && l.type === "text/html"
  );
  return altLink?.href || "";
}

/** Extract a stable post ID from the Blogger entry ID. */
function getPostId(entry: BloggerEntry): string {
  // ID format: tag:blogger.com,1999:blog-BLOGID.post-POSTID
  const match = entry.id.$t.match(/post-(\d+)/);
  return match ? match[1] : entry.id.$t;
}

// ---------------------------------------------------------------------------
// Main scraper
// ---------------------------------------------------------------------------

async function fetchPage(startIndex: number): Promise<BloggerFeed> {
  const url = `${FEED_BASE}?alt=json&max-results=${PAGE_SIZE}&start-index=${startIndex}`;
  console.log(`  Fetching: start-index=${startIndex}`);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return (await response.json()) as BloggerFeed;
}

async function scrapeAll(): Promise<{ entries: ManifestEntry[]; totalBlogPosts: number }> {
  const entries: ManifestEntry[] = [];
  let startIndex = 1;
  let totalResults = Infinity;
  let skipped = 0;
  let pageNum = 0;

  while (startIndex <= totalResults) {
    pageNum++;
    const data = await fetchPage(startIndex);
    totalResults = parseInt(data.feed.openSearch$totalResults.$t, 10);

    const pageEntries = data.feed.entry || [];
    console.log(`  Page ${pageNum}: ${pageEntries.length} entries (total: ${totalResults})`);

    for (const entry of pageEntries) {
      const labels = entry.category?.map((c) => c.term) || [];

      if (shouldSkip(labels)) {
        skipped++;
        continue;
      }

      const html = entry.content?.$t || "";
      const pdfUrls = extractPdfUrls(html);
      const inlineText = htmlToPlainText(html);
      const title = entry.title.$t;

      entries.push({
        postId: getPostId(entry),
        title,
        published: entry.published.$t,
        url: getPostUrl(entry),
        year: parseYear(title),
        labels,
        subjectSlugs: mapSubjectSlugs(labels),
        contentType: classifyContentType(labels, title),
        pdfUrls,
        inlineText: inlineText.length > 50 ? inlineText : "", // Skip trivially short content
      });
    }

    startIndex += PAGE_SIZE;

    // Polite delay between requests
    if (startIndex <= totalResults) {
      await sleep(DELAY_MS);
    }
  }

  console.log(`\n  Skipped ${skipped} non-exam posts`);
  return { entries, totalBlogPosts: totalResults };
}

function buildStats(posts: ManifestEntry[]) {
  const bySubject: Record<string, number> = {};
  const byContentType: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  let withPdfs = 0;
  let withInlineText = 0;

  for (const post of posts) {
    // Subject counts
    for (const slug of post.subjectSlugs) {
      bySubject[slug] = (bySubject[slug] || 0) + 1;
    }
    // Content type counts
    byContentType[post.contentType] = (byContentType[post.contentType] || 0) + 1;
    // Year counts
    if (post.year) {
      byYear[String(post.year)] = (byYear[String(post.year)] || 0) + 1;
    }
    if (post.pdfUrls.length > 0) withPdfs++;
    if (post.inlineText.length > 0) withInlineText++;
  }

  return { totalPosts: posts.length, withPdfs, withInlineText, bySubject, byContentType, byYear, skippedPosts: 0 };
}

async function main() {
  console.log("sudanexams.com scraper — Blogger JSON API\n");
  console.log("Scraping all posts...\n");

  const startTime = Date.now();
  const { entries: posts, totalBlogPosts } = await scrapeAll();
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  const stats = buildStats(posts);
  stats.skippedPosts = totalBlogPosts - posts.length;

  const manifest: Manifest = {
    scrapedAt: new Date().toISOString(),
    totalBlogPosts,
    posts,
    stats,
  };

  // Write manifest
  const outDir = join(PROJECT_ROOT, "data", "sudanexams");
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "manifest.json");
  writeFileSync(outPath, JSON.stringify(manifest, null, 2), "utf-8");

  console.log(`\nDone in ${elapsed}s`);
  console.log(`\nManifest written to: ${outPath}`);
  console.log(`\n--- Summary ---`);
  console.log(`Total blog posts: ${totalBlogPosts}`);
  console.log(`Included posts:   ${posts.length}`);
  console.log(`Skipped posts:    ${stats.skippedPosts}`);
  console.log(`Posts with PDFs:  ${stats.withPdfs}`);
  console.log(`Posts with text:  ${stats.withInlineText}`);
  console.log(`\nBy subject:`);
  for (const [slug, count] of Object.entries(stats.bySubject).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${slug}: ${count}`);
  }
  console.log(`\nBy content type:`);
  for (const [type, count] of Object.entries(stats.byContentType).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${type}: ${count}`);
  }
  console.log(`\nBy year:`);
  for (const [year, count] of Object.entries(stats.byYear).sort((a, b) => parseInt(b[0]) - parseInt(a[0]))) {
    console.log(`  ${year}: ${count}`);
  }
}

main().catch((err) => {
  console.error("Scraper failed:", err);
  process.exit(1);
});
