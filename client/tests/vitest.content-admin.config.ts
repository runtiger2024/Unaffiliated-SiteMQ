import { defineConfig } from 'vitest/config';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
export default defineConfig({
  root,
  envDir: false as unknown as string,
  esbuild: { jsx: 'automatic' },
  resolve: { preserveSymlinks: true, alias: { '@': path.join(root, 'client/src'), '@shared': path.join(root, 'shared') } },
  test: {
    environment: 'node',
    setupFiles: [path.join(root, 'server/testIsolation.ts'), path.join(root, 'client/tests/policy-admin-dom.setup.ts')],
    include: ['server/content-admin-v22.test.ts', 'server/content-admin-router-v22.test.ts', 'client/tests/content-admin-render.test.tsx', 'client/tests/content-admin-floating.test.tsx', 'server/services/piggyCoins/ranking-v22-policy.test.ts', 'server/services/piggyCoins/ranking-v22-source.test.ts', 'server/floating-line-persistence-v22.test.ts'],
    pool: 'forks', poolOptions: { forks: { singleFork: true } }, fileParallelism: false,
  },
});
