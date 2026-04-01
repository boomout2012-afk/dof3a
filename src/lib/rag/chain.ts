import { getProvider } from "@/lib/ai";
import { retrieveRelevantChunks, RetrievedChunk } from "./retriever";
import { buildChatPrompt, ChunkWithMeta } from "./prompts";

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
  if (chunks.length === 0) return [];

  // Show citations from the top-scoring chunk's subject only — filters cross-subject noise
  const topSubject = chunks[0].subjectId;
  return chunks
    .filter((c) => c.subjectId === topSubject)
    .map((c) => ({
      chunkId: c.id,
      content: c.content.slice(0, 200) + (c.content.length > 200 ? "..." : ""),
      chapter: c.chapter,
      pageNumber: c.pageNumber,
      similarity: c.similarity,
    }));
}

export async function ragChatStream(
  question: string,
  subjectId?: string,
  chatHistory?: ChatMessage[]
): Promise<{
  stream: AsyncIterable<{ text: () => string }>;
  sources: RagResponse["sources"];
}> {
  // 1. Try to retrieve relevant chunks (graceful fallback if no content yet)
  let chunks: RetrievedChunk[] = [];
  try {
    chunks = await retrieveRelevantChunks(question, subjectId);
  } catch (err) {
    console.warn("RAG retrieval failed (no content yet?):", err);
  }

  // 2. Build the system prompt with context (or empty context)
  const chunkMetas: (string | ChunkWithMeta)[] = chunks.length > 0
    ? chunks.map((c) => ({
        content: c.content,
        chapter: c.chapter,
        pageNumber: c.pageNumber,
      }))
    : [];
  const systemPrompt = buildChatPrompt(chunkMetas, subjectId);

  // 3. Build the user prompt with history
  const userPrompt = buildUserPrompt(question, chatHistory);

  // 4. Get streaming response
  const provider = getProvider();
  const stream = await provider.generateTextStream(userPrompt, systemPrompt);

  // 5. Return stream and sources
  return {
    stream,
    sources: formatSources(chunks),
  };
}

export async function ragChat(
  question: string,
  subjectId?: string,
  chatHistory?: ChatMessage[]
): Promise<RagResponse> {
  let chunks: RetrievedChunk[] = [];
  try {
    chunks = await retrieveRelevantChunks(question, subjectId);
  } catch (err) {
    console.warn("RAG retrieval failed (no content yet?):", err);
  }

  const chunkMetas: (string | ChunkWithMeta)[] = chunks.length > 0
    ? chunks.map((c) => ({
        content: c.content,
        chapter: c.chapter,
        pageNumber: c.pageNumber,
      }))
    : [];
  const systemPrompt = buildChatPrompt(chunkMetas, subjectId);

  const userPrompt = buildUserPrompt(question, chatHistory);
  const provider = getProvider();
  const answer = await provider.generateText(userPrompt, systemPrompt);

  return {
    answer,
    sources: formatSources(chunks),
  };
}
