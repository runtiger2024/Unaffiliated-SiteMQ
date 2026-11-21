import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as sea from '../shared/seaExpress';
import * as entry from '../shared/seaExpressServiceEntry';
import * as display from '../client/src/lib/seaRateDisplay';
import * as seaUi from '../client/src/lib/seaExpressQuoteUi';
import * as brand from '../shared/brandVisuals';
import { billingCategoryTone } from '../shared/billingCategoryDisplay';
import { estimateFeeSummary } from '../shared/customerFeeSummary';
import { estimateFeeDocument } from '../shared/customerFeeDocument';
import * as session from '../client/src/lib/v402W0/session';

// Reuse the already-installed renderer and its matching React. No dependency or global config edits.
const mobileRequire = createRequire('/home/ubuntu/piggy-mobile-v414-work/package.json');
const React = mobileRequire('react');
const jsx = mobileRequire('react/jsx-runtime');
const renderer = mobileRequire('react-test-renderer');
const h = vi.hoisted(() => ({ save: vi.fn(), text: vi.fn(), fetch: vi.fn(), clipboard: vi.fn(), open: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock('jspdf', () => ({ default: class {
  constructor() { return new Proxy({}, { get: (_, key) => key === 'save' ? h.save : key === 'text' ? h.text : key === 'splitTextToSize' ? (value: string) => [value] : () => undefined }); }
} }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue(null) } }));
const root = '/home/ubuntu/piggy-code-review';
let trees: any[] = [];
let clock: number;
const acceptedAt = 1795219200000;
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
const text = (node: any): string => node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.children ?? node.props?.children) : String(node);
const toast = { success: h.success, info: h.info, error: h.error };
const useWHSession = () => React.useSyncExternalStore(session.subscribeWebSession, session.getWebSession, session.getWebSession);

/** Execute unchanged real declarations with real React hooks/renderer; only host UI and external boundaries are injected. */
function compile(file: string, name: string, bindings: Record<string, any>, modules: Record<string, any> = {}) {
  const source = ts.createSourceFile(file, readFileSync(`${root}/${file}`, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  if (!declaration) throw new Error(`REAL_DECLARATION_MISSING:${name}`);
  const hosts: Record<string, any> = {};
  function visit(node: ts.Node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName) && /^[A-Z]/.test(node.tagName.text)) {
      const key = node.tagName.text;
      hosts[key] = key === 'Button' ? 'button' : key === 'Input' ? 'input' : key === 'Label' ? 'label' : ({ children }: any) => React.createElement('div', null, children);
    }
    ts.forEachChild(node, visit);
  }
  visit(declaration);
  hosts.Dialog = ({ open, children }: any) => open ? React.createElement('dialog', null, children) : null;
  const module = { exports: {} as any };
  const code = ts.transpileModule(declaration.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  class SyntheticDate extends Date { constructor(value?: string | number) { if (value === undefined) super(clock); else super(value); } static now() { return clock; } }
  runInNewContext(code + `\nmodule.exports.component = ${name};`, {
    module, exports: module.exports, console, Date: SyntheticDate, URL, URLSearchParams, window: { location: { origin: 'https://synthetic.example.test', search: '', pathname: '/' }, history: { replaceState: vi.fn() }, open: h.open },
    navigator: { clipboard: { writeText: h.clipboard } }, localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => ({ scrollIntoView: vi.fn() }) }, setTimeout: () => 0,
    require: (id: string) => { if (id === 'react/jsx-runtime') return jsx; if (Object.hasOwn(modules, id)) return modules[id]; throw new Error(`INTEGRATION_IMPORT_FORBIDDEN:${id}`); },
    ...hosts, ...React, ...sea, ...entry, ...display, ...seaUi, ...brand, brand: brand.BRAND_PALETTE,
    billingCategoryTone, estimateFeeSummary, estimateFeeDocument, useWHSession, ...session,
    useLanguage: () => ({ t: (value: string) => value }), useAuth: () => ({ isAuthenticated: true, user: { id: session.getWebSession().accountId }, loading: false }), useLocation: () => ['/', vi.fn()], toast,
    ...bindings,
  });
  return module.exports.component;
}
async function mount(Component: any, props: any = {}) {
  let tree: any;
  await renderer.act(async () => { tree = renderer.create(React.createElement(Component, props)); });
  trees.push(tree); return tree;
}
function button(tree: any, label: string) {
  const found = tree.root.findAllByType('button').find((node: any) => text(node).trim() === label);
  if (!found) throw new Error(`REAL_BUTTON_MISSING:${label}`);
  return found;
}
async function press(tree: any, label: string) { await renderer.act(async () => { await button(tree, label).props.onClick(); }); }
function synthetic(seaMode: boolean) {
  const rules = seaMode ? { ...sea.DEFAULT_SEA_EXPRESS_RULES, volumeDivisor: 8100, caiVolumeDivisor: 25000, minWeightForFreeDelivery: 12, underweightDeliveryFee: 71, maxPackedWeight: 25, transferBoardThresholdCai: 9 } : { VOLUME_DIVISOR: 27000, CBM_TO_CAI_FACTOR: 36, MINIMUM_CHARGE: 1000 };
  const source = { id: 1, name: '合成來源商品 <&>', type: 'synthetic_category', calcMethod: 'dimensions', length: 30, width: 30, height: 30, weight: 2, quantity: 1 };
  const row = seaMode ? { packedUnitId: 'synthetic-pack', name: '合成終包', type: source.type, length: 30, width: 30, height: 30, weight: 2, volumetricWeight: 27000 / 8100, chargeableWeight: 27000 / 8100, chargeableBasis: 'volumetric_weight', ratePerKg: 53, freight: 177, deliveryFee: 71, volumeCai: 1.08, total: 248, rulesApplied: rules, sources: [{ itemIndex: 0, quantity: 1 }] } : { ...source, singleWeight: 2, totalWeight: 2, singleVolume: 1, totalVolume: 1, itemWeightCost: 40, itemVolumeCost: 60, itemFinalCost: 777, rateInfo: { name: '合成後台家具', weightRate: 20, volumeRate: 60 } };
  const result: any = { allItemsData: [row], mode: seaMode ? 'sea_express' : 'sea_furniture', packingUnit: seaMode ? 'final_packed_unit' : undefined, measurementStatus: 'estimated', minimumCharge: 1000, finalTotal: 999, initialSeaFreightCost: 777, finalSeaFreightCost: 1000, totalFreight: 177, finalFreight: 1000, totalActualWeight: 2, totalChargeableWeight: 27000 / 8100, totalDeliveryFee: 71, totalVolumeCbm: 0.027, totalCbm: 0.027, remoteAreaRate: 137, remoteFee: 23, totalOverweightFee: 71, totalOversizedFee: 89 };
  const meta = { kind: 'estimate' as const, quoteNo: 'SYNTHETIC-51', shipmentNo: null, quotedAt: '2026-11-21T00:00:00Z', checkedAt: null, checkStatus: 'estimated' as const };
  // Deliberate differences prove accepted rows/total are forwarded, not recalculated by UI.
  const summary: any = { phase: 'estimate', rows: [{ id: 'base', kind: 'base', label: '合成已接受基本費', amount: 777, includedInTotal: true }, { id: 'overweight', kind: 'service', label: '超重附加費', amount: 71 }, { id: 'oversized', kind: 'service', label: '超長附加費', amount: 89 }, { id: 'remote', kind: 'remote', label: '偏遠派送費', amount: 23 }, { id: 'unknown', kind: 'service', label: '待核定附加費', amount: null }], total: 888, notice: '合成測試／不是正式報價' };
  const presentation = { address: '合成目前派送地址 <&>', sourceItems: [source], names: [source.name] };
  return { result, rules, source, meta, summary, presentation };
}
async function fixture(seaMode: boolean) {
  const data = synthetic(seaMode);
  const template = await import('../client/src/lib/quoteTemplate');
  const pdf = await import('../client/src/lib/generateQuotePdf');
  const doc = await import('../client/src/lib/v402WH/quoteDocument');
  const exportWHQuotePdf = vi.fn(doc.exportWHQuotePdf), generateQuotePdf = vi.fn(pdf.generateQuotePdf);
  let inputSignature = 'synthetic-original-input';
  let quoteCurrent = true;
  const scope = session.getWebSession();
  const binding = { acceptedAt, inputSignature, ...scope, current: () => ({ inputSignature, ...session.getWebSession() }) };
  const Component = compile(seaMode ? 'client/src/components/SeaExpressQuoteResults.tsx' : 'client/src/pages/Home.tsx', seaMode ? 'SeaExpressQuoteResults' : 'ResultsDisplay', { ...template, quoteDocumentLines: doc.quoteDocumentLines, exportWHQuotePdf, FeeSummary: ({ summary }: any) => React.createElement('p', null, `accepted:${summary.total}`), FeeDocumentMeta: () => null, moneyText: String }, { '@/lib/generateQuotePdf': { generateQuotePdf } });
  const tree = await mount(Component, { result: data.result, rules: data.rules, quoteId: 51, feeDocument: data.meta, customerFeeSummary: data.summary, presentation: data.presentation, presentationBinding: binding, isQuoteCurrent: () => quoteCurrent });
  const reaccept = async () => {
    const freshBinding = { acceptedAt: clock, inputSignature, ...session.getWebSession(), current: binding.current };
    quoteCurrent = true;
    await renderer.act(async () => tree.update(React.createElement(Component, { result: { ...data.result }, rules: data.rules, quoteId: 52, feeDocument: { ...data.meta, quoteNo: 'SYNTHETIC-52' }, customerFeeSummary: data.summary, presentation: data.presentation, presentationBinding: freshBinding, isQuoteCurrent: () => quoteCurrent })));
    return freshBinding;
  };
  return { ...data, tree, binding, exportWHQuotePdf, generateQuotePdf, reaccept, edit: () => { inputSignature = 'synthetic-edited-input'; }, stale: () => { quoteCurrent = false; }, exportLabel: seaMode ? '匯出海快預估 PDF' : 'PDF', copyLabel: seaMode ? '複製／分享明細' : '複製文字' };
}
async function shareReady(f: Awaited<ReturnType<typeof fixture>>, seaMode: boolean) { if (!seaMode) await press(f.tree, '分享'); }
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); trees = []; clock = acceptedAt;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  await session.resetWebSession(101);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', { location: { origin: 'https://synthetic.example.test' }, open: h.open });
  h.fetch.mockResolvedValue({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
  h.clipboard.mockResolvedValue(undefined); h.open.mockReturnValue({}); vi.stubGlobal('fetch', h.fetch);
});
afterEach(async () => { for (const tree of trees) await renderer.act(async () => tree.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

for (const seaMode of [false, true]) describe(seaMode ? 'real SeaExpressQuoteResults PDF integration' : 'real Home ResultsDisplay PDF integration', () => {
  it('PDF button forwards accepted rules/meta/summary/address/source/names and all stamp fields to the real helper', async () => {
    const f = await fixture(seaMode); const before = JSON.stringify([f.result, f.rules, f.presentation, f.summary]);
    await press(f.tree, f.exportLabel);
    const calls = seaMode ? f.generateQuotePdf : f.exportWHQuotePdf;
    expect(calls).toHaveBeenCalledOnce(); const arg: any = calls.mock.calls[0][0];
    expect(arg.result).toBe(f.result); expect(arg.rules).toBe(f.rules); expect(arg.presentation).toBe(f.presentation); expect(arg.presentationBinding).toBe(f.binding);
    expect(seaMode ? arg.feeDocument : arg.meta).toBe(f.meta); expect(seaMode ? arg.customerFeeSummary : arg.summary).toBe(f.summary);
    expect(arg.presentationBinding).toMatchObject({ acceptedAt, inputSignature: 'synthetic-original-input', accountId: 101, epoch: session.getWebSession().epoch });
    expect(arg.isCurrent()).toBe(true); f.edit(); expect(arg.isCurrent()).toBe(false);
    expect(h.save).toHaveBeenCalledWith(seaMode ? '小跑豬報價單_51.pdf' : '小跑豬預估費用單.pdf');
    expect(JSON.stringify([f.result, f.rules, f.presentation, f.summary])).toBe(before);
    const content = h.text.mock.calls.map(call => String(call[0])).join('\n');
    for (const token of [f.presentation.address, f.source.name, 'NT$ 888', seaMode ? '÷ 8100' : '÷ 27000', '非付款或核費證明']) expect(content).toContain(token);
  });
  it('clipboard and LINE text use accepted rules/source/allocation/address/total without leaking stamp identity', async () => {
    const f = await fixture(seaMode); await shareReady(f, seaMode); await press(f.tree, f.copyLabel);
    const copied = h.clipboard.mock.calls[0][0];
    for (const token of [f.presentation.address, f.source.name, '報價編號：SYNTHETIC-51', '預估合計：NT$ 888', '合成已接受基本費：NT$ 777', seaMode ? '÷ 8100' : '÷ 27000', '超重附加費：NT$ 71', '超長附加費：NT$ 89', '偏遠派送費：NT$ 23', '待核定附加費：待確認']) expect(copied).toContain(token);
    if (seaMode) for (const token of ['包裹內容', '合成來源商品 <&> × 1', '含包材實重低於 12 kg', '實重上限 25 kg', '外箱 1.08 材', '超過 9 材']) expect(copied).toContain(token);
    for (const forbidden of ['accountId', 'inputSignature', 'synthetic-original-input', '已審核', '實付']) expect(copied).not.toContain(forbidden);
    expect(copied).not.toContain('預估合計：NT$ 999');
    await shareReady(f, seaMode); await press(f.tree, 'LINE 分享');
    expect(new URL(h.open.mock.calls[0][0]).searchParams.get('text')).toBe(copied);
  });
  it('allows 30 minutes minus 1 ms and rejects exactly 30 minutes for PDF, clipboard and LINE', async () => {
    const f = await fixture(seaMode); clock = acceptedAt + 1800000 - 1; await press(f.tree, f.exportLabel); expect(h.save).toHaveBeenCalledOnce();
    h.save.mockClear(); f.exportWHQuotePdf.mockClear(); f.generateQuotePdf.mockClear(); clock++;
    await shareReady(f, seaMode); await press(f.tree, f.exportLabel); await press(f.tree, f.copyLabel); await press(f.tree, 'LINE 分享');
    expect(h.save).not.toHaveBeenCalled(); expect(f.exportWHQuotePdf).not.toHaveBeenCalled(); expect(f.generateQuotePdf).not.toHaveBeenCalled(); expect(h.clipboard).not.toHaveBeenCalled(); expect(h.open).not.toHaveBeenCalled();
  });
  it.each(['input', 'account', 'epoch', 'quote guard'] as const)('rejects %s change for all document actions', async change => {
    const f = await fixture(seaMode); await shareReady(f, seaMode);
    if (change === 'input') f.edit(); else if (change === 'quote guard') f.stale(); else await renderer.act(async () => { await session.resetWebSession(change === 'account' ? 102 : 101); });
    await press(f.tree, f.exportLabel); await press(f.tree, f.copyLabel); await press(f.tree, 'LINE 分享');
    expect(f.exportWHQuotePdf).not.toHaveBeenCalled(); expect(f.generateQuotePdf).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled(); expect(h.clipboard).not.toHaveBeenCalled(); expect(h.open).not.toHaveBeenCalled();
  });
  it.each(['input', 'account', 'epoch', 'expiry'] as const)('late font completion after %s change never saves or success-toasts', async change => {
    const font = deferred<ArrayBuffer>(); h.fetch.mockResolvedValue({ ok: true, arrayBuffer: () => font.promise });
    const f = await fixture(seaMode); let pending: Promise<void>;
    await renderer.act(async () => { pending = button(f.tree, f.exportLabel).props.onClick(); await Promise.resolve(); });
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledOnce());
    if (change === 'input') f.edit(); else if (change === 'expiry') clock = acceptedAt + 1800000; else await renderer.act(async () => { await session.resetWebSession(change === 'account' ? 102 : 101); });
    await renderer.act(async () => { font.resolve(new Uint8Array([1, 2]).buffer); await pending!; });
    expect(h.save).not.toHaveBeenCalled(); expect(h.text).not.toHaveBeenCalled(); expect(h.success).not.toHaveBeenCalled();
  });
});

it.each(['input binding', '30-minute expiry'] as const)('sea PDF busy flag recovers after pending export becomes stale from %s and a new accepted quote can export', async change => {
  const font = deferred<ArrayBuffer>(); h.fetch.mockResolvedValue({ ok: true, arrayBuffer: () => font.promise });
  const f = await fixture(true); let pending: Promise<void>;
  await renderer.act(async () => { pending = button(f.tree, f.exportLabel).props.onClick(); await Promise.resolve(); });
  await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledOnce());
  expect(button(f.tree, f.exportLabel).props.disabled).toBe(true);
  if (change === 'input binding') f.edit(); else clock = acceptedAt + 1800000;
  await renderer.act(async () => { font.resolve(new Uint8Array([1, 2]).buffer); await pending!; });
  expect(h.save).not.toHaveBeenCalled(); expect(h.success).not.toHaveBeenCalled();
  // Same component instance: no remount or key trick may conceal a stranded busy state.
  expect(button(f.tree, f.exportLabel).props.disabled).toBe(false);
  const binding = await f.reaccept(); expect(button(f.tree, f.exportLabel).props.disabled).toBe(false);
  await press(f.tree, f.exportLabel); expect(h.save).toHaveBeenCalledOnce(); expect(h.save).toHaveBeenCalledWith('小跑豬報價單_52.pdf');
  expect(f.generateQuotePdf).toHaveBeenCalledTimes(2); expect(f.generateQuotePdf.mock.calls[1][0].presentationBinding).toBe(binding);
  expect(h.success).toHaveBeenCalledOnce();
});

it('real quote hook accepts only current token and invalidates stale input/account epoch signatures', async () => {
  const remote = await import('../client/src/lib/remoteDeliveryUi');
  const Hook = compile('client/src/hooks/useQuoteSnapshot.ts', 'useQuoteSnapshot', { createBoundRequestGuard: remote.createBoundRequestGuard });
  let signature = 'synthetic-input:101:epoch1', api: any;
  function Harness() { api = Hook(signature); return null; }
  const tree = await mount(Harness); let old: any;
  await renderer.act(async () => { old = api.begin(); });
  signature = 'synthetic-input:101:epoch2'; await renderer.act(async () => tree.update(React.createElement(Harness)));
  expect(api.accept(old, { synthetic: 'late' })).toBe(false); expect(api.result).toBeNull();
  let token: any; await renderer.act(async () => { token = api.begin(); });
  await renderer.act(async () => { expect(api.accept(token, { synthetic: 'accepted' })).toBe(true); api.finish(token); });
  const capturedCurrent = api.isResultCurrent; expect(api.result).toEqual({ synthetic: 'accepted' }); expect(capturedCurrent()).toBe(true);
  signature = 'edited-input:102:epoch3'; await renderer.act(async () => tree.update(React.createElement(Harness)));
  expect(capturedCurrent()).toBe(false); expect(api.result).toBeNull(); expect(api.pending).toBe(false);
});

it.each([false, true])('real Home accepted %s response supplies copied input presentation, acceptedAt and live input/session callback', async seaMode => {
  const data = synthetic(seaMode); const template = await import('../client/src/lib/quoteTemplate');
  const remote = await import('../client/src/lib/remoteDeliveryUi');
  const Hook = compile('client/src/hooks/useQuoteSnapshot.ts', 'useQuoteSnapshot', { createBoundRequestGuard: remote.createBoundRequestGuard });
  const response = { success: true, calculationResult: data.result, rulesApplied: data.rules, quoteId: 51, feeDocument: data.meta, customerFeeSummary: data.summary };
  const calculate = vi.fn(async () => response); let captured: any;
  const Capture = (props: any) => { captured = props; return React.createElement('p', null, 'synthetic accepted result'); };
  const config = { rates: { categories: { synthetic_category: { name: '合成分類', weightRate: 20, volumeRate: 60 } }, categoryOrder: ['synthetic_category'], constants: {}, seaExpress: { ...sea.DEFAULT_SEA_EXPRESS_RULES, enabled: true, ratePerKg: 53, minimumCharge: 200 } } };
  const Home = compile('client/src/pages/Home.tsx', 'Home', {
    ...template, useQuoteSnapshot: Hook, createEmptyItem: () => ({ ...data.source }),
    trpc: { calculator: { config: { useQuery: () => ({ data: config, isLoading: false }) }, calculateSea: { useMutation: () => ({ mutateAsync: calculate }) }, calculateSeaExpress: { useMutation: () => ({ mutateAsync: calculate }) } }, mall: { config: { useQuery: () => ({ data: { enabled: false } }) } } },
    readPublicRemoteConfig: () => ({}), publicRemoteOptions: () => [], remoteConfigKey: () => 'synthetic', useRemoteDeliveryDetection: () => ({ result: null, detecting: false, invalidate: vi.fn() }),
    resolveDeliveryDecision: () => ({ status: 'ready', source: 'manual', label: '合成區', fee: 137 }), remoteSelectionForQuote: () => ({}),
    buildEstimatedPackedUnits: () => [], HomeEntryPreferences: ({ children }: any) => children('synthetic'),
    ResultsDisplay: Capture, SeaExpressQuoteResults: Capture, ItemInput: () => null,
  });
  const tree = await mount(Home);
  if (seaMode) await renderer.act(async () => tree.root.findAll((node: any) => node.props.value === 'sea' && typeof node.props.onValueChange === 'function')[0].props.onValueChange('sea_express'));
  await renderer.act(async () => tree.root.findByProps({ id: 'home-delivery-address' }).props.onChange({ target: { value: data.presentation.address } }));
  await press(tree, '開始計算'); expect(calculate).toHaveBeenCalledOnce();
  expect(captured.result).toBe(response.calculationResult); expect(captured.rules).toBe(response.rulesApplied); expect(captured.feeDocument).toBe(data.meta); expect(captured.customerFeeSummary).toBe(data.summary);
  expect(captured.presentation.address).toBe(data.presentation.address); expect(captured.presentation.sourceItems).toEqual([data.source]); expect(captured.presentation.sourceItems[0]).not.toBe(data.source); expect(captured.presentation.names).toEqual([data.source.name]);
  const binding = captured.presentationBinding; expect(binding).toMatchObject({ acceptedAt, accountId: 101, epoch: session.getWebSession().epoch });
  expect(JSON.parse(binding.inputSignature).slice(-2)).toEqual([101, session.getWebSession().epoch]); expect(template.quoteExportIsCurrent(binding)).toBe(true);
  await renderer.act(async () => tree.root.findByProps({ id: 'home-delivery-address' }).props.onChange({ target: { value: '合成修改地址' } }));
  expect(binding.current().inputSignature).not.toBe(binding.inputSignature); expect(template.quoteExportIsCurrent(binding)).toBe(false);
  await renderer.act(async () => { await session.resetWebSession(102); }); expect(binding.current().accountId).toBe(102); expect(binding.current().epoch).toBe(session.getWebSession().epoch);
});
