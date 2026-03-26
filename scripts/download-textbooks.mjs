import { writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import https from "https";
import http from "http";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data", "textbooks");

// Textbook download links mapped to our subject IDs
const TEXTBOOKS = [
  { name: "islamic_studies", nameAr: "التربية الإسلامية", gdId: "1BMBbO6pfmZy2C36v3ChLNkln7kowNpr_", subjectId: "islamic" },
  { name: "arabic_literature", nameAr: "الأدب والمطالعة", gdId: "1ymU84yLfKY6OUxKxfZRr9kEiTf0k960m", subjectId: "arabic" },
  { name: "arabic_rhetoric", nameAr: "البلاغة والتعبير", gdId: "17qkn8DBFAIGZw7pWU4x-oDrKcpMLBbSM", subjectId: "arabic" },
  { name: "arabic_grammar", nameAr: "قواعد النحو", gdId: "1I_Az7hW72vPlJLy4zQHdxsWmhqfYqUUe", subjectId: "arabic" },
  { name: "english", nameAr: "اللغة الإنجليزية", gdId: "1BofwuPGebRUxVv6Xt5vD-4ND473_zLa0", subjectId: "english" },
  { name: "math_specialized_1", nameAr: "الرياضيات المتخصصة 1", gdId: "1ZHgb0qzBjSemDXVuNOT3JiPLw2kmpdRj", subjectId: "math" },
  { name: "math_specialized_2", nameAr: "الرياضيات المتخصصة 2", gdId: "1R9Ng3eikn3yc7mpBApDahQ_9SIKDsEqA", subjectId: "math" },
  { name: "math_basic", nameAr: "الرياضيات الأساسية", gdId: "10Pzf1S6hLKXJ3yR2iQYYY3yoRER2jdGl", subjectId: "math" },
  { name: "physics", nameAr: "الفيزياء", gdId: "1WesboNcHK_12OJ0U8FalZZ8-3gZjc7Ua", subjectId: "physics" },
  { name: "chemistry", nameAr: "الكيمياء", gdId: "1E3qH25-eBu-5CSozkshGNQp1XWPy0apI", subjectId: "chemistry" },
  { name: "biology", nameAr: "الأحياء", gdId: "1ugdbFz7rAOXkUM4wGNZPyEUs_q8scHd2", subjectId: "biology" },
  { name: "geography", nameAr: "الجغرافيا", gdId: "1_50i5XMUhWKS3ASgDBOmuXYJE4D4t6yl", subjectId: "geography" },
  { name: "history", nameAr: "التاريخ", gdId: "1ev1Mr1QBzbMcV8ymfntR4TZNyYqd1M5L", subjectId: "history" },
  { name: "business", nameAr: "العلوم التجارية", gdId: "1ewR89AdByT9OAdnuBfXR4i4S9H9BFA74", subjectId: "business" },
];

function downloadFile(url, filepath) {
  return new Promise((resolve, reject) => {
    const makeRequest = (requestUrl, redirectCount = 0) => {
      if (redirectCount > 5) {
        reject(new Error("Too many redirects"));
        return;
      }
      const client = requestUrl.startsWith("https") ? https : http;
      client.get(requestUrl, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          makeRequest(res.headers.location, redirectCount + 1);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const buffer = Buffer.concat(chunks);
          writeFileSync(filepath, buffer);
          resolve(buffer.length);
        });
        res.on("error", reject);
      }).on("error", reject);
    };
    makeRequest(url);
  });
}

async function main() {
  console.log(`Downloading ${TEXTBOOKS.length} textbooks...\n`);

  for (const book of TEXTBOOKS) {
    const filepath = join(DATA_DIR, `${book.name}.pdf`);

    if (existsSync(filepath)) {
      console.log(`  ✓ ${book.nameAr} (already exists)`);
      continue;
    }

    const url = `https://docs.google.com/uc?export=download&id=${book.gdId}`;
    try {
      process.stdout.write(`  ⏳ Downloading ${book.nameAr}...`);
      const size = await downloadFile(url, filepath);
      const sizeMB = (size / 1024 / 1024).toFixed(1);
      console.log(` ✓ (${sizeMB} MB)`);
    } catch (err) {
      console.log(` ✗ Error: ${err.message}`);
    }
  }

  console.log("\nDone!");
}

main();
