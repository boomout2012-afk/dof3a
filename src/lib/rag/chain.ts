import { getProvider } from "@/lib/ai";
import { SUBJECTS } from "@/lib/constants";
import { keepDominantSubject, retrieveRelevantChunks, RetrievedChunk } from "./retriever";
import { buildChatPrompt, ChunkWithMeta } from "./prompts";
import { planRetrieval, type SubjectOption } from "./query-planner";
import { sourceExcerpt } from "./excerpt";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface RagResponse {
  answer: string;
  sources: {
    chunkId: string;
    content: string;
    chapter: string | null;
    pageNumber: number | null;
    similarity: number;
  }[];
}

export interface RagOptions {
  /** Subjects the planner may pick from (the student's own). Defaults to all. */
  subjectOptions?: SubjectOption[];
}

const ALL_SUBJECT_OPTIONS: SubjectOption[] = SUBJECTS.map((s) => ({ slug: s.id, nameAr: s.nameAr }));

function buildUserPrompt(
  question: string,
  chatHistory?: ChatMessage[]
): string {
  let prompt = "";

  if (chatHistory && chatHistory.length > 0) {
    prompt += "## سجل المحادثة السابقة:\n";
    for (const msg of chatHistory) {
      const role = msg.role === "user" ? "الطالب" : "المساعد";
      prompt += `${role}: ${msg.content}\n\n`;
    }
    prompt += "---\n\n";
  }

  // Detect if question is primarily English — hint the model
  const isEnglish = /^[a-zA-Z\s\d.,?!'"():\-;]{10,}/.test(question.trim());
  if (isEnglish) {
    prompt += `## Student's current question (in English — respond in English):\n${question}`;
  } else {
    prompt += `## سؤال الطالب الحالي:\n${question}`;
  }
  return prompt;
}

function formatSources(chunks: RetrievedChunk[]): RagResponse["sources"] {
  return chunks.map((c) => ({
    chunkId: c.id,
    content: sourceExcerpt(c.content),
    chapter: c.chapter,
    pageNumber: c.pageNumber,
    similarity: c.similarity,
  }));
}

/**
 * Plan the search, retrieve, and keep one subject's excerpts. The same chunks
 * go to the model and to the sources card, so the student never sees a source
 * the answer was not built from (and the model never sees another subject).
 */
export async function retrieveForChat(
  question: string,
  subjectId?: string,
  chatHistory?: ChatMessage[],
  options: RagOptions = {},
): Promise<{ chunks: RetrievedChunk[]; subject: string | null }> {
  const plan = await planRetrieval({
    question,
    history: chatHistory,
    subject: subjectId ?? null,
    options: options.subjectOptions?.length ? options.subjectOptions : ALL_SUBJECT_OPTIONS,
  });

  let chunks: RetrievedChunk[] = [];
  try {
    chunks = await retrieveRelevantChunks(plan.query, plan.subject ?? undefined);
  } catch (err) {
    console.warn("RAG retrieval failed (no content yet?):", err);
  }
  if (!plan.subject) chunks = keepDominantSubject(chunks);
  return { chunks, subject: plan.subject };
}

function toPromptChunks(chunks: RetrievedChunk[]): (string | ChunkWithMeta)[] {
  return chunks.map((c) => ({ content: c.content, chapter: c.chapter, pageNumber: c.pageNumber }));
}

export async function ragChatStream(
  question: string,
  subjectId?: string,
  chatHistory?: ChatMessage[],
  options: RagOptions = {},
): Promise<{
  stream: AsyncIterable<{ text: () => string }>;
  sources: RagResponse["sources"];
}> {
  const { chunks, subject } = await retrieveForChat(question, subjectId, chatHistory, options);
  const systemPrompt = buildChatPrompt(toPromptChunks(chunks), subject ?? subjectId);
  const userPrompt = buildUserPrompt(question, chatHistory);
  const stream = await getProvider().generateTextStream(userPrompt, systemPrompt);
  return { stream, sources: formatSources(chunks) };
}

export async function ragChat(
  question: string,
  subjectId?: string,
  chatHistory?: ChatMessage[],
  options: RagOptions = {},
): Promise<RagResponse> {
  const { chunks, subject } = await retrieveForChat(question, subjectId, chatHistory, options);
  const systemPrompt = buildChatPrompt(toPromptChunks(chunks), subject ?? subjectId);
  const userPrompt = buildUserPrompt(question, chatHistory);
  const answer = await getProvider().generateText(userPrompt, systemPrompt);
  return { answer, sources: formatSources(chunks) };
}
