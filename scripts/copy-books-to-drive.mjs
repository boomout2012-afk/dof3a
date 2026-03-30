/**
 * Copy Sudanese Certificate textbooks directly from sudanexams.com's 
 * Google Drive to YOUR Google Drive — server-side, zero bandwidth.
 * 
 * Usage:
 *   1. Create OAuth2 credentials at https://console.cloud.google.com
 *   2. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local
 *   3. Run: node scripts/copy-books-to-drive.mjs
 */
import { google } from "googleapis";
import http from "http";
import { URL } from "url";
import open from "open";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");

// All 28 books from sudanexams.com — Google Drive file IDs
const BOOKS = [
  // Main textbooks (23)
  { name: "التربية الإسلامية", gdId: "1BMBbO6pfmZy2C36v3ChLNkln7kowNpr_" },
  { name: "الأدب والمطالعة", gdId: "1ymU84yLfKY6OUxKxfZRr9kEiTf0k960m" },
  { name: "البلاغة والتعبير", gdId: "17qkn8DBFAIGZw7pWU4x-oDrKcpMLBbSM" },
  { name: "قواعد النحو", gdId: "1I_Az7hW72vPlJLy4zQHdxsWmhqfYqUUe" },
  { name: "اللغة الإنجليزية", gdId: "1BofwuPGebRUxVv6Xt5vD-4ND473_zLa0" },
  { name: "الرياضيات المتخصصة 1", gdId: "1ZHgb0qzBjSemDXVuNOT3JiPLw2kmpdRj" },
  { name: "الرياضيات المتخصصة 2", gdId: "1R9Ng3eikn3yc7mpBApDahQ_9SIKDsEqA" },
  { name: "الرياضيات الأساسية", gdId: "10Pzf1S6hLKXJ3yR2iQYYY3yoRER2jdGl" },
  { name: "الفيزياء", gdId: "1WesboNcHK_12OJ0U8FalZZ8-3gZjc7Ua" },
  { name: "الكيمياء", gdId: "1E3qH25-eBu-5CSozkshGNQp1XWPy0apI" },
  { name: "العلوم الهندسية", gdId: "1Zhu4wSYu7ntUTZbOZSDz3dL_kfRIeO6R" },
  { name: "علوم الحاسوب", gdId: "143wEVfLfIjPXBEiMgmTg4kV6eLIQmg_P" },
  { name: "الأحياء", gdId: "1ugdbFz7rAOXkUM4wGNZPyEUs_q8scHd2" },
  { name: "دراسات لغوية وأدبية", gdId: "1ob6xtxfPPtjX4zddWrJwCPQlGRclq3VM" },
  { name: "اللغة العربية الخاصة", gdId: "1cgWLsWZm5cGsXnyl6o-XSmg6_YgvHOnU" },
  { name: "العلوم العسكرية", gdId: "17HVcr5h5DV5ucZMco-4PZD8cZtOMPQHB" },
  { name: "الدراسات الإسلامية", gdId: "1sBLMthwXpZsZl78h1gWS8wJgTPXrvwiV" },
  { name: "اللغة الفرنسية", gdId: "1_KLgr17l3SEi7EwPA6GB1Kli89FS4iB6" },
  { name: "الجغرافيا", gdId: "1_50i5XMUhWKS3ASgDBOmuXYJE4D4t6yl" },
  { name: "التاريخ", gdId: "1ev1Mr1QBzbMcV8ymfntR4TZNyYqd1M5L" },
  { name: "العلوم التجارية", gdId: "1ewR89AdByT9OAdnuBfXR4i4S9H9BFA74" },
  { name: "العلوم الأسرية", gdId: "1uSIztaxQ_sOZ4ryf8a6sB1xWNurAZN2D" },
  { name: "الإنتاج الزراعي والحيواني", gdId: "1JXo0KuEPvHrPek5VcTY2aQiz784IdT31" },
  // Arts & Design chapters (5)
  { name: "الفنون والتصميم - الباب الأول", gdId: "10qTCGDsDmETjsf994nJRwavmAc9qruFP" },
  { name: "الفنون والتصميم - الباب الثاني", gdId: "1pF8DPyVRnVwnxyD6KTjUovFzZE5_N_lx" },
  { name: "الفنون والتصميم - الباب الثالث", gdId: "16wMGQNxM0IS9wMGnYLfuZ3aHAHhTvPdI" },
  { name: "الفنون والتصميم - الباب الرابع", gdId: "1WTs6bBYhpuWiEOL0pIhFydIRVsx41Ljh" },
  { name: "الفنون والتصميم - ملحق نماذج", gdId: "1CPHS5u9uENrJis3hYWDnOSdg0N99H22r" },
];

const SCOPES = ["https://www.googleapis.com/auth/drive"];
const REDIRECT_PORT = 3456;
const REDIRECT_URI = `http://localhost:${REDIRECT_PORT}/oauth2callback`;

function loadEnv() {
  const envPath = join(__dirname, "..", ".env.local");
  if (!existsSync(envPath)) {
    console.error("❌ .env.local not found. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
    process.exit(1);
  }
  const lines = readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  }
}

async function authorize() {
  loadEnv();
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error("❌ GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET required in .env.local");
    process.exit(1);
  }

  const oauth2 = new google.auth.OAuth2(clientId, clientSecret, REDIRECT_URI);

  // Check for saved token
  if (existsSync(TOKEN_PATH)) {
    const token = JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
    oauth2.setCredentials(token);
    // Refresh if expired
    if (token.expiry_date && Date.now() > token.expiry_date - 60000) {
      try {
        const { credentials } = await oauth2.refreshAccessToken();
        oauth2.setCredentials(credentials);
        writeFileSync(TOKEN_PATH, JSON.stringify(credentials));
      } catch {
        console.log("Token expired, re-authenticating...");
        return await getNewToken(oauth2);
      }
    }
    return oauth2;
  }

  return await getNewToken(oauth2);
}

function getNewToken(oauth2) {
  return new Promise((resolve, reject) => {
    const authUrl = oauth2.generateAuthUrl({
      access_type: "offline",
      scope: SCOPES,
      prompt: "consent",
    });

    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://localhost:${REDIRECT_PORT}`);
        if (url.pathname !== "/oauth2callback") return;

        const code = url.searchParams.get("code");
        if (!code) {
          res.end("No code received.");
          return;
        }

        const { tokens } = await oauth2.getToken(code);
        oauth2.setCredentials(tokens);
        writeFileSync(TOKEN_PATH, JSON.stringify(tokens));

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<h1>✅ تم التفويض بنجاح! يمكنك إغلاق هذه النافذة.</h1><p>Authorization successful! You can close this tab.</p>");
        server.close();
        resolve(oauth2);
      } catch (err) {
        res.end("Error: " + err.message);
        reject(err);
      }
    });

    server.listen(REDIRECT_PORT, () => {
      console.log(`\n🔑 Opening browser for Google authorization...\n`);
      console.log(`If it doesn't open, visit:\n${authUrl}\n`);
      open(authUrl);
    });
  });
}

async function createFolder(drive, folderName, parentId) {
  const res = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId && { parents: [parentId] }),
    },
    fields: "id, name",
  });
  return res.data.id;
}

async function copyFile(drive, sourceFileId, newName, folderId) {
  try {
    const res = await drive.files.copy({
      fileId: sourceFileId,
      requestBody: {
        name: newName,
        parents: [folderId],
      },
      fields: "id, name, size",
    });
    return res.data;
  } catch (err) {
    // If copy fails (source not shared publicly), return error info
    return { error: err.message || String(err) };
  }
}

async function main() {
  console.log("📚 كتب الشهادة السودانية → Google Drive");
  console.log("=" .repeat(50));
  console.log(`\n${BOOKS.length} books to copy (server-side, no download)\n`);

  const auth = await authorize();
  const drive = google.drive({ version: "v3", auth });

  // Create folder
  console.log("📁 Creating folder: كتب الشهادة السودانية");
  const folderId = await createFolder(drive, "كتب الشهادة السودانية");
  console.log(`   ✓ Folder created: https://drive.google.com/drive/folders/${folderId}\n`);

  let success = 0;
  let failed = 0;

  for (let i = 0; i < BOOKS.length; i++) {
    const book = BOOKS[i];
    const num = `[${i + 1}/${BOOKS.length}]`;
    process.stdout.write(`  ${num} ${book.name}...`);

    const result = await copyFile(drive, book.gdId, `${book.name}.pdf`, folderId);

    if (result.error) {
      console.log(` ✗ ${result.error}`);
      failed++;
    } else {
      const sizeMB = result.size ? (parseInt(result.size) / 1048576).toFixed(1) + " MB" : "copied";
      console.log(` ✓ (${sizeMB})`);
      success++;
    }
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`✅ Done! ${success} copied, ${failed} failed.`);
  console.log(`📂 https://drive.google.com/drive/folders/${folderId}`);
}

main().catch((err) => {
  console.error("Fatal error:", err.message);
  process.exit(1);
});
