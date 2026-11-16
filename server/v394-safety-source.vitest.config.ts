import { defineConfig } from "vitest/config";
export default defineConfig({
  root: "/home/ubuntu/piggy-code-review",
  resolve: { alias: { "@": "/home/ubuntu/piggy-code-review/client/src", "@shared": "/home/ubuntu/piggy-code-review/shared" } },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    setupFiles: ["/home/ubuntu/piggy-code-review/server/v394-safety-source.setup.ts"],
    include: ["server/v394-safety-source.test.ts"],
    restoreMocks: false,
  },
});
