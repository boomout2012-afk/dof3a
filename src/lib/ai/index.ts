export type { AIProvider } from "./types";
export { OllamaProvider } from "./ollama";
export { GeminiProvider } from "./gemini";
export { VertexProvider } from "./vertex";

import type { AIProvider } from "./types";
import { OllamaProvider } from "./ollama";
import { GeminiProvider } from "./gemini";
import { VertexProvider } from "./vertex";

/** Module-level singleton — created once, reused across all callers. */
let cachedProvider: AIProvider | null = null;

/**
 * Factory — returns the configured AIProvider singleton.
 *
 * Reads `AI_PROVIDER` env var (default: "gemini"). Throws on unknown values
 * so misconfiguration surfaces immediately rather than silently misbehaving.
 */
export function getProvider(): AIProvider {
  if (cachedProvider) return cachedProvider;

  const providerName = process.env.AI_PROVIDER || "gemini";

  switch (providerName) {
    case "ollama":
      cachedProvider = new OllamaProvider();
      break;
    case "gemini":
      cachedProvider = new GeminiProvider();
      break;
    case "vertex":
      cachedProvider = new VertexProvider();
      break;
    default:
      throw new Error(
        `Unknown AI_PROVIDER: "${providerName}". Supported values: "ollama", "gemini", "vertex".`
      );
  }

  return cachedProvider;
}

/**
 * Reset the cached provider — used by tests to ensure clean state.
 * Not exported from the package; tests import it directly from this file.
 */
export function _resetProvider(): void {
  cachedProvider = null;
}
