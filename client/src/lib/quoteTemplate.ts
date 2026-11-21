/** App presentation only: accepted fee totals are never recomputed. */
import { QUOTE_BRAND_DATA_URL } from './quoteBrand';
// Compact print rhythm only; no fixed heights, hidden overflow or omitted rows.
const QUOTE_COMPACT_STYLE = 'body{font-size:10.5px;line-height:1.5}.document{padding:5mm}header{padding-bottom:2.5mm}h1{font-size:19px;margin:1mm 0}h2{margin:2.5mm 0 1mm}h3{padding:1.25mm}.brand-logo{width:10mm;height:10mm}.meta{margin-top:2.5mm;gap:1.5mm}th,td{padding:1.25mm}section{margin:2.5mm 0}.total{font-size:19px;padding:2mm 0}.notes p{margin:1mm 0}.foot{padding-top:2mm;margin-top:2mm}';
export type QuotePresentation = {
  address?: string;
  sourceItems?: unknown[];
  names?: string[];
  /** Existing asset bytes only. Remote images are deliberately not fetched by this document. */
  logoDataUrl?: string;
  sourceImageDataUrls?: (string | null)[];
  sampleLabel?: string;
};
export type QuoteExportBinding = {
  acceptedAt: number; inputSignature: string; accountId: number | null; epoch: number;
  current: () => { inputSignature: string; accountId: number | null; epoch: number };
};
/** Optional presentation binding. Never serialize callbacks or expose account IDs in documents. */
export function quoteExportIsCurrent(binding?: QuoteExportBinding, now = Date.now()): boolean {
  if (!binding) return true;
  if (!Number.isFinite(now) || !Number.isFinite(binding.acceptedAt) || now < binding.acceptedAt || now - binding.acceptedAt >= 30 * 60 * 1000) return false;
  const current = binding.current();
  return current.inputSignature === binding.inputSignature && current.accountId === binding.accountId && current.epoch === binding.epoch;
}
export type QuoteDocumentInput = {
  result: unknown; rules?: unknown;
  meta?: { kind?: string; quoteNo?: string | null; quotedAt?: string | null; checkStatus?: string; checkedAt?: string | null; shipmentNo?: string | null } | null;
  summary: { phase?: string; rows: { id?: string; kind?: string; label: string; amount: unknown }[]; total: unknown; notice: string };
  presentation?: QuotePresentation; exportedAt: Date;
};
export type QuoteTable = { title: string; headers: string[]; rows: string[][]; images?: (string | null)[] };
export type QuoteDocumentModel = {
  title: string; subtitle: string; meta: string[]; info: string[][]; source: QuoteTable;
  boxes: QuoteTable[]; fees: string[][];
  total: string; notes: string[]; logo: string | null; sample: string | null;
};
const record = (v: unknown): Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, any> : {};
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER;
const positive = (v: unknown): v is number => finite(v) && v > 0;
const text = (v: unknown, unknown = '待確認') => typeof v === 'string' && v.trim() ? v.trim() : unknown;
const value = (v: unknown) => finite(v) ? String(v) : '待確認';
export const quoteMoney = (v: unknown) => finite(v) ? `NT$ ${v.toLocaleString('zh-TW', { maximumFractionDigits: 2 })}` : '待確認';
const date = (v: unknown) => {
  const d = v instanceof Date ? v : typeof v === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(v) ? new Date(v) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }) : '未提供';
};
export const inlineQuoteImage = (v: unknown): string | null => typeof v === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
export const quoteEscape = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const dimensions = (r: Record<string, any>) => r.calcMethod === 'cbm' ? `${value(r.cbm)} CBM` : `長 ${value(r.length)} × 寬 ${value(r.width)} × 高 ${value(r.height)} cm`;
const product = (a: unknown, b: unknown) => finite(a) && finite(b) && finite(a * b) ? a * b : null;
const candidate = (a: unknown, b: unknown) => { const p = product(a, b); return p !== null && Number.isSafeInteger(Math.round(p)) ? Math.round(p) : null; };
const basis = (row: Record<string, any>) => {
  const wc = product(row.totalWeight, row.rateInfo?.weightRate) ?? (finite(row.itemWeightCost) ? row.itemWeightCost : null);
  const vc = product(row.totalVolume, row.rateInfo?.volumeRate) ?? (finite(row.itemVolumeCost) ? row.itemVolumeCost : null);
  return wc === null || vc === null ? '採用基準待確認' : wc > vc ? '重量計費（取較高者）' : vc > wc ? '材積計費（取較高者）' : '重量與材積計費相同（取較高者）';
};
/** Rename known customer labels only; retain every accepted row and its amount, including unknowns. */
const feeLabel = (row: QuoteDocumentInput['summary']['rows'][number]) => row.kind === 'minimum_difference' ? '低消調整' : row.kind === 'delivery' ? '派送運費' : row.label;
export function buildQuoteDocument(input: QuoteDocumentInput): QuoteDocumentModel {
  const r = record(input.result), rules = record(input.rules), p = input.presentation ?? {}, meta = input.meta;
  // A quote export cannot attest settlement, even if an unrelated shipment meta is accidentally passed.
  const status = meta?.kind === 'estimate' && meta.checkStatus === 'estimated' ? '僅供預估，不是付款保證' : '待確認（試算文件，不代表核費或付款）';
  const unpriced = r.measurementStatus === 'packing_required' || input.summary.phase === 'packing_required' || !finite(input.summary.total);
  const amount = (v: unknown) => unpriced ? '待確認，請連線客服' : quoteMoney(v);
  const rows = Array.isArray(r.allItemsData) ? r.allItemsData.map(record) : [];
  const sea = r.mode === 'sea_express';
  const sources = (p.sourceItems ?? (Array.isArray(r.sourceItems) ? r.sourceItems : sea ? [] : rows)).map(record);
  const sourceRows = sources.map((s, i) => [ `${i + 1}. ${text(s.name, p.names?.[i] || '名稱待確認')}`, dimensions(s), `${value(s.weight ?? s.singleWeight)} kg`, value(s.quantity) ]);
  if (!sourceRows.length && p.names?.length) p.names.forEach((name, i) => sourceRows.push([`${i + 1}. ${name}`, '待確認', '待確認', '待確認']));
  const boxes = rows.map((row, i): QuoteTable => {
    const fields: string[][] = [];
    const local = record(row.rulesApplied);
    const category = text(row.rateInfo?.name ?? row.rateInfo?.label, '分類名稱待確認');
    if (sea) {
      const divisor = local.volumeDivisor ?? row.volumeDivisor ?? rules.volumeDivisor ?? r.volumeDivisor;
      const rule = (key: string) => local[key] ?? rules[key] ?? r[key];
      const adopted = row.chargeableBasis === 'actual_weight' ? '實重' : row.chargeableBasis === 'volumetric_weight' ? '材積重' : '待確認';
      fields.push(['外箱量測', `${dimensions(row)}；含包材實重 ${value(row.weight)} kg`]);
      fields.push(['材積重公式', positive(divisor) ? `${value(row.length)} × ${value(row.width)} × ${value(row.height)} ÷ ${divisor} ＝材積重 ${value(row.volumetricWeight)} kg` : `材積重 ${value(row.volumetricWeight)} kg；材積重除數待確認`]);
      fields.push(['計費比較', `重量計費 ${amount(candidate(row.weight, row.ratePerKg))}／材積重計費 ${amount(candidate(row.volumetricWeight, row.ratePerKg))}；每 kg ${amount(row.ratePerKg)}`]);
      fields.push(['採用計費', `採用計費：${unpriced ? '待確認' : adopted}；採計 ${value(row.chargeableWeight)} kg；本箱運費 ${amount(row.freight)}；本箱派送 ${amount(row.deliveryFee)}`]);
      fields.push(['派送條件', `含包材實重低於 ${value(rule('minWeightForFreeDelivery'))} kg，加 ${amount(rule('underweightDeliveryFee'))}；實重上限 ${value(rule('maxPackedWeight'))} kg。`]);
      fields.push(['轉板費提醒', `外箱 ${value(row.volumeCai)} 材；超過 ${value(rule('transferBoardThresholdCai'))} 材，如有轉板費依實際帳單實報實銷，非固定必收。`]);
      fields.push(['包裹內容', Array.isArray(row.sources) && row.sources.length ? row.sources.map((allocation: any) => {
        const a = record(allocation), idx = a.itemIndex;
        const name = Number.isSafeInteger(idx) && idx >= 0 ? text(sources[idx]?.name, p.names?.[idx] || '商品待確認') : '商品待確認';
        return `${name} × ${value(a.quantity)}`;
      }).join('、') : '待確認']);
    } else {
      const divisor = rules.VOLUME_DIVISOR, factor = rules.CBM_TO_CAI_FACTOR;
      fields.push(['計費類別', category]);
      fields.push(['尺寸／數量', `${dimensions(row)}；單件實重 ${value(row.singleWeight)} kg；數量 ${value(row.quantity)}`]);
      fields.push(['材積公式', row.calcMethod === 'cbm'
        ? positive(factor) ? `${value(row.cbm)} CBM × ${factor}，單件無條件進位 ＝ ${value(row.singleVolume)} 材` : 'CBM 換算係數待確認'
        : positive(divisor) ? `${value(row.length)} × ${value(row.width)} × ${value(row.height)} ÷ ${divisor}，單件無條件進位 ＝ ${value(row.singleVolume)} 材` : '材積除數待確認']);
      fields.push(['計費數量', `單件材積 ${value(row.singleVolume)} × ${value(row.quantity)} ＝ 總材積 ${value(row.totalVolume)} 材；單件實重 ${value(row.singleWeight)} × ${value(row.quantity)} ＝ 總實重 ${value(row.totalWeight)} kg`]);
      fields.push(['計費比較', `重量費 ${amount(row.itemWeightCost)}（${value(row.totalWeight)} kg × ${amount(row.rateInfo?.weightRate)}/kg）／材積費 ${amount(row.itemVolumeCost)}（${value(row.totalVolume)} 材 × ${amount(row.rateInfo?.volumeRate)}/材）`]);
      fields.push(['採用計費', `採用：${unpriced ? '待確認' : basis(row)}；採用費 ${amount(row.itemFinalCost)}（已含基本運費）`]);
      if (row.isOverweight === true || row.hasOversizedItem === true) fields.push(['包裹提醒', `${row.isOverweight === true ? '此件超重。' : ''}${row.hasOversizedItem === true ? '此件超長。' : ''}附加費請見主報價。`]);
    }
    return { title: sea ? `第 ${i + 1} 箱・${text(row.name, '名稱待確認')}` : `商品 ${i + 1}・${text(row.name, p.names?.[i] || '名稱待確認')}`, headers: ['項目', '計費資訊'], rows: fields };
  });
  // No duplicated highlight cards or audit appendix. Financial warnings still belong in the main quote.
  const notes = [input.summary.notice].filter(v => v.trim());
  if (!boxes.length || unpriced) notes.unshift('待確認，請連線客服。請補齊打包後的外箱尺寸與重量。');
  if (!finite(r.remoteFee) || r.remoteFee !== 0) notes.push('偏遠地區派送費僅供參考，實際費用依客服提供為準。');
  return {
    title: '小跑豬・運費試算報價單', subtitle: 'SHIPPING ESTIMATE / 僅供預估',
    meta: [`報價編號：${text(meta?.quoteNo, '未提供')}`, '集運單號：尚未建立', `報價日期：${date(meta?.quotedAt)}`, '核對日期：未提供', `核對狀態：${status}`, `文件產生日期：${date(input.exportedAt)}`],
    info: [['運送方式', sea ? '海快(不包稅)' : '海運家具'], ['派送地址', text(p.address, '未提供（請以目前輸入確認）')], ['量測說明', sea ? '以打包後的外箱尺寸及含包材重量計費' : '同規格包裹依件數計費；重量與材積費取較高者']],
    source: { title: sea ? '海快包裹' : '海運包裹', headers: ['包裹明細', '尺寸或體積', '單件實重', '件數'], rows: sourceRows, images: p.sourceImageDataUrls?.map(inlineQuoteImage) },
    boxes, fees: input.summary.rows.map(row => [feeLabel(row), amount(row.amount)]), total: amount(input.summary.total), notes,
    logo: inlineQuoteImage(p.logoDataUrl) ?? QUOTE_BRAND_DATA_URL, sample: p.sampleLabel ? text(p.sampleLabel) : null,
  };
}
export function quoteDocumentLinesFromModel(m: QuoteDocumentModel): string[] {
  return [m.title, m.subtitle, ...(m.sample ? [m.sample] : []), ...m.meta, ...m.info.map(row => row.join('：')), m.source.title,
    ...m.source.rows.map(row => row.join('｜')), ...m.boxes.flatMap(box => [box.title, ...box.rows.map(row => row.join('：'))]),
    ...m.fees.map(row => row.join('：')), `預估合計：${m.total}`, ...m.notes];
}
export function quoteDocumentHtml(m: QuoteDocumentModel): string {
  const e = quoteEscape;
  const totalText = /^NT\$ [\d,]+(?:\.\d+)?$/.test(m.total) ? `NT$ ${Number(m.total.slice(4).replace(/,/g, '')).toFixed(2)}` : m.total;
  const compact = (html: string) => html.replace('</style>', `${QUOTE_COMPACT_STYLE}</style>`);
  const table = (t: QuoteTable) => `<table><thead><tr>${t.headers.map(h => `<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.length ? t.rows.map((r, i) => `<tr>${r.map((v, col) => `<td>${col === 0 && t.images?.[i] ? `<img class="source-image" src="${e(t.images[i]!)}" alt="包裹照片">` : ''}${e(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${t.headers.length}">未提供；待確認</td></tr>`}</tbody></table>`;
  return compact(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小跑豬運費試算報價單</title><style>
@page{size:A4;margin:14mm 13mm 16mm}*{box-sizing:border-box}body{margin:0;background:white;color:#222;font-family:"Noto Sans CJK TC","Noto Sans TC",sans-serif;font-size:11px;line-height:1.65;overflow-wrap:anywhere}.document{border:1px solid #929292;border-radius:9px;padding:8mm;box-decoration-break:clone;-webkit-box-decoration-break:clone}header{text-align:center;border-bottom:2px solid #333;padding-bottom:5mm}h1{font-size:21px;margin:2mm 0 1mm;letter-spacing:1px}h2{font-size:13px;margin:5mm 0 2mm}h3{font-size:12px;margin:0;padding:2mm;background:#ededed}.subtitle,.foot{font-size:10px;color:#666}.brand-logo{width:15mm;height:15mm;object-fit:contain}.sample{font-weight:bold;color:#a52323;margin:2mm}.meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2mm;margin-top:4mm;text-align:left;font-size:10px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:0.5px solid #b5b5b5;padding:2mm;text-align:left;vertical-align:top;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere}th{background:#f3f3f3;font-weight:600}thead{display:table-header-group}tr{break-inside:auto}p{white-space:pre-wrap;overflow-wrap:anywhere}section{margin:4mm 0;break-inside:auto}section h3{break-after:avoid}.box-table th:first-child,.box-table td:first-child{width:27%}.info td:first-child{width:22%;background:#f5f5f5}.fees td:last-child{text-align:right;width:30%}.total{text-align:right;color:#b52128;font-weight:bold;font-size:21px;padding:3mm 0;border-top:2px solid #444;break-inside:avoid}.notes{font-size:10px;color:#555}.foot{border-top:1px solid #bbb;padding-top:3mm;margin-top:5mm}.source-image{width:14mm;height:14mm;object-fit:contain;float:left;margin-right:2mm}@media screen{body{background:#eee;padding:20px}.document{max-width:184mm;margin:auto;background:#fff}}@media print{h2,h3{break-after:avoid}.foot{break-inside:avoid}}
</style></head><body><main class="document"><header>${m.logo ? `<img class="brand-logo" src="${e(m.logo)}" alt="小跑豬品牌">` : ''}<h1>${e(m.title)}</h1><div class="subtitle">${e(m.subtitle)}</div>${m.sample ? `<div class="sample">${e(m.sample)}</div>` : ''}<div class="meta">${m.meta.map(v => `<div>${e(v)}</div>`).join('')}</div></header><h2>報價資訊</h2><table class="info"><tbody>${m.info.map(row => `<tr><td>${e(row[0])}</td><td>${e(row[1])}</td></tr>`).join('')}</tbody></table><h2>${e(m.source.title)}</h2>${table(m.source)}<h2>包裹計費</h2>${m.boxes.map(box => `<section class="box-table"><h3>${e(box.title)}</h3>${table(box)}</section>`).join('') || '<p>待確認，請連線客服。</p>'}<h2>主報價</h2><table class="fees"><thead><tr><th>費用項目</th><th>金額</th></tr></thead><tbody>${m.fees.map(row => `<tr><td>${e(row[0])}</td><td>${e(row[1])}</td></tr>`).join('')}</tbody></table><div class="total">預估合計：${e(totalText)}</div><div class="notes">${m.notes.map(v => `<p>${e(v)}</p>`).join('')}</div><footer class="foot">小跑豬｜僅供試算，實際費用依倉庫量測與最終核對為準，非付款或核費證明。</footer></main></body></html>`);
}
