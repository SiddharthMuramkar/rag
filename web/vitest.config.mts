import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@widgets": fileURLToPath(new URL("./widgets", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "widgets/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "lcov"],
      include: ["src/**/*.{ts,tsx}", "widgets/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "widgets/**/*.test.{ts,tsx}",
        "src/test/**",
        "src/generated/**",
        "src/**/*.d.ts",
        "src/app/**/layout.tsx",
        "src/app/**/loading.tsx",
        "src/app/privacy/page.tsx",
        "src/app/terms/page.tsx",
      ],
      thresholds: {
        lines: 75,
        statements: 75,
        functions: 75,
        branches: 68,
        "src/lib/**": {
          lines: 85,
          statements: 85,
          functions: 85,
          branches: 80,
        },
        "src/app/api/**": {
          lines: 85,
          statements: 85,
          functions: 85,
          branches: 80,
        },
        "src/proxy.ts": {
          lines: 85,
          statements: 85,
          functions: 85,
          branches: 80,
        },
      },
    },
  },
});
