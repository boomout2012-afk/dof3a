/**
 * AIProvider — unified interface for AI text generation and embedding.
 *
 * All consumers use this interface. Concrete implementations (OllamaProvider,
 * future GeminiProvider) live in sibling files and are selected by the factory
 * in index.ts.
 */
export interface AIProvider {
  /** Generate a complete text response. */
  generateText(prompt: string, systemPrompt?: string): Promise<string>;

  /**
   * Generate a streaming text response.
   *
   * Each yielded chunk exposes `text()` — a callable that returns the chunk
   * content. This shape is required by the chat SSE route.
   */
  generateTextStream(
    prompt: string,
    systemPrompt?: string
  ): Promise<AsyncIterable<{ text: () => string }>>;

  /**
   * Generate a structured JSON response.
   *
   * `schema` is advisory — the provider may use it for prompting but
   * extraction relies on regex parsing of the text response.
   */
  generateJSON<T>(
    prompt: string,
    schema: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T>;

  /** Generate an embedding vector for the given text. */
  generateEmbedding(text: string): Promise<number[]>;
}
