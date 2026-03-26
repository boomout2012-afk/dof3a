import { getProvider } from "@/lib/ai";

export async function embedText(text: string): Promise<number[]> {
  return getProvider().generateEmbedding(text);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  // Process in batches of 5 to avoid rate limits
  const results: number[][] = [];
  for (let i = 0; i < texts.length; i += 5) {
    const batch = texts.slice(i, i + 5);
    const embeddings = await Promise.all(
      batch.map((t) => getProvider().generateEmbedding(t))
    );
    results.push(...embeddings);
  }
  return results;
}
