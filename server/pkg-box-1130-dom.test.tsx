import React, { act } from 'react';
import type { Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import ts from 'typescript';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Resolve only the preinstalled isolated DOM tools; no dependency installation,
// browser, real API, upload provider, or application bootstrap is involved.
const requireTools = createRequire('/home/ubuntu/reports/pkg-fix-20261130/tools/warehouse-ui/package.json');
const { JSDOM } = requireTools('jsdom');
let dom: any, root: Root, host: HTMLDivElement, Component: any;
let createRoot: typeof import('react-dom/client').createRoot;
const records = { create: [] as any[], update: [] as any[], delete: [] as any[] };
const rows = [{ id: 11, packageId: 1491, boxNumber: 1, length: 10, width: 20, height: 30, weight: 5, cbm: 0.006, type: 'pending_review', remark: null }];
const preserve = new Map<string, PropertyDescriptor | undefined>();
function native(tag: string) { return ({ children, ...props }: any) => {
  for (const key of ['variant', 'size', 'asChild']) delete props[key];
  return React.createElement(tag, props, children);
}; }
const symbols = ['Loader2', 'X', 'Ruler', 'Weight', 'Edit', 'Trash2', 'Box', 'Plus'];
function panelFromRealSource() {
  const source = readFileSync(new URL('../client/src/pages/admin/AdminPackages.tsx', import.meta.url), 'utf8');
  const parsed = ts.createSourceFile('AdminPackages.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = parsed.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === 'BoxManagement');
  if (!component) throw Error('ACTUAL_BOX_MANAGEMENT_COMPONENT_REQUIRED');
  // Compile the exact unchanged production component with narrow UI/RPC seams.
  const code = transformSync(`${component.getText(parsed)}\nmodule.exports = BoxManagement;`, { loader: 'tsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment' }).code;
  const mutation = (kind: keyof typeof records) => ({ useMutation: (opts: any) => ({ isPending: false, mutate: (input: any) => { records[kind].push(input); opts.onSuccess?.({ success: true, id: 50 }); } }) });
  const utils = { packageBoxes: { list: { invalidate: vi.fn() }, summary: { invalidate: vi.fn() } }, admin: { packages: { getById: { invalidate: vi.fn() }, invalidate: vi.fn(), listPendingReview: { invalidate: vi.fn() }, claimQueue: { invalidate: vi.fn() } } } };
  const trpc = { useUtils: () => utils, packageBoxes: { list: { useQuery: () => ({ data: rows, isLoading: false }) }, summary: { useQuery: () => ({ data: { totalBoxes: 1, totalWeight: 5, totalCbm: 0.006, packageStatus: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', billingCategory: 'general' } }) }, create: mutation('create'), update: mutation('update'), delete: mutation('delete') }, calculator: { config: { useQuery: () => ({ data: { rates: { categories: { general: { name: '一般傢俱' }, special_a: { name: '特殊傢俱A' } } } } }) } } };
  const scopes: Record<string, any> = {
    React, useState: React.useState, useMemo: React.useMemo, useEffect: React.useEffect, useRef: React.useRef,
    useWACurrent: () => () => true, trpc, toast: { success: vi.fn(), error: vi.fn() }, safeOperationError: (e: any) => String(e),
    Card: native('section'), CardContent: native('div'), Button: native('button'), Input: native('input'), Label: native('label'), Badge: native('span'),
    Select: ({ children }: any) => <div>{children}</div>, SelectTrigger: native('span'), SelectValue: () => <span />,
    SelectContent: native('div'), SelectItem: ({ children }: any) => <span>{children}</span>,
    ImageUpload: () => <div data-testid="offline-upload-seam" />,
    ...Object.fromEntries(symbols.map(name => [name, () => <span data-icon={name} />])),
    confirm: () => true,
  };
  const module = { exports: null as any };
  new Function('module', ...Object.keys(scopes), code)(module, ...Object.values(scopes));
  return module.exports;
}
async function render() { await act(async () => { root.render(<Component packageId={1491} billingCategory={undefined} status="PENDING_REVIEW" claimReviewStatus="pending_review" onUpdate={() => undefined} />); }); }
async function click(text: string) { const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === text); expect(button, `button ${text}`).toBeTruthy(); await act(async () => button!.click()); }
async function fill(placeholder: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`); expect(input).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value); input!.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
}
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Event', 'MouseEvent', 'IS_REACT_ACT_ENVIRONMENT']) {
    preserve.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  }
  ({ createRoot } = await import('react-dom/client'));
  Component = panelFromRealSource();
});
beforeEach(async () => {
  for (const key of Object.keys(records) as (keyof typeof records)[]) records[key] = [];
  if (root) await act(async () => root.unmount()); host?.remove(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); await render();
});
afterAll(async () => {
  if (root) await act(async () => root.unmount()); dom?.window.close();
  for (const [key, desc] of Array.from(preserve)) { if (desc) Object.defineProperty(globalThis, key, desc); else delete (globalThis as any)[key]; }
});
describe('pkg-box-1130 exact BoxManagement production component / real React DOM / offline RPC seams', () => {
  it('opens pending measurement form and submits no receive/review/fee/owner fields', async () => {
    await click('新增分箱'); expect(host.textContent).toContain('新增分箱');
    await fill('長', '12'); await fill('寬', '20'); await fill('高', '30'); await fill('重量', '8'); await click('新增');
    expect(records.create).toHaveLength(1); expect(records.create[0]).toMatchObject({ packageId: 1491, length: 12, width: 20, height: 30, weight: 8 });
    expect(Object.keys(records.create[0]).some(k => ['status', 'billingCategory', 'userId', 'shipmentId', 'claimReviewStatus', 'claimReviewedBy', 'totalCalculatedFee'].includes(k))).toBe(false);
    expect(records.create[0].warehouseImages).toBeUndefined();
    expect(records.create[0].type).toBe('pending_review');
    expect(records.create[0].boxNumber).toBeUndefined();
  });
  it('clearing all measurements sends explicit nulls, not ignored undefined', async () => {
    const editButton = host.querySelector('[data-icon="Edit"]')!.closest('button')!; await act(async () => editButton.click());
    for (const placeholder of ['長','寬','高','重量']) await fill(placeholder, '');
    await click('儲存');
    expect(records.update[0]).toMatchObject({length:null,width:null,height:null,weight:null,type:'pending_review'});
  });
  it('inline editing retains box/package identity and cancel performs no mutation', async () => {
    const editButton = host.querySelector('[data-icon="Edit"]')!.closest('button')!; await act(async () => editButton.click());
    expect(host.textContent).toContain('編輯分箱 #1'); await fill('重量', '9'); await click('儲存');
    expect(records.update).toHaveLength(1); expect(records.update[0]).toMatchObject({ id: 11, packageId: 1491, weight: 9, type: 'pending_review' });
    await click('新增分箱'); await click('取消'); expect(records.create).toEqual([]);
  });
});
