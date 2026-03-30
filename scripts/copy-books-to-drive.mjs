/**
 * Copy Sudanese Certificate textbooks from sudanexams.com's Google Drive
 * directly into YOUR Google Drive — server-side, zero bandwidth.
 * 
 * Setup (one-time):
 *   1. Go to https://console.cloud.google.com
 *   2. Create a project (or use existing)  
 *   3. Enable Google Drive API
 *   4. Go to Google Auth Platform > Branding > fill App name + email
 *   5. Go to Audience > select External > add your Gmail as test user
 *   6. Go to Clients > Create > Desktop app > Download JSON
 *   7. Save as credentials.json in this scripts/ folder
 *   8. Run: node scripts/copy-books-to-drive.mjs
 */
import { google } from "googleapis";
import http from "http";
import { URL } from "url";
import open from "open";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import readline from "readline";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_PATH = join(__dirname, "credentials.json");
const TOKEN_PATH = join(__dirname, "..", ".gdrive-token.json");

// All 28 books from sudanexams.com — Google Drive file IDs
const BOOKS = [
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
  { name: "الفنون والتصميم - الباب الأول", gdId: "10qTCGDsDmETjsf994nJRwavmAc9qruFP" },
  { name: "الفنون والتصميم - الباب الثاني", gdId: "1pF8DPyVRnVwnxyD6KTjUovFzZE5_N_lx" },
  { name: "الفنون والتصميم - الباب الثالث", gdId: "16wMGQNxM0IS9wMGnYLfuZ3aHAHhTvPdI" },
  { name: "الفنون والتصميم - الباب الرابع", gdId: "1WTs6bBYhpuWiEOL0pIhFydIRVsx41Ljh" },
  { name: "الفنون والتصميم - ملحق نماذج", gdId: "1CPHS5u9uENrJis3hYWDnOSdg0N99H22r" },
];

const SCOPES = ["https://www.googleapis.com/auth/drive"];

function askQuestion(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(prompt, (answer) => { rl.close(); resolve(answer.trim()); }));
}

async function authorize() {
  if (!existsSync(CREDENTIALS_PATH)) {
    console.error(`\n❌ credentials.json not found at:\n   ${CREDENTIALS_PATH}\n`);
    console.error(`Download it from Google Cloud Console:`);
    console.error(`  1. Go to https://console.cloud.google.com`);
    console.error(`  2. Google Auth Platform > Clients`);
    console.error(`  3. Click your Desktop client > Download JSON`);
    console.error(`  4. Save as: scripts/credentials.json\n`);
    process.exit(1);
  }

  const content = JSON.parse(readFileSync(CREDENTIALS_PATH, "utf-8"));
  // Desktop apps use "installed" key, Web apps use "web" key
  const creds = content.installed || content.web;
  if (!creds) {
    console.error("❌ Invalid credentials.json — must be a Desktop app or Web app credential.");
    process.exit(1);
  }

  const oauth2 = new google.auth.OAuth2(
    creds.client_id,
    creds.client_secret,
    creds.redirect_uris?.[0] || "http://localhost"
  );

  // Check for saved token
  if (existsSync(TOKEN_PATH)) {
    const token = JSON.parse(readFileSync(TOKEN_PATH, "utf-8"));
    oauth2.setCredentials(token);
    if (token.expiry_date && Date.now() > token.expiry_date - 60000) {
      try {
        const { credentials } = await oauth2.refreshAccessToken();
        oauth2.setCredentials(credentials);
        writeFileSync(TOKEN_PATH, JSON.stringify(credentials));
      } catch {
        console.log("⚠️  Token expired, re-authenticating...\n");
        return await getNewToken(oauth2);
      }
    }
    return oauth2;
  }

  return await getNewToken(oauth2);
}

async function getNewToken(oauth2) {
  const authUrl = oauth2.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });

  console.log("\n🔑 Open this URL in your browser to authorize:\n");
  console.log(authUrl);
  console.log("");

  // Try to open browser automatically
  try { await open(authUrl); } catch { /* manual open */ }

  // For Desktop apps, Google shows the code on screen — user copies it
  const code = await askQuestion("📋 Paste the authorization code here: ");

  const { tokens } = await oauth2.getToken(code);
  oauth2.setCredentials(tokens);
  writeFileSync(TOKEN_PATH, JSON.stringify(tokens));
  console.log("\n✅ Authorization saved!\n");
  return oauth2;
}

async function createFolder(drive, folderName) {
  const res = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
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
    const msg = err.errors?.[0]?.message || err.message || String(err);
    return { error: msg };
  }
}

async function main() {
  console.log("📚 كتب الشهادة السودانية → Google Drive");
  console.log("=".repeat(50));
  console.log(`\n${BOOKS.length} books to copy (server-side, no download)\n`);

  const auth = await authorize();
  const drive = google.drive({ version: "v3", auth });

  // Create folder
  console.log("📁 Creating folder: كتب الشهادة السودانية");
  const folderId = await createFolder(drive, "كتب الشهادة السودانية");
  console.log(`   ✓ https://drive.google.com/drive/folders/${folderId}\n`);

  let success = 0;
  let failed = 0;

  for (let i = 0; i < BOOKS.length; i++) {
    const book = BOOKS[i];
    const num = `[${String(i + 1).padStart(2)}/${BOOKS.length}]`;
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
