import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildQuoteDocument, quoteDocumentHtml, quoteDocumentLinesFromModel, inlineQuoteImage, quoteExportIsCurrent } from '../client/src/lib/quoteTemplate';
import { renderQuotePdf } from '../client/src/lib/quotePdfRenderer';
const h = vi.hoisted(() => ({ save: vi.fn(), fetch: vi.fn(), text: vi.fn(), page: vi.fn() }));
vi.mock('jspdf', () => ({ default: class {
  save = h.save; text = h.text; addPage = h.page;
  addFileToVFS = vi.fn(); addFont = vi.fn(); setFont = vi.fn(); setFontSize = vi.fn(); setDrawColor = vi.fn(); setLineWidth = vi.fn(); line = vi.fn(); setFillColor = vi.fn(); rect = vi.fn(); addImage = vi.fn(); setTextColor = vi.fn(); roundedRect = vi.fn();
  splitTextToSize = (s: string, width: number) => { const size = Math.max(1, Math.floor(width / 3)); return s.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? ['']; };
} }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue(null) } }));
const input = () => ({ result: { allItemsData: [{ name: '合成商品', quantity: 1, calcMethod: 'dimensions', length: 30, width: 30, height: 30, singleWeight: 2, singleVolume: 1, totalWeight: 2, totalVolume: 1, itemWeightCost: 40, itemVolumeCost: 60, itemFinalCost: 777, rateInfo: { name: '真返回分類', weightRate: 20, volumeRate: 60 } }], finalTotal: 100 }, rules: { VOLUME_DIVISOR: 27000 }, summary: { phase: 'estimate', rows: [{ id: 'base', kind: 'base', label: '基本運費', amount: 777 }], total: 888, notice: '合成測試，不是報價' }, meta: { kind: 'estimate', quoteNo: 'SAMPLE', quotedAt: null, checkStatus: 'estimated' }, exportedAt: new Date('2026-11-21T00:00:00Z') });
beforeEach(() => { h.save.mockReset(); h.text.mockReset(); h.page.mockReset(); h.fetch.mockReset().mockResolvedValue({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }); vi.stubGlobal('fetch', h.fetch); vi.stubGlobal('window', { location: { origin: 'http://localhost' } }); });
describe('BBRO local A4 quotation document', () => {
  it('optional WEB export binding rejects expiration/future/NaN/account/input/epoch mismatch', () => {
    let current = { inputSignature: 'a', accountId: 1, epoch: 2 };
    const binding = { ...current, acceptedAt: 100, current: () => current };
    expect(quoteExportIsCurrent(binding, 1800099)).toBe(true); expect(quoteExportIsCurrent(binding, 1800100)).toBe(false); expect(quoteExportIsCurrent(binding, 99)).toBe(false); expect(quoteExportIsCurrent(binding, NaN)).toBe(false);
    current = { ...current, inputSignature: 'b' }; expect(quoteExportIsCurrent(binding, 200)).toBe(false);
    current = { inputSignature: 'a', accountId: 2, epoch: 2 }; expect(quoteExportIsCurrent(binding, 200)).toBe(false);
    current = { inputSignature: 'a', accountId: 1, epoch: 3 }; expect(quoteExportIsCurrent(binding, 200)).toBe(false);
  });
  it('App and WEB pure templates are byte-identical, not financial contract rewrites', () => {
    expect(readFileSync('/home/ubuntu/piggy-mobile-v414-work/src/lib/shipping/quoteTemplate.ts', 'utf8')).toBe(readFileSync('/home/ubuntu/piggy-code-review/client/src/lib/quoteTemplate.ts', 'utf8'));
  });
  it('uses accepted summary total, returned adoption and divisor, no re-add or fabricated receiver', () => {
    const m = buildQuoteDocument(input()); const html = quoteDocumentHtml(m); expect(m.total).toBe('NT$ 888'); expect(html).toContain('採用費 NT$ 777'); expect(html).toContain('÷ 27000'); expect(html).toContain('派送地址'); expect(html).toContain('未提供（請以目前輸入確認）'); expect(html).not.toContain('收件人'); expect(html).not.toContain('已審核');
  });
  it('missing metadata or rule is unknown; zero from unpriced stale rows stays blocked', () => {
    const m = buildQuoteDocument({ ...input(), meta: undefined, rules: {}, result: { mode: 'sea_express', measurementStatus: 'packing_required', allItemsData: [{ freight: 0, deliveryFee: 0 }] }, summary: { rows: [{ label: '基本運費', amount: 0 }], total: null, notice: '' } });
    const content = quoteDocumentLinesFromModel(m).join('\n'); expect(content).toContain('報價編號：未提供'); expect(content).toContain('報價日期：未提供'); expect(content).toContain('除數待確認'); expect(content).not.toContain('NT$ 0');
  });
  it('presentation address is explicit only; injection and remote photos cannot enter document HTML', () => {
    const m = buildQuoteDocument({ ...input(), presentation: { address: '合成地址<script>', sourceImageDataUrls: ['https://example.test/private.jpg'], logoDataUrl: 'javascript:alert(1)' } });
    expect(quoteDocumentHtml(m)).toContain('&lt;script&gt;'); expect(quoteDocumentHtml(m)).not.toContain('example.test'); expect(inlineQuoteImage('data:image/svg+xml;base64,AAA')).toBeNull();
  });
  it('many rows and one huge description are line-paginated with repeated table headers and red total', async () => {
    const { default: Pdf } = await import('jspdf'); const m = buildQuoteDocument(input()); m.boxes = Array.from({ length: 50 }, (_, i) => ({ title: `合成箱${i + 1}`, headers: ['項目', '返回明細'], rows: [['長描述', '不裁切'.repeat(i === 0 ? 3000 : 30)]] }));
    renderQuotePdf(new Pdf(), m); expect(h.page.mock.calls.length).toBeGreaterThan(10); const content = h.text.mock.calls.map(row => String(row[0])).join('\n'); expect(content).toContain('合成箱50'); expect(content).toContain('預估合計：NT$ 888'); expect(h.text.mock.calls.filter(row => row[0] === '返回明細').length).toBeGreaterThan(50);
    for (const row of h.text.mock.calls) expect(row[2]).toBeLessThanOrEqual(282);
  });
  it('WH PDF and sharing use detailed model, current guard and original download filename', async () => {
    const { quoteDocumentLines, exportWHQuotePdf } = await import('../client/src/lib/v402WH/quoteDocument'); const i = input();
    expect(quoteDocumentLines(i.result, i.meta as any, i.summary as any, i.exportedAt, { address: '合成目前地址' }, i.rules).join('\n')).toContain('合成目前地址');
    expect(await exportWHQuotePdf({ result: i.result, meta: i.meta as any, summary: i.summary as any, rules: i.rules, isCurrent: () => false })).toBe(false); expect(h.fetch).not.toHaveBeenCalled();
    expect(await exportWHQuotePdf({ result: i.result, meta: i.meta as any, summary: i.summary as any, rules: i.rules, isCurrent: () => true })).toBe(true); expect(h.save).toHaveBeenCalledWith('小跑豬預估費用單.pdf');
  });
  it('cannot export shipment checked status as trial quote', async () => {
    const { exportWHQuotePdf } = await import('../client/src/lib/v402WH/quoteDocument');
    await expect(exportWHQuotePdf({ result: {}, meta: { kind: 'shipment', quoteNo: null, shipmentNo: 'WRONG', quotedAt: null, checkedAt: null, checkStatus: 'checked' }, isCurrent: () => true })).rejects.toThrow('僅供試算'); expect(h.save).not.toHaveBeenCalled();
  });
});
