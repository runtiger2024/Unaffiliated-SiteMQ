import { createRWFRequire } from './RWFH-test-helper';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import fs from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { describe, it, expect, vi } from 'vitest';
import * as announcement from '../shared/homeAnnouncement';
import * as brands from '../shared/brandVisuals';
import * as sea from '../shared/seaExpress';
import * as session from '../client/src/lib/v402W0/session';
import * as referralSettings from '../shared/adminReferralSettings';
import * as quoteTemplate from '../client/src/lib/quoteTemplate';
import * as starBossPresentation from '../client/src/lib/starBossPresentation';
import * as newClientFeatures from '../shared/newClientFeatures';
import * as adminStarBossFeatures from '../shared/adminStarBossFeatures';
import * as adminStarBossFeatureSave from '../client/src/lib/adminStarBossFeatureSave';
import * as billingCategoryDisplay from '../shared/billingCategoryDisplay';
import * as seaExpressQuoteUi from '../client/src/lib/seaExpressQuoteUi';
import * as seaRateDisplay from '../client/src/lib/seaRateDisplay';
import * as quoteDocument from '../client/src/lib/v402WH/quoteDocument';
import * as remoteDeliveryConfig from '../shared/remoteDeliveryConfig';
import * as remoteDeliveryUi from '../client/src/lib/remoteDeliveryUi';
import { SeaExpressQuoteResults } from '../client/src/components/SeaExpressQuoteResults';
const repo = resolve(__dirname, '..');
const host = (name: string) => Object.assign((_: unknown) => null, { displayName: name });
const icons = new Proxy({}, { get: (_t, name) => host(String(name)) });
const hooks = { ...React, useState: (v: unknown) => [typeof v === 'function' ? (v as () => unknown)() : v, vi.fn()], useRef: (v: unknown) => ({ current: v }), useEffect: vi.fn(), useMemo: (fn: () => unknown) => fn(), useCallback: (fn: unknown) => fn };
function load(file: string, imports: Record<string, unknown>) {
  const m = { exports: {} as any };
  const compiled = ts.transpileModule(fs.readFileSync(`${repo}/${file}`, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }, transformers: { before: [context => source => {
    const visit = (node: ts.Node): ts.Node => ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword ? ts.factory.createObjectLiteralExpression([ts.factory.createPropertyAssignment('env', ts.factory.createObjectLiteralExpression([ts.factory.createPropertyAssignment('VITE_STAGING_MODE', ts.factory.createStringLiteral('false'))]))]) : ts.visitEachChild(node, visit, context);
    return ts.visitNode(source, visit) as ts.SourceFile;
  }] } }).outputText;
  const sourceRequire = createRWFRequire(imports, {}, `${repo}/${file}`);
  vm.runInNewContext(compiled, { module: m, exports: m.exports, console, setTimeout: vi.fn(), require: (name: string) => { if (Object.hasOwn(imports, name)) return imports[name]; return sourceRequire(name); }, window: { location: { search: '', pathname: '/' } }, document: { getElementById: vi.fn() } });
  return m.exports;
}
const common: Record<string, unknown> = { react: hooks, 'react/jsx-runtime': jsx, 'lucide-react': icons, sonner: { toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }, '@shared/homeAnnouncement': announcement, '@shared/brandVisuals': brands, '@shared/seaExpress': sea, '@/_core/hooks/useAuth': { useAuth: () => ({ user: { id: 11, memberNo: 'RP0011' }, isAuthenticated: true, loading: false }) }, wouter: { useLocation: () => ['/', vi.fn()] }, '@/lib/v402WH/useWHRead': { useWHSession: session.getWebSession }, '@/lib/v402W0/session': session };
// Exact real-module aliases keep the interpreter's fail-closed import boundary intact.
Object.assign(common, {
  '@shared/adminReferralSettings': referralSettings,
  '@/lib/quoteTemplate': quoteTemplate,
  '@/lib/starBossPresentation': starBossPresentation,
  '@shared/newClientFeatures': newClientFeatures,
  '@shared/adminStarBossFeatures': adminStarBossFeatures,
  '@/lib/adminStarBossFeatureSave': adminStarBossFeatureSave,
  '@shared/billingCategoryDisplay': billingCategoryDisplay,
  '@/lib/seaExpressQuoteUi': seaExpressQuoteUi,
  '@/lib/seaRateDisplay': seaRateDisplay,
  '@/lib/v402WH/quoteDocument': quoteDocument,
  '@shared/remoteDeliveryConfig': remoteDeliveryConfig,
  '@/lib/remoteDeliveryUi': remoteDeliveryUi,
  '@/components/SeaExpressQuoteResults': { SeaExpressQuoteResults },
});
for (const [file, names] of Object.entries({ button: ['Button'], card: ['Card', 'CardContent', 'CardHeader', 'CardTitle', 'CardDescription'], input: ['Input'], label: ['Label'], select: ['Select', 'SelectContent', 'SelectItem', 'SelectTrigger', 'SelectValue'], dialog: ['Dialog', 'DialogContent', 'DialogHeader', 'DialogTitle', 'DialogDescription', 'DialogFooter'], textarea: ['Textarea'], switch: ['Switch'], tabs: ['Tabs', 'TabsContent', 'TabsList', 'TabsTrigger'], badge: ['Badge'], separator: ['Separator'] })) common[`@/components/ui/${file}`] = Object.fromEntries(names.map(n => [n, host(n)]));
// This walker inspects element props; it never invokes child UI components.
function walk(node: any): any[] { return !node?.props ? Array.isArray(node) ? node.flatMap(walk) : [] : [node, ...walk(node.props.children)]; }
// LogisticsTutorialEditor is outside these three direct AnnouncementEditor/conversion calls.
function editorModule() { return load('client/src/pages/admin/AdminSettings.tsx', { ...common, '@/components/admin/LogisticsTutorialEditor': { LogisticsTutorialEditor: host('LogisticsTutorialEditor') }, '@/components/AdminDashboardLayout': { default: host('AdminDashboardLayout') }, '@/components/ImageUpload': { ImageUpload: host('ImageUpload') }, '@/lib/trpc': { trpc: {} }, '@/lib/v402WH/announcementSave': {}, '@/components/HomeAnnouncement': { HomeAnnouncementContent: host('HomeAnnouncementContent') } }); }
describe('WH actual editor bounded CA policy', () => {
  const source = { enabled: true, text: '本機本文', color: 'info' as const, imageUrl: '', schemaVersion: 2 as const, title: '本機標題', summary: '本機摘要', imageAlt: '', imageCaption: '', imageFallbackText: '', body: [{ type: 'paragraph' as const, runs: [{ text: '本機本文', size: 18 as const, bold: false, color: 'neutral' as const }] }] };
  it('importance callback selects third level with supported CTA without losing rich body', () => { const m = editorModule(); const changed = vi.fn(); const tree = walk(m.AnnouncementEditor({ value: source, onChange: changed })); tree.find(n => n.props['aria-label'] === '公告重要性').props.onChange({ target: { value: 'action' } }); const next = changed.mock.calls[0][0]; expect(next).toMatchObject({ importance: 'action', actionKind: 'service_info', title: source.title, summary: source.summary }); expect(next.body).toEqual(source.body); expect(announcement.validateHomeAnnouncementSetting(next).actionKind).toBe('service_info'); });
  it('support selection and return to general removes action while preserving text/images', () => { const m = editorModule(); const changed = vi.fn(); let value = { ...source, importance: 'action', actionKind: 'service_info' }; let tree = walk(m.AnnouncementEditor({ value, onChange: changed })); tree.find(n => n.props['aria-label'] === '公告操作').props.onChange({ target: { value: 'support' } }); value = changed.mock.calls.at(-1)![0]; expect(value.actionKind).toBe('support'); tree = walk(m.AnnouncementEditor({ value, onChange: changed })); tree.find(n => n.props['aria-label'] === '公告重要性').props.onChange({ target: { value: 'general' } }); expect(changed.mock.calls.at(-1)![0]).toMatchObject({ importance: 'general', actionKind: 'none', body: source.body }); });
  it('plain stored announcement retains valid dates/action in editor conversion', () => { const m = editorModule(); const input = { enabled: true, text: '本機純文字', color: 'info', imageUrl: '', importance: 'action', actionKind: 'support', startsAt: '2026-11-17T00:00:00+08:00', endsAt: '2026-11-19T00:00:00+08:00' }; const next = m.toAnnouncementEditor(input); expect(next).toMatchObject({ importance: 'action', actionKind: 'support', startsAt: '2026-11-16T16:00:00.000Z', endsAt: '2026-11-18T16:00:00.000Z' }); expect(announcement.validateHomeAnnouncementSetting(next).text).toBe(input.text); });
});
describe('WH actual Home forwards same sea quotation metadata to WS', () => {
  // Supply the API's explicit final-pack discriminator, not a stubbed routing decision.
  it('current API feeDocument and customerFeeSummary are passed by identity without client date synthesis', () => { const meta = { kind: 'estimate', quoteNo: '51', shipmentNo: null, quotedAt: '2026-11-17T15:59:00.000Z', checkedAt: null, checkStatus: 'estimated' }; const summary = { total: 500, items: [] }; const result = { calculationResult: { mode: 'sea_express', packingUnit: 'final_packed_unit', finalTotal: 500, allItemsData: [] }, rulesApplied: {}, quoteId: 51, feeDocument: meta, customerFeeSummary: summary, deliverySnapshot: { label: '本機區域', source: 'manual', fee: 10 } }; const current = vi.fn(() => true);
    const imports: Record<string, unknown> = { ...common, '@/lib/trpc': { trpc: { calculator: { config: { useQuery: () => ({ data: { rates: { categories: {}, constants: {} } }, isLoading: false }) }, calculateSea: { useMutation: () => ({}) }, calculateSeaExpress: { useMutation: () => ({}) } }, mall: { config: { useQuery: () => ({ data: { enabled: false } }) } } } }, '@/components/SEOHead': { default: host('SEOHead') }, '@/const': {}, '@/components/RemoteAreaBadge': {}, '@/components/LanguageSwitcher': {}, '@/contexts/LanguageContext': { useLanguage: () => ({ t: (v: string) => v }) }, '@/components/RemoteDeliveryControls': {}, '@/hooks/useRemoteDeliveryDetection': { useRemoteDeliveryDetection: () => ({ result: null, detecting: false }) }, '@/hooks/useQuoteSnapshot': { useQuoteSnapshot: () => ({ result, isResultCurrent: current }) }, '@/components/SeaExpressPackingFields': {}, '@/components/MemberWarehouseShareCard': {}, '@/components/MemberOnboarding': {}, '@/components/v402WH/HomeEntryPreferences': {}, '@/components/v399HomeHub': {}, '@/components/HomeAnnouncement': {}, '@/components/MeasurementGuide': {} };
    const m = load('client/src/pages/Home.tsx', imports); const nodes = walk(m.default()); const target = nodes.find(n => n.type === SeaExpressQuoteResults); expect(target.props.feeDocument).toBe(meta); expect(target.props.customerFeeSummary).toBe(summary); expect(target.props.isQuoteCurrent).toBe(current); expect(nodes.find(n => n.props.id === 'results-section')).toBeTruthy();
  });
});
