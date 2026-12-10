import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const alias = {
  "@tests": fileURLToPath(new URL("./tests", import.meta.url)),
  "@": fileURLToPath(new URL("./src", import.meta.url)),
  // `server-only` throws outside Next.js; tests import server modules directly.
  "server-only": fileURLToPath(
    new URL("./tests/helpers/server-only-stub.ts", import.meta.url)
  ),
}

export default defineConfig({
  test: {
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["src/features/**"],
      exclude: ["**/*.test.{ts,tsx}", "**/*.int.test.ts"],
      thresholds: { lines: 90 },
    },
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["src/**/*.int.test.ts", "tests/helpers/*.int.test.ts"],
          globalSetup: ["./tests/helpers/supabase-env.ts"],
          environment: "node",
          testTimeout: 30_000,
          hookTimeout: 30_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
