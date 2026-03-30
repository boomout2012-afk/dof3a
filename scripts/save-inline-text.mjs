/**
 * save-inline-text.mjs — Save inline text from sudanexams manifest to Drive
 * 
 * Extracts inline blog text from manifest posts and uploads to
 * /MyDrive/dof3a_pipeline/extractions/inline-*.txt
 * 
 * Usage: node scripts/save-inline-text.mjs
 */
import { google } from "googleapis";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { Readable } from "stream";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_PATH = join(__dirname, "credentials.json");
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");
const MANIFEST_PATH = join(__dirname, "..", "data", "sudanexams", "manifest.json");

function getAuth() {
  const creds = JSON.parse(readFileSync(CREDENTIALS_PATH, "utf-8")).installed;
  const oauth2 = new google.auth.OAuth2(
    creds.client_id, creds.client_secret, creds.redirect_uris?.[0]
  );
  const token = JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
  oauth2.setCredentials(token);
  oauth2.on("tokens", (t) => {
    writeFileSync(TOKEN_PATH, JSON.stringify({ ...token, ...t }));
  });
  return oauth2;
}

async function findFolder(drive, name, parentId) {
  const q = `name='${name}' and mimeType='application/vnd.google-apps.folder'${parentId ? ` and '${parentId}' in parents` : ""} and trashed=false`;
  const res = await drive.files.list({ q, fields: "files(id)", spaces: "drive" });
  return res.data.files[0]?.id;
}

async function fileExists(drive, name, folderId) {
  const res = await drive.files.list({
    q: `name='${name}' and '${folderId}' in parents and trashed=false`,
    fields: "files(id)", spaces: "drive",
  });
  return res.data.files.length > 0;
}

async function main() {
  console.log("📝 Saving inline text to Drive");
  console.log("=".repeat(50));

  const auth = getAuth();
  const drive = google.drive({ version: "v3", auth });

  const pipelineId = await findFolder(drive, "dof3a_pipeline");
  if (!pipelineId) { console.error("❌ dof3a_pipeline/ not found — run upload-to-drive.mjs first"); process.exit(1); }
  const extractionsId = await findFolder(drive, "extractions", pipelineId);
  if (!extractionsId) { console.error("❌ extractions/ not found"); process.exit(1); }

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8"));
  let saved = 0, skipped = 0;

  for (let i = 0; i < manifest.posts.length; i++) {
    const post = manifest.posts[i];
    const slug = post.url.split("/").pop().replace(".html", "") || "unknown";
    const fileName = `inline-${slug}.txt`;

    const text = (post.inlineText || "").trim();
    if (!text) continue;

    const exists = await fileExists(drive, fileName, extractionsId);
    if (exists) { skipped++; continue; }

    const lines = [
      `# ${post.title}`,
      `المصدر: ${post.url}`,
      `التاريخ: ${post.published}`,
    ];
    if (post.year) lines.push(`السنة: ${post.year}`);
    lines.push(
      `المواد: ${post.subjectSlugs.join(", ")}`,
      `النوع: ${post.contentType}`,
      "", "---", "",
    );
    const content = lines.join("\n") + text;

    await drive.files.create({
      requestBody: { name: fileName, parents: [extractionsId] },
      media: { mimeType: "text/plain", body: Readable.from([Buffer.from(content, "utf-8")]) },
    });
    saved++;

    if ((i + 1) % 25 === 0 || i === manifest.posts.length - 1) {
      console.log(`  [${i + 1}/${manifest.posts.length}] ✅ ${saved}  ⏭️ ${skipped}`);
    }
  }

  console.log(`\n📊 Done: ${saved} saved, ${skipped} existing`);
}

main().catch(err => { console.error("❌", err.message); process.exit(1); });
