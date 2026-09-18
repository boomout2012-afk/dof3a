import { defineConfig } from "vitest/config";
import path from "path";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

// Load .env.local for integration tests (Supabase + Gemini keys)
dotenv.config({ quiet: true, path: path.resolve(projectRoot, ".env.local") });

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "./src"),
    },
  },
  test: {
    globals: false,
    bail: 1,
    reporters: ["verbose"],
    environment: "node",
    include: ["src/__tests__/integration/**/*.test.ts"],
    testTimeout: 180_000,
    hookTimeout: 30_000,
    pool: "forks",
  },
});
