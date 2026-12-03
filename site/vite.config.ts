import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  plugins: [react()],
  // the site imports ../pipeline/config.json, so the dev server must be allowed to read the repo root
  server: { fs: { allow: [repoRoot] } },
  test: { include: ["src/**/*.test.ts"] },
});
