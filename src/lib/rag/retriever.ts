import { createClient } from "@supabase/supabase-js";
import { embedText } from "./embeddings";
import { resolveSubjectId } from "../subjects";

// Use service role for RAG retrieval (bypasses RLS, read-only usage)
function createRAGClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export interface RetrievedChunk {
  id: string;
  documentId: string;
  subjectId: string;
  content: string;
  chapter: string | null;
  pageNumber: number | null;
  similarity: number;
}

/**
 * Retrieve the most relevant text chunks for a given query
 * using vector similarity search via Supabase pgvector.
 *
 * `subjectId` accepts either a UUID or an app slug ("math", "physics").
 * Slugs are resolved to UUIDs via the subject resolver before querying.
 */
export async function retrieveRelevantChunks(
  query: string,
  subjectId?: string,
  topK: number = 5
): Promise<RetrievedChunk[]> {
  const supabase = createRAGClient();
  const embedding = await embedText(query);

  // Resolve slug → UUID if a subjectId was provided
  let resolvedSubjectId: string | null = null;
  if (subjectId) {
    resolvedSubjectId = await resolveSubjectId(subjectId);
    if (!resolvedSubjectId) {
      console.warn(
        `[retriever] Could not resolve subject "${subjectId}" — querying without subject filter`
      );
    }
  }

  // pgvector expects a string like '[0.1,0.2,...]', not a JS array
  const embeddingStr = `[${embedding.join(",")}]`;

  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: embeddingStr,
    match_threshold: 0.65,
    match_count: topK,
    filter_subject_id: resolvedSubjectId,
  });

  if (error) {
    console.error("Error retrieving chunks:", error);
    throw new Error(`Failed to retrieve chunks: ${error.message}`);
  }

  return (data ?? []).map(
    (row: {
      id: string;
      document_id: string;
      subject_id: string;
      content: string;
      chapter: string | null;
      page_number: number | null;
      similarity: number;
    }) => ({
      id: row.id,
      documentId: row.document_id,
      subjectId: row.subject_id,
      content: row.content,
      chapter: row.chapter,
      pageNumber: row.page_number,
      similarity: row.similarity,
    })
  );
}
