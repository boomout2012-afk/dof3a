/**
 * upload-to-drive.mjs — Upload manifest + download exam PDFs to Google Drive
 * 
 * Creates /MyDrive/dof3a_pipeline/ with:
 *   - manifest.json (from local data/sudanexams/)
 *   - pdfs/ folder with all 441 exam PDFs (server-side copy from source Drive IDs)
 * 
 * Then Colab notebook only needs to extract text via Gemini.
 * 
 * Usage: node scripts/upload-to-drive.mjs
 */
import { google } from "googleapis";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_PATH = join(__dirname, "credentials.json");
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");
const MANIFEST_PATH = join(__dirname, "..", "data", "sudanexams", "manifest.json");

// ── Auth ──────────────────────────────────────────────────────────────

function getAuth() {
  const creds = JSON.parse(readFileSync(CREDENTIALS_PATH, "utf-8")).installed;
  const oauth2 = new google.auth.OAuth2(
    creds.client_id, creds.client_secret, creds.redirect_uris?.[0]
  );
  const token = JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
  oauth2.setCredentials(token);

  // Auto-save refreshed tokens
  oauth2.on("tokens", (newTokens) => {
    const merged = { ...token, ...newTokens };
    writeFileSync(TOKEN_PATH, JSON.stringify(merged));
  });

  return oauth2;
}

// ── Drive helpers ─────────────────────────────────────────────────────

async function findOrCreateFolder(drive, name, parentId) {
  // Check if folder exists
  const res = await drive.files.list({
    q: `name='${name}' and mimeType='application/vnd.google-apps.folder'${parentId ? ` and '${parentId}' in parents` : ""} and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
  });
  if (res.data.files.length > 0) return res.data.files[0].id;

  // Create
  const create = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
    },
    fields: "id",
  });
  return create.data.id;
}

async function fileExistsInFolder(drive, name, folderId) {
  const res = await drive.files.list({
    q: `name='${name}' and '${folderId}' in parents and trashed=false`,
    fields: "files(id)",
    spaces: "drive",
  });
  return res.data.files.length > 0;
}

async function uploadFile(drive, name, content, mimeType, folderId) {
  const { Readable } = await import("stream");
  await drive.files.create({
    requestBody: { name, parents: [folderId] },
    media: { mimeType, body: Readable.from([content]) },
  });
}

// ── Extract file IDs from manifest URLs ──────────────────────────────

function extractFileId(url) {
  const m = url.match(/[?&]id=([A-Za-z0-9_-]+)/)
    || url.match(/\/file\/d\/([A-Za-z0-9_-]+)/)
    || url.match(/\/open\?id=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

// ── Main ──────────────────────────────────────────────────────────────

async function main() {
  console.log("📤 Uploading sudanexams data to Google Drive");
  console.log("=".repeat(50));

  const auth = getAuth();
  const drive = google.drive({ version: "v3", auth });

  // Create folder structure
  console.log("\n📁 Creating dof3a_pipeline/...");
  const pipelineId = await findOrCreateFolder(drive, "dof3a_pipeline");
  const pdfsId = await findOrCreateFolder(drive, "pdfs", pipelineId);
  const extractionsId = await findOrCreateFolder(drive, "extractions", pipelineId);
  console.log(`  ✓ dof3a_pipeline/ ready`);

  // Upload manifest
  console.log("\n📋 Uploading manifest.json...");
  const manifestExists = await fileExistsInFolder(drive, "manifest.json", pipelineId);
  if (manifestExists) {
    console.log("  ⏭️  Already exists");
  } else {
    const manifestContent = readFileSync(MANIFEST_PATH);
    await uploadFile(drive, "manifest.json", manifestContent, "application/json", pipelineId);
    console.log("  ✅ Uploaded");
  }

  // Load manifest to get PDF file IDs
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8"));
  const fileIds = new Map();
  for (const post of manifest.posts) {
    for (const url of post.pdfUrls || []) {
      const fid = extractFileId(url);
      if (fid && !fileIds.has(fid)) fileIds.set(fid, url);
    }
  }

  const total = fileIds.size;
  console.log(`\n📥 Copying ${total} exam PDFs to Drive (server-side, no download)...`);

  let copied = 0, skipped = 0, failed = 0;
  const failList = [];
  let idx = 0;

  for (const [fileId] of fileIds) {
    idx++;
    const pdfName = `${fileId}.pdf`;

    // Check if already in our pdfs/ folder
    const exists = await fileExistsInFolder(drive, pdfName, pdfsId);
    if (exists) {
      skipped++;
      if (idx % 100 === 0 || idx === total) {
        console.log(`  [${idx}/${total}] ✅ ${copied}  ⏭️ ${skipped}  ❌ ${failed}`);
      }
      continue;
    }

    // Server-side copy from source Drive ID to our folder
    try {
      await drive.files.copy({
        fileId: fileId,
        requestBody: { name: pdfName, parents: [pdfsId] },
        fields: "id",
      });
      copied++;
    } catch (err) {
      const msg = err.errors?.[0]?.message || err.message || String(err);
      failed++;
      failList.push({ fileId, error: msg.slice(0, 80) });
    }

    if (idx % 50 === 0 || idx === total) {
      console.log(`  [${idx}/${total}] ✅ ${copied}  ⏭️ ${skipped}  ❌ ${failed}`);
    }

    // Small delay to avoid rate limits
    if (idx % 10 === 0) await new Promise(r => setTimeout(r, 200));
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`📊 Done: ${copied} copied, ${skipped} existing, ${failed} failed`);
  if (failList.length > 0) {
    console.log(`\n❌ Failed (${failList.length}):`);
    for (const f of failList.slice(0, 20)) {
      console.log(`  ${f.fileId.slice(0, 25)}: ${f.error}`);
    }
  }
  console.log(`\n📂 Drive folder ready — now run colab_sudanexams_pipeline.ipynb (Cell 3 only)`);
}

main().catch(err => {
  console.error("❌", err.message);
  process.exit(1);
});
