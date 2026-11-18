import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { TRPCError } from '@trpc/server';
import * as orm from 'drizzle-orm';
import * as schema from '../drizzle/schema';
import * as tutorialRules from '../shared/logisticsTutorial';
export { tutorialRules };
/** Execute the actual service with this fixture's existing DB boundary, never a service stub. */
export function tutorialServiceForDb(db: unknown) {
  const file = '/home/ubuntu/piggy-code-review/server/services/logisticsTutorial.ts';
  const imports: Record<string, unknown> = {
    '@trpc/server': { TRPCError }, 'drizzle-orm': orm,
    '../../drizzle/schema': schema, '../db': db,
    '../../shared/logisticsTutorial': tutorialRules,
  };
  const module = { exports: {} as typeof import('./services/logisticsTutorial') };
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(code, { module, exports: module.exports, URL, Date, require: (id: string) => {
    if (!Object.hasOwn(imports, id)) throw Error('WEB_COMPAT_TUTORIAL_UNKNOWN_IMPORT:' + id);
    return imports[id];
  } }, { filename: file });
  return module.exports;
}
