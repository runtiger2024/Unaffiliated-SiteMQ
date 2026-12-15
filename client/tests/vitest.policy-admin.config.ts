import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
export default defineConfig({
  root,
  envDir: false as unknown as string,
  cacheDir: path.join(root, "client/tests/.policy-admin-cache"),
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
    },
  },
  test: {
    environment: "node",
    setupFiles: [path.join(root, "client/tests/policy-admin-dom.setup.ts")],
    include: [
      "client/tests/policy-admin*.test.tsx",
      "client/tests/adminPolicyControls.test.ts",
    ],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
});
