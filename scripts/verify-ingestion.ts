/**
 * Verify ingestion data quality in Supabase.
 * Run: npx tsx scripts/verify-ingestion.ts
 */
import dotenv from "dotenv";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local") });

import { embedText } from "@/lib/rag/embeddings";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function main() {
  console.log("=== INGESTION VERIFICATION ===\n");

  // 1. Total chunk count
  const { count: totalChunks } = await supabase
    .from("chunks")
    .select("*", { count: "exact", head: true });
  console.log(`1. Total chunks: ${totalChunks}`);

  // 2. Document count
  const { count: totalDocs } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true });
  console.log(`2. Total documents: ${totalDocs}`);

  // 3. Metadata coverage
  const { data: metaStats } = await supabase.rpc("exec_sql", {
    query: `SELECT COUNT(*) as total, COUNT(page_number) as with_page, COUNT(chapter) as with_chapter FROM chunks`
  });
  // Fallback: query chunks directly for metadata coverage
  const { data: allChunks } = await supabase
    .from("chunks")
    .select("page_number, chapter");
  if (allChunks) {
    const total = allChunks.length;
    const withPage = allChunks.filter(c => c.page_number != null).length;
    const withChapter = allChunks.filter(c => c.chapter != null).length;
    console.log(`3. Metadata coverage: ${total} total, ${withPage} with page (${(withPage/total*100).toFixed(1)}%), ${withChapter} with chapter (${(withChapter/total*100).toFixed(1)}%)`);
  }

  // 4. Subject coverage
  const { data: subjects } = await supabase.from("subjects").select("id, name_en");
  if (subjects) {
    console.log("\n4. Subject coverage:");
    for (const s of subjects) {
      const { count } = await supabase
        .from("chunks")
        .select("*", { count: "exact", head: true })
        .eq("subject_id", s.id);
      console.log(`   ${s.name_en.padEnd(25)} ${count ?? 0} chunks`);
    }
  }

  // 5. Embedding quality — check a few chunk embeddings
  console.log("\n5. Embedding quality check:");
  const { data: sampleChunks } = await supabase
    .from("chunks")
    .select("id, content, embedding")
    .limit(3);
  if (sampleChunks) {
    for (const c of sampleChunks) {
      const emb = c.embedding;
      if (!emb) {
        console.log(`   Chunk ${c.id}: NO EMBEDDING`);
        continue;
      }
      // Check if it's the old Math.sin pattern
      const slice = typeof emb === 'string' ? JSON.parse(emb).slice(0, 5) : (Array.isArray(emb) ? emb.slice(0, 5) : []);
      const isSinPattern = slice.length >= 3 && 
        Math.abs(slice[1] - slice[0] - (slice[2] - slice[1])) < 0.0001;
      console.log(`   Chunk ${c.id.slice(0,8)}...: [${slice.map((v: number) => v.toFixed(4)).join(', ')}...] ${isSinPattern ? '⚠ SUSPICIOUS' : '✓ real'}`);
    }
  }

  // 6. Retrieval test — match_chunks for Arabic physics query
  console.log("\n6. Retrieval test (match_chunks):");
  
  // Get physics subject ID
  const physicsSubject = subjects?.find(s => s.name_en === "Physics");
  if (physicsSubject) {
    // Generate embedding for query via Gemini
    const queryText = "اشرح قانون نيوتن الثاني";
    console.log(`   Query: "${queryText}" (Newton's second law)`);
    console.log(`   Subject: Physics (${physicsSubject.id})`);
    
    const queryEmb = await embedText(queryText);
    console.log(`   Query embedding: [${queryEmb.slice(0, 3).map((v: number) => v.toFixed(4)).join(', ')}...] (${queryEmb.length} dims)`);
    
    // Call match_chunks RPC
    const { data: matches, error: matchErr } = await supabase.rpc("match_chunks", {
      query_embedding: queryEmb,
      match_threshold: 0.3,
      match_count: 5,
      filter_subject_id: physicsSubject.id,
    });
    
    if (matchErr) {
      console.log(`   ✗ match_chunks error: ${matchErr.message}`);
    } else if (!matches || matches.length === 0) {
      console.log("   ✗ No matches returned");
    } else {
      console.log(`   ✓ ${matches.length} matches:`);
      for (const m of matches) {
        console.log(`     sim=${(m.similarity as number).toFixed(4)} page=${m.page_number ?? '?'} ch="${m.chapter ?? 'none'}" content="${(m.content as string).slice(0, 100)}..."`);
      }
    }
  }

  // 7. Islamic studies retrieval test
  const islamicSubject = subjects?.find(s => s.name_en === "Islamic Studies");
  if (islamicSubject) {
    const queryText2 = "ما هي أركان الإسلام";
    console.log(`\n   Query: "${queryText2}" (pillars of Islam)`);
    
    const queryEmb2 = await embedText(queryText2);
    
    const { data: matches2, error: matchErr2 } = await supabase.rpc("match_chunks", {
      query_embedding: queryEmb2,
      match_threshold: 0.3,
      match_count: 5,
      filter_subject_id: islamicSubject.id,
    });
    
    if (matchErr2) {
      console.log(`   ✗ match_chunks error: ${matchErr2.message}`);
    } else if (!matches2 || matches2.length === 0) {
      console.log("   ✗ No matches returned");
    } else {
      console.log(`   ✓ ${matches2.length} matches:`);
      for (const m of matches2) {
        console.log(`     sim=${(m.similarity as number).toFixed(4)} page=${m.page_number ?? '?'} ch="${m.chapter ?? 'none'}" content="${(m.content as string).slice(0, 100)}..."`);
      }
    }
  }

  console.log("\n=== DONE ===");
}

main().catch(console.error);
