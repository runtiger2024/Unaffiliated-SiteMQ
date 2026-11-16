import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../../../..");
export default defineConfig({
  root,
  envDir: path.join(root, ".vitest-no-dotenv"),
  resolve: {
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
    },
  },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: [
      "client/src/pages/mall/**/*.test.ts",
      "client/src/pages/mall/**/*.test.tsx",
    ],
  },
});
