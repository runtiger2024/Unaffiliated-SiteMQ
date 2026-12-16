import { defineConfig } from "vitest/config";
import path from "node:path";
const root = import.meta.dirname;
export default defineConfig({
  root,
  envDir: false,
  cacheDir: path.join(root, ".cache/warehouse-address"),
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  test: {
    cache: false,
    environment: "node",
    setupFiles: [path.join(root, "server/testIsolation.ts")],
    include: [
      "server/warehouse-address-1217.dom.test.tsx",
      "server/warehouse-address-1217.service.test.ts",
      "server/warehouse-recipient-1204.test.tsx",
      "server/warehouseTaiwanUI.test.ts",
      "client/src/pages/admin/admin-workspace-7.test.tsx",
    ],
    maxWorkers: 1,
    minWorkers: 1,
  },
});
