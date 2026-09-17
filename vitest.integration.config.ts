import { defineConfig } from "vitest/config";
import path from "path";
import dotenv from "dotenv";

// Load .env.local for integration tests (Supabase + Gemini keys)
dotenv.config({ quiet: true, path: path.resolve(__dirname, ".env.local") });

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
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
