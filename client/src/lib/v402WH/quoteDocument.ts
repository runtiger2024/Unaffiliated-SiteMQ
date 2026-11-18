import jsPDF from 'jspdf';
import { estimateFeeSummary, type CustomerFeeSummary } from '@shared/customerFeeSummary';
import type { CustomerFeeDocumentMeta } from '@shared/customerFeeDocument';
export const feeDate = (value: unknown) => {
  const date = typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? new Date(value) : value instanceof Date ? value : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }) : '未提供';
};
const money = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? `NT$ ${value.toLocaleString('zh-TW')}` : '待確認';
export function quoteDocumentLines(result: unknown, meta?: CustomerFeeDocumentMeta | null, summary?: CustomerFeeSummary | null, exportedAt = new Date()) {
  const fees = summary ?? estimateFeeSummary(result);
  return ['小跑豬海運預估費用單', `報價編號：${meta?.quoteNo ?? '未提供'}`, '集運單號：尚未建立', `報價日期：${feeDate(meta?.quotedAt)}`, '核對狀態：僅供預估，不是付款保證', `文件產生日期：${feeDate(exportedAt)}`, ...fees.rows.map(row => `${row.label}：${money(row.amount)}`), `預估合計：${money(fees.total)}`, fees.notice];
}
export async function exportWHQuotePdf(input: { result: unknown; meta?: CustomerFeeDocumentMeta | null; summary?: CustomerFeeSummary | null; isCurrent: () => boolean }) {
  if (!input.isCurrent()) return false;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const response = await fetch('https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-tc@latest/chinese-traditional-400-normal.ttf');
  if (!response.ok) throw new Error('字型暫時無法取得');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!input.isCurrent()) return false;
  let binary = ''; bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  doc.addFileToVFS('NotoSansTC-Regular.ttf', btoa(binary)); doc.addFont('NotoSansTC-Regular.ttf', 'NotoSansTC', 'normal'); doc.setFont('NotoSansTC'); doc.setFontSize(12);
  let y = 20;
  for (const line of quoteDocumentLines(input.result, input.meta, input.summary)) {
    for (const text of doc.splitTextToSize(line, 175) as string[]) { if (y > 275) { doc.addPage(); y = 20; } doc.text(text, 18, y); y += 8; }
  }
  if (!input.isCurrent()) return false;
  doc.save('小跑豬預估費用單.pdf'); return true;
}
