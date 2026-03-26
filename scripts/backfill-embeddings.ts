/**
 * Backfill embeddings using curl subprocess — reliable on Windows.
 * Usage: npx tsx scripts/backfill-embeddings.ts [--dry-run]
 */
import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(__dirname, "../.env.local") });

import { createClient } from "@supabase/supabase-js";
import { execSync } from "child_process";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DRY_RUN = process.argv.includes("--dry-run");
const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const DIMENSIONS = parseInt(process.env.GEMINI_EMBED_DIMENSIONS || "768", 10);

function embedViaCurl(text: string): number[] {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:embedContent?key=${GEMINI_API_KEY}`;
  const body = JSON.stringify({
    model: `models/${EMBED_MODEL}`,
    content: { parts: [{ text }] },
    outputDimensionality: DIMENSIONS,
  });

  // Write body to temp file to avoid shell escaping issues with Arabic
  const fs = require("fs");
  const tmpFile = path.resolve(__dirname, "../.embed-tmp.json");
  fs.writeFileSync(tmpFile, body);

  const result = execSync(
    `curl -s --max-time 15 -X POST "${url}" -H "Content-Type: application/json" -d @"${tmpFile.replace(/\\/g, "/")}"`,
    { encoding: "utf-8", timeout: 20000 }
  );

  const data = JSON.parse(result);
  if (data.error) {
    throw new Error(`API error: ${data.error.message || JSON.stringify(data.error)}`);
  }
  return data.embedding?.values;
}

async function main() {
  console.log(`Backfill embeddings (dry-run: ${DRY_RUN})`);

  const allChunks: { id: string; content: string }[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from("chunks")
      .select("id, content")
      .order("id")
      .range(offset, offset + 999);
    if (error) { console.error(error.message); process.exit(1); }
    if (!data || data.length === 0) break;
    allChunks.push(...data);
    offset += data.length;
    if (data.length < 1000) break;
  }

  console.log(`Found ${allChunks.length} chunks`);
  if (DRY_RUN) { console.log("Dry run — exiting."); return; }

  let ok = 0, fail = 0;

  for (let i = 0; i < allChunks.length; i++) {
    const chunk = allChunks[i];

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const embedding = embedViaCurl(chunk.content);
        const embeddingStr = `[${embedding.join(",")}]`;
        const { error } = await supabase
          .from("chunks")
          .update({ embedding: embeddingStr })
          .eq("id", chunk.id);
        if (error) throw new Error(error.message);
        ok++;
        break;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt < 2) {
          const wait = msg.includes("429") ? 5000 : 2000;
          await new Promise(r => setTimeout(r, wait));
        } else {
          console.error(`\n  ✗ chunk ${i}: ${msg.slice(0, 80)}`);
          fail++;
        }
      }
    }

    if ((i + 1) % 20 === 0 || i === allChunks.length - 1) {
      process.stdout.write(`\r  ${i + 1}/${allChunks.length} (${ok} ok, ${fail} fail)`);
    }
  }

  // Clean up temp file
  try { require("fs").unlinkSync(path.resolve(__dirname, "../.embed-tmp.json")); } catch {}

  console.log(`\n\nDone! Updated: ${ok}, Failed: ${fail}`);
}

main().catch(e => { console.error(e); process.exit(1); });
