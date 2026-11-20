import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import { webcrypto } from 'node:crypto';
import * as alertDialogUi from '../client/src/components/ui/alert-dialog';
const root = '/home/ubuntu/piggy-code-review';
// Explicit source allow-list and exact real UI boundary only. No provider, server DB or arbitrary require fallback.
const sources = [
  'shared/logisticsTutorial.ts', 'shared/taiwanAddress.ts', 'shared/seaExpressServiceEntry.ts', 'shared/seaExpress.ts',
  'shared/mall.ts', 'shared/v414OperationRejection.ts',
  'shared/mallV397Pricing.ts', 'shared/mallV397Bulk.ts', 'shared/mallV397Media.ts',
  'shared/mallV397Lifecycle.ts', 'shared/mallSkuVisuals.ts',
  'client/src/components/LogisticsTutorial.tsx', 'client/src/components/admin/LogisticsTutorialEditor.tsx',
  'shared/imageDelivery.ts', 'shared/homeMemberMetrics.ts', 'shared/memberWarehouseShare.ts',
  'shared/memberOnboarding.ts', 'shared/customerFeeDocument.ts', 'shared/customerFeeSummary.ts',
  'shared/shipmentFreshness.ts', 'shared/shipmentCustomerGuidance.ts', 'shared/packageSupplement.ts',
  'shared/paymentProof.ts', 'shared/claimQueue.ts', 'shared/billingModeConflict.ts',
  'client/src/lib/imageDelivery.ts', 'client/src/lib/v402W0/session.ts',
  'client/src/lib/v402W0/receiptLookup.ts', 'client/src/lib/operationFeedback.ts',
  'client/src/hooks/useAutomaticReconciliation.ts', // Execute the real module with the fixture's explicit React/session boundary.
  'client/src/lib/v402WH/homeNextStep.ts', 'client/src/lib/v402WH/useWHRead.ts',
  'client/src/lib/v402WH/quoteDocument.ts', 'client/src/lib/homeEntryPreferenceStore.ts',
  'client/src/lib/v402WH/announcementSave.ts', 'shared/homeAnnouncement.ts',
  'client/src/lib/supportSummary.ts', 'client/src/lib/v402WS/state.ts',
  'client/src/lib/v402WS/components.tsx', 'client/src/lib/v402WP/controller.ts',
  'client/src/lib/v402WP/queue.ts', 'client/src/lib/packageSupplementDraft.ts',
  'client/src/components/RecoverableSection.tsx', 'client/src/components/OperationFeedback.tsx',
  'client/src/components/SupportSummary.tsx', 'client/src/components/TrackingNumberCopy.tsx',
  'client/src/components/MemberWarehouseShareCard.tsx', 'client/src/components/MemberOnboarding.tsx',
  'client/src/components/v402WH/HomeEntryPreferences.tsx', 'client/src/components/v402WH/NotificationChannels.tsx',
  'client/src/components/v402WP/SupplementDialog.tsx', 'client/src/components/v402WP/ClaimProgress.tsx',
  'client/src/pages/dashboard/v402WN/controller.ts',
  'client/src/lib/notificationDestination.ts', 'client/src/lib/notificationDisplay.ts',
];
function sourcePath(id: string, parent = root + '/client/src/entry.ts') {
  const path = id.startsWith('@/') ? root + '/client/src/' + id.slice(2) : id.startsWith('@shared/') ? root + '/shared/' + id.slice(8) : id.startsWith('.') ? resolve(dirname(parent), id) : id;
  return [path, path + '.ts', path + '.tsx'].find(file => sources.some(source => root + '/' + source === file));
}
export function createRWFRequire(imports: Record<string, any>, globals: Record<string, any> = {}, entry?: string) {
  const cache = new Map<string, any>();
  function requireSource(id: string, parent?: string): any {
    if (Object.hasOwn(imports, id)) return imports[id];
    if (id === 'zod') return { z };
    // Exact real UI boundary: its real Radix/button/utils dependencies use the test runtime.
    if (id === '@/components/ui/alert-dialog') return alertDialogUi;
    parent ??= entry;
    const file = sourcePath(id, parent);
    // Reuse a fixture's explicit boundary even when a real extracted module imports it relatively.
    const resolved = id.startsWith('.') && parent ? resolve(dirname(parent), id) : '';
    if (resolved.startsWith(root + '/client/src/')) {
      const alias = '@/' + resolved.slice((root + '/client/src/').length).replace(/\.(tsx?|jsx?)$/, '');
      if (Object.hasOwn(imports, alias)) return imports[alias];
    }
    if (!file || !existsSync(file)) throw new Error(`RWF_UNEXPECTED_IMPORT:${id}${parent ? ':' + parent : ''}`);
    if (cache.has(file)) return cache.get(file);
    const module = { exports: {} as any }; cache.set(file, module.exports);
    const output = ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
    runInNewContext(output, { console, Date, URL, URLSearchParams, Set, Map, AbortController, crypto: webcrypto,
      setTimeout, clearTimeout,
      React: imports.react, process: { env: {} }, ...globals,
      fetch: () => { throw new Error('RWF_NETWORK_FORBIDDEN'); },
      module, exports: module.exports, require: (child: string) => requireSource(child, file) }, { filename: file });
    cache.set(file, module.exports); return module.exports;
  }
  return requireSource;
}
/** Add deterministic hook primitives to the historical source interpreter, not component stubs. */
export function RWFSourceHooks<T extends Record<string, any>>(hooks: T): T & Record<string, any> {
  const same = (a: unknown[] | undefined, b: unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const result: any = { ...hooks };
  result.useMemo = (factory: () => any, deps: unknown[]) => {
    const slot = hooks.useRef(undefined);
    if (!slot.current || !same(slot.current.deps, deps)) slot.current = { deps, value: factory() };
    return slot.current.value;
  };
  result.useCallback = (fn: any, deps: unknown[]) => result.useMemo(() => fn, deps);
  result.useSyncExternalStore = (_subscribe: any, snapshot: () => any) => snapshot();
  return result;
}

/** Source-only rendering of actual React elements, with lifecycle invalidation on keyed unmount. */
export function createRWFSourceFixture() {
  let records = new Map<string, any[]>(); let path = ''; let cursor = 0;
  const active = new Set<string>(); let effects: (() => void)[] = [];
  const useState = (initial: any) => { const slots = records.get(path) ?? []; records.set(path, slots); const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, (value: any) => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value; }]; };
  const useRef = (initial: any) => { const [ref] = useState(() => ({ current: initial })); return ref; };
  const useEffect = (fn: () => any, deps: unknown[] = []) => { const ref = useRef(undefined); if (!ref.current || deps.length !== ref.current.deps.length || deps.some((v, i) => !Object.is(v, ref.current.deps[i]))) { const prior = ref.current; ref.current = { deps }; const next = ref.current; effects.push(() => { prior?.cleanup?.(); next.cleanup = fn(); }); } };
  function walk(node: any, parent: string): any[] {
    if (Array.isArray(node)) return node.flatMap((item, i) => walk(item, `${parent}/${i}`));
    if (!node || typeof node !== 'object' || !node.$$typeof || !node.props) return [];
    const here = `${parent}/${node.type?.name ?? node.type}:${node.key ?? ''}`;
    if (typeof node.type === 'function') { path = here; cursor = 0; active.add(here); return walk(node.type(node.props), here); }
    return [node, ...walk(node.props.children, here)];
  }
  const cleanup = (slots: any[]) => slots.forEach(slot => slot?.value?.current?.cleanup?.());
  return { useState, useRef, useEffect, useSyncExternalStore: (_subscribe: any, snapshot: () => any) => snapshot(),
    reset() { records.forEach(cleanup); records = new Map(); },
    render(element: any) { active.clear(); effects = []; const nodes = walk(element, 'root'); for (const [key, slots] of Array.from(records)) if (!active.has(key)) { cleanup(slots); records.delete(key); } effects.splice(0).forEach(fn => fn()); return nodes; },
  };
}
