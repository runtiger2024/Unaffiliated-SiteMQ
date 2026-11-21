import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const path = new URL('../client/src/pages/dashboard/Shipments.tsx', import.meta.url);
const source = readFileSync(path, 'utf8');
const file = ts.createSourceFile('Shipments.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function collect(predicate: (n: ts.Node) => boolean): ts.Node[] {
  const found: ts.Node[] = [];
  function visit(n: ts.Node) { if (predicate(n)) found.push(n); ts.forEachChild(n, visit); }
  visit(file); return found;
}
describe('0.2.1 website creation compatibility (AST contract, not native UI)', () => {
  it('keeps every creation payload at usePoints zero', () => {
    const calls = collect(n => ts.isCallExpression(n) && n.expression.getText(file) === 'createMutation.mutateAsync') as ts.CallExpression[];
    expect(calls).toHaveLength(1);
    const payload = calls[0].arguments[0];
    expect(ts.isObjectLiteralExpression(payload)).toBe(true);
    const properties = (payload as ts.ObjectLiteralExpression).properties.filter(p => ts.isPropertyAssignment(p) && p.name.getText(file) === 'usePoints') as ts.PropertyAssignment[];
    expect(properties).toHaveLength(1);
    expect(ts.isNumericLiteral(properties[0].initializer)).toBe(true);
    expect(properties[0].initializer.getText(file)).toBe('0');
  });
  it('does not perform pre-create redemption or guess missing exchange settings', () => {
    const identifiers = collect(ts.isIdentifier).map(n => n.getText(file));
    expect(identifiers).not.toContain('maxRedeemablePoints');
    expect(identifiers).not.toContain('setUsePoints');
    const reads = collect(ts.isPropertyAccessExpression).map(n => n.getText(file));
    expect(reads.some(x => x.endsWith('.pointsToCashRate') || x.endsWith('.maxRedeemPercent') || x.endsWith('.availablePoints'))).toBe(false);
    expect(source).not.toContain('<Slider');
  });
  it('keeps authoritative gross quote before creation and the existing proof panel', () => {
    expect(source).toContain('Math.max(0, preview.totalCost)');
    expect(source).toContain('<ShipmentProofPanel');
    expect(source).toContain('paymentMethod: "TRANSFER", usePoints: 0');
    expect(source).toContain('originalCreatedShipmentId');
  });
});
