import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    coverage: {
      reporter: ["text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      // layout y page solo se ejecutan en Next.js; los cubren las pruebas E2E.
      exclude: ["src/app/**", "src/test/**", "src/**/*.test.{ts,tsx}"],
      // El arrastre necesita un navegador real y también lo cubren las E2E.
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 },
    },
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "tests"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
