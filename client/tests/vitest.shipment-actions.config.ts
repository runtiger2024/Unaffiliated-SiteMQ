import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
export default defineConfig({
  root,
  envDir: false,
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
    },
  },
  test: {
    environment: "node",
    setupFiles: [path.join(root, "client/tests/shipment-actions-dom.setup.ts")],
    include: ["client/src/components/shipmentActions/*.test.tsx"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
});
