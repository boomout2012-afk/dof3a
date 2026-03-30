/**
 * rename-drive-arabic.mjs — Rename Arabic-named extraction files to English stems in Drive
 *
 * Lists files in MyDrive/dof3a_extractions, identifies Arabic-named .txt files,
 * and renames them to their English equivalents from BOOK_TO_SUBJECT mapping.
 *
 * Usage: node scripts/rename-drive-arabic.mjs [--dry-run]
 */
import { google } from "googleapis";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_PATH = join(__dirname, "credentials.json");
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");
const DRY_RUN = process.argv.includes("--dry-run");

// Arabic filename → English stem mapping
const ARABIC_TO_ENGLISH = {
  "الأحياء": "biology_ar",
  "الأدب والمطالعة": "arabic_literature",
  "الإنتاج الزراعي والحيواني": "agriculture",  // excluded from ingestion
  "التربية الإسلامية": "islamic_studies",
  "الدراسات الإسلامية": "islamic_studies_adv",
  "الرياضيات الأساسية": "math_basic",
  "العلوم الأسرية": "family_science",
  "الفنون والتصميم - الباب الأول": "arts_ch1",
  "اللغة الإنجليزية": "english",
  "دراسات لغوية وأدبية": "linguistic_studies",
};

function getAuth() {
  const creds = JSON.parse(readFileSync(CREDENTIALS_PATH, "utf-8")).installed;
  const oauth2 = new google.auth.OAuth2(
    creds.client_id, creds.client_secret, creds.redirect_uris?.[0]
  );
  const token = JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
  oauth2.setCredentials(token);
  oauth2.on("tokens", (newTokens) => {
    const merged = { ...token, ...newTokens };
    writeFileSync(TOKEN_PATH, JSON.stringify(merged));
  });
  return oauth2;
}

async function findFolder(drive, name) {
  const res = await drive.files.list({
    q: `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
  });
  return res.data.files?.[0];
}

async function main() {
  const auth = getAuth();
  const drive = google.drive({ version: "v3", auth });

  // Find the dof3a_extractions folder
  const folder = await findFolder(drive, "dof3a_extractions");
  if (!folder) {
    console.error("❌ dof3a_extractions folder not found in Drive");
    process.exit(1);
  }
  console.log(`📁 Found folder: ${folder.name} (${folder.id})`);

  // List all .txt files in the folder
  let allFiles = [];
  let pageToken = null;
  do {
    const res = await drive.files.list({
      q: `'${folder.id}' in parents and name contains '.txt' and trashed=false`,
      fields: "nextPageToken, files(id, name)",
      spaces: "drive",
      pageSize: 100,
      pageToken,
    });
    allFiles.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken;
  } while (pageToken);

  console.log(`\n📄 Found ${allFiles.length} .txt files:\n`);

  // Separate into Arabic-named and English-named
  const arabicFiles = [];
  const englishFiles = [];
  for (const f of allFiles.sort((a, b) => a.name.localeCompare(b.name))) {
    const stem = f.name.replace(".txt", "");
    if (ARABIC_TO_ENGLISH[stem]) {
      arabicFiles.push(f);
    } else {
      englishFiles.push(f);
    }
  }

  console.log(`English-named: ${englishFiles.length}`);
  for (const f of englishFiles) console.log(`  ✓ ${f.name}`);

  console.log(`\nArabic-named (to rename): ${arabicFiles.length}`);
  for (const f of arabicFiles) {
    const stem = f.name.replace(".txt", "");
    const newStem = ARABIC_TO_ENGLISH[stem];
    console.log(`  ${f.name} → ${newStem}.txt`);
  }

  // Check for Arabic files NOT in our mapping
  const unmapped = allFiles.filter(f => {
    const stem = f.name.replace(".txt", "");
    return /[\u0600-\u06FF]/.test(stem) && !ARABIC_TO_ENGLISH[stem];
  });
  if (unmapped.length > 0) {
    console.log(`\n⚠️  Unmapped Arabic files (need manual mapping):`);
    for (const f of unmapped) console.log(`  ${f.name}`);
  }

  if (DRY_RUN) {
    console.log("\n🏜️  Dry run — no renames applied");
    return;
  }

  // Rename Arabic files
  console.log("\n🔄 Renaming...");
  for (const f of arabicFiles) {
    const stem = f.name.replace(".txt", "");
    const newName = ARABIC_TO_ENGLISH[stem] + ".txt";

    // Check if target name already exists
    const conflict = allFiles.find(ef => ef.name === newName && ef.id !== f.id);
    if (conflict) {
      console.log(`  ⚠️  SKIP ${f.name} — ${newName} already exists (${conflict.id})`);
      continue;
    }

    await drive.files.update({
      fileId: f.id,
      requestBody: { name: newName },
    });
    console.log(`  ✅ ${f.name} → ${newName}`);
  }

  console.log("\n✅ Done");
}

main().catch(console.error);
