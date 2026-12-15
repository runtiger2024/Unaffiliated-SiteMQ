import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
export default defineConfig({
  root,
  envDir: false as unknown as string,
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  test: {
    environment: "node",
    setupFiles: [path.join(root, "server/testIsolation.ts"), path.join(root, "client/tests/policy-admin-dom.setup.ts")],
    include: ["server/services/ambassador-entry.test.ts", "server/services/newPolicyAdmin.backend.test.ts", "client/tests/policy-admin.test.tsx", "client/tests/ambassador-admin-render.test.tsx"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    clearMocks: true,
  },
});
