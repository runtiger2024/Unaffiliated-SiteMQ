import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
export default defineConfig({
  root,
  envDir: false as unknown as string,
  esbuild: { jsx: "automatic" },
  resolve: {
    preserveSymlinks: true,
    dedupe: ["react", "react-dom"],
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
      "react": path.join(root, "node_modules/react"),
      "react-dom": path.join(root, "node_modules/react-dom"),
    },
  },
  test: {
    cache: false,
    environment: "node",
    setupFiles: [path.join(root, "client/tests/policy-admin-dom.setup.ts"), path.join(root, "client/tests/admin-ranking-dom.setup.ts")],
    include: [
      "client/tests/policy-admin-reward.test.tsx",
      "client/tests/*ranking*.test.tsx",
      "client/tests/content-admin-render.test.tsx",
    ],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
  },
});
