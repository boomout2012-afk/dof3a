import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  "https://vofghmnqqqbxdeddzetx.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvZmdobW5xcXFieGRlZGR6ZXR4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDM4MTIwNSwiZXhwIjoyMDg5OTU3MjA1fQ.-bsPuxrYioy8CKQXRmBEh6IK7QmBZjS-91txLumtxcQ"
);

const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";
const BATCH_SIZE = 10;

async function getEmbedding(text) {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, prompt: text.slice(0, 2000) }),
    });
    const data = await res.json();
    if (data.embedding) return data.embedding;
  } catch (err) {
    console.error("Embedding error:", err.message);
  }
  return null;
}

async function main() {
  // Get total count of chunks without embeddings
  const { count } = await supabase
    .from("chunks")
    .select("id", { count: "exact", head: true })
    .is("embedding", null);

  console.log(`Found ${count} chunks without embeddings\n`);
  if (!count) return;

  let processed = 0;
  let failed = 0;

  while (true) {
    // Fetch a batch of chunks without embeddings
    const { data: chunks, error } = await supabase
      .from("chunks")
      .select("id, content")
      .is("embedding", null)
      .limit(BATCH_SIZE);

    if (error) { console.error("Fetch error:", error.message); break; }
    if (!chunks || chunks.length === 0) break;

    for (const chunk of chunks) {
      const embedding = await getEmbedding(chunk.content);
      if (!embedding) { failed++; continue; }

      const { error: updateErr } = await supabase
        .from("chunks")
        .update({ embedding })
        .eq("id", chunk.id);

      if (updateErr) {
        console.error(`Update error for ${chunk.id}:`, updateErr.message);
        failed++;
      } else {
        processed++;
      }
    }

    process.stdout.write(`\r  Embedded: ${processed}/${count} (failed: ${failed})`);
  }

  console.log(`\n\nDone! Embedded ${processed} chunks, ${failed} failures.`);
}

main().catch(console.error);
