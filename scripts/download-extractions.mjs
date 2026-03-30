/**
 * download-extractions.mjs — Download all .txt extraction files from Drive to local
 *
 * Syncs MyDrive/dof3a_extractions/*.txt → data/gemini-extractions/
 * Skips files that already exist locally (unless --force).
 *
 * Usage: node scripts/download-extractions.mjs [--force]
 */
import { google } from "googleapis";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_PATH = join(__dirname, "credentials.json");
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");
const OUTPUT_DIR = join(__dirname, "..", "data", "gemini-extractions");
const FORCE = process.argv.includes("--force");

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

async function main() {
  const auth = getAuth();
  const drive = google.drive({ version: "v3", auth });

  mkdirSync(OUTPUT_DIR, { recursive: true });

  // Find dof3a_extractions folder
  const folderRes = await drive.files.list({
    q: "name='dof3a_extractions' and mimeType='application/vnd.google-apps.folder' and trashed=false",
    fields: "files(id, name)",
  });
  const folder = folderRes.data.files?.[0];
  if (!folder) {
    console.error("❌ dof3a_extractions folder not found");
    process.exit(1);
  }

  // List all .txt files
  let allFiles = [];
  let pageToken = null;
  do {
    const res = await drive.files.list({
      q: `'${folder.id}' in parents and name contains '.txt' and trashed=false`,
      fields: "nextPageToken, files(id, name, size)",
      pageSize: 100,
      pageToken,
    });
    allFiles.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken;
  } while (pageToken);

  allFiles.sort((a, b) => a.name.localeCompare(b.name));
  console.log(`📁 Found ${allFiles.length} files in Drive\n`);

  let downloaded = 0, skipped = 0, excluded = 0;

  // Excluded files (not exam subjects)
  const EXCLUDED = new Set(["business.txt", "military_science.txt", "agriculture.txt"]);

  for (const f of allFiles) {
    const localPath = join(OUTPUT_DIR, f.name);

    if (EXCLUDED.has(f.name)) {
      console.log(`  ⊘ ${f.name} (excluded — not an exam subject)`);
      excluded++;
      continue;
    }

    if (!FORCE && existsSync(localPath)) {
      console.log(`  ✓ ${f.name} (already exists)`);
      skipped++;
      continue;
    }

    // Download file content
    const res = await drive.files.get(
      { fileId: f.id, alt: "media" },
      { responseType: "text" }
    );
    writeFileSync(localPath, res.data);
    const size = Buffer.byteLength(res.data, "utf-8");
    console.log(`  ⬇ ${f.name} (${(size / 1024).toFixed(1)} KB)`);
    downloaded++;
  }

  console.log(`\n✅ Done: ${downloaded} downloaded, ${skipped} skipped, ${excluded} excluded`);
  console.log(`   Total in data/gemini-extractions/: ${allFiles.length - excluded} files`);
}

main().catch(console.error);
