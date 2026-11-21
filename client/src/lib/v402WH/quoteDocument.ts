import jsPDF from 'jspdf';
import { estimateFeeSummary, type CustomerFeeSummary } from '@shared/customerFeeSummary';
import type { CustomerFeeDocumentMeta } from '@shared/customerFeeDocument';
import { buildQuoteDocument, quoteDocumentLinesFromModel, quoteExportIsCurrent, type QuoteExportBinding, type QuotePresentation } from '../quoteTemplate';
import { renderQuotePdf } from '../quotePdfRenderer';
import { loadQuoteChineseFont } from '../generateQuotePdf';
export const feeDate = (value: unknown) => {
  const date = typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? new Date(value) : value instanceof Date ? value : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }) : '未提供';
};
/** Additional fields are presentation-only; absent address/rules are honestly unknown. */
export function quoteDocumentLines(result: unknown, meta?: CustomerFeeDocumentMeta | null, summary?: CustomerFeeSummary | null, exportedAt = new Date(), presentation?: QuotePresentation, rules?: unknown) {
  return quoteDocumentLinesFromModel(buildQuoteDocument({ result, rules, meta, summary: summary ?? estimateFeeSummary(result), exportedAt, presentation }));
}
export async function exportWHQuotePdf(input: { result: unknown; meta?: CustomerFeeDocumentMeta | null; summary?: CustomerFeeSummary | null; isCurrent: () => boolean; presentation?: QuotePresentation; presentationBinding?: QuoteExportBinding; rules?: unknown }) {
  const current = () => input.isCurrent() && quoteExportIsCurrent(input.presentationBinding);
  if (!current()) return false;
  if (input.meta && (input.meta.kind !== 'estimate' || input.meta.checkStatus === 'checked')) throw new Error('此匯出僅供試算，不可作為核費證明');
  const model = buildQuoteDocument({ result: input.result, rules: input.rules, meta: input.meta, summary: input.summary ?? estimateFeeSummary(input.result), presentation: input.presentation, exportedAt: new Date() });
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const font = await loadQuoteChineseFont(doc, true);
  if (!current()) return false;
  renderQuotePdf(doc, model, font);
  if (!current()) return false;
  doc.save('小跑豬預估費用單.pdf'); return true;
}
