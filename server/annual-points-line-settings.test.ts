import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { DEFAULT_PUSH_SETTINGS as serverDefaults, PUSH_EVENT_LABELS } from './linePush';
const source = readFileSync(new URL('../client/src/pages/admin/AdminLineSettings.tsx', import.meta.url), 'utf8');
const templates = readFileSync(new URL('../client/src/pages/admin/AdminSettings.tsx', import.meta.url), 'utf8');
function initializer(text: string, name: string) {
  const file = ts.createSourceFile('settings.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found: ts.Expression | undefined;
  function visit(node: ts.Node) { if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) found = node.initializer; ts.forEachChild(node, visit); }
  visit(file); if (!found) throw Error('Missing actual settings catalogue: ' + name); return found;
}
function value(map: string, key: string) {
  const init = initializer(source, map); if (!ts.isObjectLiteralExpression(init)) throw Error('Unexpected map');
  const entry = init.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText().replace(/^['"]|['"]$/g, '') === key);
  return entry && ts.isPropertyAssignment(entry) ? entry.initializer : undefined;
}
const keys = ['agent_application_admin', 'agent_payment_proof_admin'] as const;
describe('annual points management LINE settings actual catalogues', () => {
  for (const key of keys) {
    it(key + ' appears in the actual manager group', () => expect(initializer(source, 'ADMIN_PUSH_EVENT_GROUPS').getText()).toContain('"' + key + '"'));
    it(key + ' is disabled by default on client and server', () => { expect(value('DEFAULT_PUSH_SETTINGS', key)?.kind).toBe(ts.SyntaxKind.FalseKeyword); expect(serverDefaults[key]).toBe(false); });
    it(key + ' has a human-readable log label', () => { expect(value('EVENT_LABEL_MAP', key)?.getText()).toMatch(/星星老闆/); expect(PUSH_EVENT_LABELS[key]).toContain('星星老闆'); });
    it(key + ' can be selected in the template editor', () => expect(initializer(templates, 'LINE_PUSH_EVENT_LABELS').getText()).toContain(key));
  }
});
