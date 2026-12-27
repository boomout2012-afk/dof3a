import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { embedText } from "./embeddings";
import { resolveSubjectId } from "../subjects";

// Use service role for RAG retrieval (bypasses RLS, read-only usage)
function createRAGClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export interface RetrievedChunk {
  id: string;
  documentId: string;
  subjectId: string;
  content: string;
  chapter: string | null;
  /** Printed page number in the book, or null when it is not known. */
  pageNumber: number | null;
  similarity: number;
}

// ---------------------------------------------------------------------------
// Printed page numbers
//
// chunks.page_number is the page's position in the source PDF file, not the
// number printed on the book page (covers, front matter, and books split into
// one PDF per unit shift it). documents.page_offset converts one to the other:
//   printed page = PDF page + page_offset
// Until a book's offset is set (NULL), its page numbers are hidden rather than
// shown wrong. See docs/rag-page-numbers.md.
// ---------------------------------------------------------------------------

const OFFSET_TTL_MS = 10 * 60 * 1000;
const offsetCache = new Map<string, { offset: number | null; at: number }>();

export function clearPageOffsetCache(): void {
  offsetCache.clear();
}

async function getPageOffsets(
  supabase: SupabaseClient,
  documentIds: string[],
): Promise<Map<string, number | null>> {
  const now = Date.now();
  const result = new Map<string, number | null>();
  const missing: string[] = [];
  for (const id of new Set(documentIds)) {
    const cached = offsetCache.get(id);
    if (cached && now - cached.at < OFFSET_TTL_MS) result.set(id, cached.offset);
    else missing.push(id);
  }
  if (missing.length === 0) return result;

  const { data, error } = await supabase.from("documents").select("id, page_offset").in("id", missing);
  if (error) {
    // Unknown offsets mean hidden page numbers, never wrong ones.
    for (const id of missing) result.set(id, null);
    return result;
  }
  const rows = new Map(
    (data ?? []).map((row: { id: string; page_offset: number | null }) => [row.id, row.page_offset]),
  );
  for (const id of missing) {
    const offset = typeof rows.get(id) === "number" ? (rows.get(id) as number) : null;
    offsetCache.set(id, { offset, at: now });
    result.set(id, offset);
  }
  return result;
}

export function toPrintedPage(pdfPage: number | null, offset: number | null): number | null {
  if (pdfPage == null || offset == null) return null;
  const printed = pdfPage + offset;
  return printed >= 1 ? printed : null;
}

// ---------------------------------------------------------------------------
// Single-subject context
// ---------------------------------------------------------------------------

/**
 * When the subject is unknown, keep only the subject with the strongest total
 * match. Mixing books is what put biology and French excerpts in a maths answer.
 */
export function keepDominantSubject<T extends { subjectId: string; similarity: number }>(chunks: T[]): T[] {
  if (chunks.length === 0) return chunks;
  const totals = new Map<string, number>();
  for (const c of chunks) totals.set(c.subjectId, (totals.get(c.subjectId) ?? 0) + c.similarity);
  let best = chunks[0].subjectId;
  for (const [subject, total] of totals) if (total > (totals.get(best) ?? 0)) best = subject;
  return chunks.filter((c) => c.subjectId === best);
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
  topK: number = 5,
): Promise<RetrievedChunk[]> {
  const supabase = createRAGClient();
  const [embedding, resolvedSubjectId] = await Promise.all([
    embedText(query),
    subjectId ? resolveSubjectId(subjectId) : Promise.resolve(null),
  ]);
  if (subjectId && !resolvedSubjectId) {
    throw new Error("Unknown subject for retrieval");
  }

  // pgvector expects a string like '[0.1,0.2,...]', not a JS array
  const embeddingStr = `[${embedding.join(",")}]`;

  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: embeddingStr,
    match_threshold: 0.5,
    match_count: topK,
    filter_subject_id: resolvedSubjectId,
  });

  if (error) {
    console.error("Error retrieving chunks:", error);
    throw new Error(`Failed to retrieve chunks: ${error.message}`);
  }

  const rows = (data ?? []) as {
    id: string;
    document_id: string;
    subject_id: string;
    content: string;
    chapter: string | null;
    page_number: number | null;
    similarity: number;
  }[];
  const offsets = await getPageOffsets(supabase, rows.map((r) => r.document_id));

  return rows.map((row) => ({
    id: row.id,
    documentId: row.document_id,
    subjectId: row.subject_id,
    content: row.content,
    chapter: row.chapter,
    pageNumber: toPrintedPage(row.page_number, offsets.get(row.document_id) ?? null),
    similarity: row.similarity,
  }));
}
